/* Long March Sandbox — Zero-dependency Web Mercator Canvas Tile Engine (MIT) */
(function () {
  'use strict';

  const LM = (window.LM = window.LM || {});
  const TILE_SIZE = 256;
  const D2R = Math.PI / 180;
  const MAX_CACHE = 240;

  function lonToWorldX(lon, zoom) {
    return ((lon + 180) / 360) * TILE_SIZE * Math.pow(2, zoom);
  }

  function latToWorldY(lat, zoom) {
    const clamped = Math.max(-85.0511, Math.min(85.0511, lat));
    const sin = Math.sin(clamped * D2R);
    const y = 0.5 - Math.log((1 + sin) / (1 - sin)) / (4 * Math.PI);
    return y * TILE_SIZE * Math.pow(2, zoom);
  }

  function worldToLonLat(wx, wy, zoom) {
    const scale = TILE_SIZE * Math.pow(2, zoom);
    const lon = (wx / scale) * 360 - 180;
    const n = Math.PI - (2 * Math.PI * wy) / scale;
    const lat = (180 / Math.PI) * Math.atan(0.5 * (Math.exp(n) - Math.exp(-n)));
    return [lon, lat];
  }

  function haversineKm(lon1, lat1, lon2, lat2) {
    const R = 6371;
    const dLat = (lat2 - lat1) * D2R;
    const dLon = (lon2 - lon1) * D2R;
    const a = Math.sin(dLat / 2) ** 2
      + Math.cos(lat1 * D2R) * Math.cos(lat2 * D2R) * Math.sin(dLon / 2) ** 2;
    return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  }

  class TileEngine {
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

    fitBbox(bbox, pad = 48) {
      const [minLon, minLat, maxLon, maxLat] = bbox;
      const lon = (minLon + maxLon) / 2;
      const lat = (minLat + maxLat) / 2;
      const wAvail = Math.max(120, this.width - pad * 2);
      const hAvail = Math.max(120, this.height - pad * 2);
      const dx = Math.max(1e-4, lonToWorldX(maxLon, 0) - lonToWorldX(minLon, 0));
      const dy = Math.max(1e-4, latToWorldY(minLat, 0) - latToWorldY(maxLat, 0));
      const zx = Math.log2(wAvail / dx);
      const zy = Math.log2(hAvail / dy);
      this.view.lon = lon;
      this.view.lat = lat;
      this.view.zoom = Math.max(this.minZoom, Math.min(this.maxZoom, Math.min(zx, zy)));
    }

    panBy(dxPx, dyPx) {
      const cx = lonToWorldX(this.view.lon, this.view.zoom) - dxPx;
      const cy = latToWorldY(this.view.lat, this.view.zoom) - dyPx;
      const [lon, lat] = worldToLonLat(cx, cy, this.view.zoom);
      this.view.lon = Math.max(89, Math.min(125, lon));
      this.view.lat = Math.max(18, Math.min(43, lat));
    }

    zoomAt(sx, sy, deltaZoom) {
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

    render(showTerrain = true) {
      const ctx = this.ctx;
      ctx.save();
      ctx.scale(this.dpr, this.dpr);

      // Parchment topographic base backdrop when offline tiles are hidden or absent
      const grad = ctx.createRadialGradient(
        this.width * 0.5, this.height * 0.45, 40,
        this.width * 0.5, this.height * 0.5, Math.max(this.width, this.height) * 0.75,
      );
      grad.addColorStop(0, '#f3ede0');
      grad.addColorStop(1, '#e5dcc8');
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

  LM.TileEngine = TileEngine;
  LM.haversineKm = haversineKm;
})();
