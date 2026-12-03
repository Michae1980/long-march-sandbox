/* Long March Sandbox — Zero-dependency Web Mercator Canvas Tile Engine with Smooth Camera (MIT) */
import { prefersReducedMotion } from '../core/dom.js';
import { latToWorldY, lonToWorldX, worldToLonLat } from '../core/geo.js';

const TILE_SIZE = 256;
const D2R = Math.PI / 180;
const MAX_CACHE = 260;

export class TileEngine {
  constructor(canvas, opts = {}) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.tileUrl = opts.tileUrl || ((z, x, y) => `tiles/${z}/${x}/${y}.webp?v=2`);
    this.minZoom = opts.minZoom ?? 4.5;
    this.maxZoom = opts.maxZoom ?? 10.5;
    this.view = { lon: 108.5, lat: 29.0, zoom: 5.5 };
    this.width = 800;
    this.height = 600;
    this.dpr = window.devicePixelRatio || 1;
    this.cache = new Map();
    this.loadedCount = 0;
    this.missingCount = 0;
    this.onTileUpdate = opts.onTileUpdate || null;
    this.onCameraMove = opts.onCameraMove || null;
    this._animRaf = null;
  }

  resize(w, h) {
    this.width = Math.max(300, Math.round(w));
    this.height = Math.max(220, Math.round(h));
    this.dpr = window.devicePixelRatio || 1;
    this.canvas.width = Math.round(this.width * this.dpr);
    this.canvas.height = Math.round(this.height * this.dpr);
  }

  lonLatToScreen(lon, lat) {
    const cx = lonToWorldX(this.view.lon, this.view.zoom);
    const cy = latToWorldY(this.view.lat, this.view.zoom);
    const px = lonToWorldX(lon, this.view.zoom);
    const py = latToWorldY(lat, this.view.zoom);
    return [px - cx + this.width / 2, py - cy + this.height / 2];
  }

  screenToLonLat(sx, sy) {
    const cx = lonToWorldX(this.view.lon, this.view.zoom);
    const cy = latToWorldY(this.view.lat, this.view.zoom);
    return worldToLonLat(cx + (sx - this.width / 2), cy + (sy - this.height / 2), this.view.zoom);
  }

  computeBboxView(bbox, pad = 48) {
    const [minLon, minLat, maxLon, maxLat] = bbox;
    const lon = (minLon + maxLon) / 2;
    const lat = (minLat + maxLat) / 2;
    const wAvail = Math.max(120, this.width - pad * 2);
    const hAvail = Math.max(120, this.height - pad * 2);
    const dx = Math.max(1e-4, lonToWorldX(maxLon, 0) - lonToWorldX(minLon, 0));
    const dy = Math.max(1e-4, latToWorldY(minLat, 0) - latToWorldY(maxLat, 0));
    const zx = Math.log2(wAvail / dx);
    const zy = Math.log2(hAvail / dy);
    return {
      lon,
      lat,
      zoom: Math.max(this.minZoom, Math.min(this.maxZoom, Math.min(zx, zy))),
    };
  }

  fitBbox(bbox, pad = 48) {
    this.cancelAnimation();
    const target = this.computeBboxView(bbox, pad);
    this.view.lon = target.lon;
    this.view.lat = target.lat;
    this.view.zoom = target.zoom;
  }

  cancelAnimation() {
    if (this._animRaf) {
      cancelAnimationFrame(this._animRaf);
      this._animRaf = null;
    }
  }

  flyTo(lon, lat, zoom, durationMs = 520) {
    const targetZoom = Math.max(this.minZoom, Math.min(this.maxZoom, zoom));
    const targetLon = Math.max(89, Math.min(125, lon));
    const targetLat = Math.max(18, Math.min(43, lat));

    if (prefersReducedMotion() || durationMs <= 0) {
      this.cancelAnimation();
      this.view.lon = targetLon;
      this.view.lat = targetLat;
      this.view.zoom = targetZoom;
      if (this.onCameraMove) this.onCameraMove();
      return;
    }

    const startLon = this.view.lon;
    const startLat = this.view.lat;
    const startZoom = this.view.zoom;
    if (Math.hypot(targetLon - startLon, targetLat - startLat) < 0.01 && Math.abs(targetZoom - startZoom) < 0.02) {
      return;
    }

    this.cancelAnimation();
    const startTs = performance.now();
    const step = (now) => {
      const rawT = Math.min(1, (now - startTs) / durationMs);
      const ease = 1 - Math.pow(1 - rawT, 3);
      this.view.lon = startLon + (targetLon - startLon) * ease;
      this.view.lat = startLat + (targetLat - startLat) * ease;
      this.view.zoom = startZoom + (targetZoom - startZoom) * ease;
      if (this.onCameraMove) this.onCameraMove();
      if (rawT < 1) {
        this._animRaf = requestAnimationFrame(step);
      } else {
        this._animRaf = null;
      }
    };
    this._animRaf = requestAnimationFrame(step);
  }

  fitBboxAnimated(bbox, pad = 48, durationMs = 560) {
    const target = this.computeBboxView(bbox, pad);
    this.flyTo(target.lon, target.lat, target.zoom, durationMs);
  }

  panBy(dxPx, dyPx) {
    this.cancelAnimation();
    const cx = lonToWorldX(this.view.lon, this.view.zoom) - dxPx;
    const cy = latToWorldY(this.view.lat, this.view.zoom) - dyPx;
    const [lon, lat] = worldToLonLat(cx, cy, this.view.zoom);
    this.view.lon = Math.max(89, Math.min(125, lon));
    this.view.lat = Math.max(18, Math.min(43, lat));
  }

  zoomAt(sx, sy, deltaZoom) {
    this.cancelAnimation();
    const before = this.screenToLonLat(sx, sy);
    const nextZoom = Math.max(this.minZoom, Math.min(this.maxZoom, this.view.zoom + deltaZoom));
    if (nextZoom === this.view.zoom) return;
    this.view.zoom = nextZoom;
    const afterScreen = this.lonLatToScreen(before[0], before[1]);
    this.panBy(sx - afterScreen[0], sy - afterScreen[1]);
  }

  metersPerPixel() {
    const earthCircum = 40075016.686;
    return (earthCircum * Math.cos(this.view.lat * D2R)) / (TILE_SIZE * Math.pow(2, this.view.zoom));
  }

  _requestTile(z, x, y) {
    const key = `${z}/${x}/${y}`;
    const hit = this.cache.get(key);
    if (hit) return hit;
    if (this.cache.size >= MAX_CACHE) {
      const oldest = this.cache.keys().next().value;
      this.cache.delete(oldest);
    }
    const entry = { status: 'loading', img: null };
    this.cache.set(key, entry);
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => {
      entry.status = 'ready';
      entry.img = img;
      this.loadedCount += 1;
      if (this.onTileUpdate) this.onTileUpdate();
    };
    img.onerror = () => {
      entry.status = 'missing';
      this.missingCount += 1;
    };
    img.src = this.tileUrl(z, x, y);
    return entry;
  }

  _findFallback(z, x, y) {
    for (let pz = z - 1; pz >= 4; pz -= 1) {
      const shift = z - pz;
      const px = x >> shift;
      const py = y >> shift;
      const entry = this.cache.get(`${pz}/${px}/${py}`);
      if (entry && entry.status === 'ready' && entry.img) {
        const factor = 1 << shift;
        const sx = ((x % factor) / factor) * TILE_SIZE;
        const sy = ((y % factor) / factor) * TILE_SIZE;
        const sw = TILE_SIZE / factor;
        return { img: entry.img, sx, sy, sw };
      }
    }
    return null;
  }

  render(showTerrain = true, theme = 'light') {
    const ctx = this.ctx;
    ctx.save();
    ctx.scale(this.dpr, this.dpr);

    const grad = ctx.createRadialGradient(
      this.width * 0.5, this.height * 0.45, 40,
      this.width * 0.5, this.height * 0.5, Math.max(this.width, this.height) * 0.75,
    );
    if (theme === 'dark') {
      grad.addColorStop(0, '#182029');
      grad.addColorStop(1, '#10151c');
    } else {
      grad.addColorStop(0, '#f3ede0');
      grad.addColorStop(1, '#e5dcc8');
    }
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, this.width, this.height);

    if (!showTerrain) {
      ctx.restore();
      return;
    }

    const tileZ = Math.max(5, Math.min(9, Math.round(this.view.zoom)));
    const scaleRatio = Math.pow(2, this.view.zoom - tileZ);
    const drawSize = TILE_SIZE * scaleRatio;

    const cx = lonToWorldX(this.view.lon, tileZ);
    const cy = latToWorldY(this.view.lat, tileZ);
    const halfW = this.width / 2 / scaleRatio;
    const halfH = this.height / 2 / scaleRatio;
    const maxIndex = (1 << tileZ) - 1;

    const minTx = Math.max(0, Math.floor((cx - halfW) / TILE_SIZE));
    const maxTx = Math.min(maxIndex, Math.floor((cx + halfW) / TILE_SIZE));
    const minTy = Math.max(0, Math.floor((cy - halfH) / TILE_SIZE));
    const maxTy = Math.min(maxIndex, Math.floor((cy + halfH) / TILE_SIZE));

    for (let tx = minTx; tx <= maxTx; tx += 1) {
      for (let ty = minTy; ty <= maxTy; ty += 1) {
        const dx = (tx * TILE_SIZE - cx) * scaleRatio + this.width / 2;
        const dy = (ty * TILE_SIZE - cy) * scaleRatio + this.height / 2;
        const entry = this._requestTile(tileZ, tx, ty);
        if (entry.status === 'ready' && entry.img) {
          ctx.drawImage(entry.img, dx, dy, drawSize + 0.5, drawSize + 0.5);
        } else {
          const fb = this._findFallback(tileZ, tx, ty);
          if (fb) {
            ctx.drawImage(fb.img, fb.sx, fb.sy, fb.sw, fb.sw, dx, dy, drawSize + 0.5, drawSize + 0.5);
          }
        }
      }
    }

    ctx.restore();
  }
}
