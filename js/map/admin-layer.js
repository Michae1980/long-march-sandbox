/* Long March Sandbox — Theme-Aware Modern China Administrative Canvas Layer (MIT) */
import { normalizeProvName } from '../data/admin-index.js';

const HAN_RE = /[\u4e00-\u9fff]/;

const PROVINCE_FILLS_LIGHT = [
  'rgba(222, 188, 118, 0.25)',
  'rgba(128, 182, 134, 0.24)',
  'rgba(218, 146, 134, 0.23)',
  'rgba(124, 170, 212, 0.24)',
  'rgba(130, 186, 174, 0.24)',
  'rgba(196, 162, 198, 0.22)',
  'rgba(176, 194, 122, 0.24)',
  'rgba(208, 176, 146, 0.23)',
];

const PROVINCE_FILLS_DARK = [
  'rgba(222, 188, 118, 0.08)',
  'rgba(128, 182, 134, 0.08)',
  'rgba(218, 146, 134, 0.08)',
  'rgba(124, 170, 212, 0.09)',
  'rgba(130, 186, 174, 0.08)',
  'rgba(196, 162, 198, 0.07)',
  'rgba(176, 194, 122, 0.08)',
  'rgba(208, 176, 146, 0.08)',
];

const PROVINCE_COLOR_INDEX = {
  '江西省': 2, '湖南省': 1, '广西壮族自治区': 3, '广东省': 0,
  '贵州省': 4, '云南省': 2, '四川省': 0, '重庆市': 5,
  '湖北省': 3, '河南省': 6, '陕西省': 1, '甘肃省': 7,
  '宁夏回族自治区': 2, '青海省': 3, '西藏自治区': 5, '福建省': 6,
};

function provinceFillFor(name, isDark) {
  const norm = normalizeProvName(name);
  const palette = isDark ? PROVINCE_FILLS_DARK : PROVINCE_FILLS_LIGHT;
  if (norm in PROVINCE_COLOR_INDEX) return palette[PROVINCE_COLOR_INDEX[norm]];
  let h = 0;
  for (let i = 0; i < norm.length; i += 1) h = (h * 31 + norm.charCodeAt(i)) >>> 0;
  return palette[h % palette.length];
}

export function renderAdminCanvas(canvas, engine, adminData, visible, theme = 'light') {
  if (!canvas) return;
  const targetW = Math.round(engine.width * engine.dpr);
  const targetH = Math.round(engine.height * engine.dpr);
  if (canvas.width !== targetW || canvas.height !== targetH) {
    canvas.width = targetW;
    canvas.height = targetH;
  }
  const ctx = canvas.getContext('2d');
  ctx.save();
  ctx.setTransform(engine.dpr, 0, 0, engine.dpr, 0, 0);
  ctx.clearRect(0, 0, engine.width, engine.height);

  if (!visible || !adminData) {
    ctx.restore();
    return;
  }

  const isDark = theme === 'dark';
  const [minLon, maxLat] = engine.screenToLonLat(0, 0);
  const [maxLon, minLat] = engine.screenToLonLat(engine.width, engine.height);
  const zoom = engine.view.zoom;

  const traceRings = (rings) => {
    for (const ring of rings) {
      if (ring.length < 2) continue;
      const [x0, y0] = engine.lonLatToScreen(ring[0][0], ring[0][1]);
      ctx.moveTo(x0, y0);
      for (let i = 1; i < ring.length; i += 1) {
        const [x, y] = engine.lonLatToScreen(ring[i][0], ring[i][1]);
        ctx.lineTo(x, y);
      }
      ctx.closePath();
    }
  };

  if (adminData.provinces && adminData.provinces.length) {
    ctx.save();
    for (const prov of adminData.provinces) {
      const b = prov.b;
      if (b[2] < minLon || b[0] > maxLon || b[3] < minLat || b[1] > maxLat) continue;
      ctx.beginPath();
      traceRings(prov.r);
      ctx.fillStyle = provinceFillFor(prov.n, isDark);
      ctx.fill('evenodd');
    }
    ctx.restore();
  }

  const strokeLayer = (items, strokeStyle, lineWidth, dash) => {
    if (!items || !items.length) return;
    ctx.save();
    ctx.strokeStyle = strokeStyle;
    ctx.lineWidth = lineWidth;
    ctx.lineJoin = 'round';
    ctx.setLineDash(dash || []);
    ctx.beginPath();
    for (const item of items) {
      const b = item.b;
      if (b[2] < minLon || b[0] > maxLon || b[3] < minLat || b[1] > maxLat) continue;
      for (const ring of item.r) {
        if (ring.length < 2) continue;
        const [x0, y0] = engine.lonLatToScreen(ring[0][0], ring[0][1]);
        ctx.moveTo(x0, y0);
        for (let i = 1; i < ring.length; i += 1) {
          const [x, y] = engine.lonLatToScreen(ring[i][0], ring[i][1]);
          ctx.lineTo(x, y);
        }
      }
    }
    ctx.stroke();
    ctx.restore();
  };

  const relatedCounties = adminData.relatedCounties || [];
  if (zoom >= 6.4 && relatedCounties.length) {
    const alpha = zoom >= 7.6 ? (isDark ? 0.34 : 0.42) : (isDark ? 0.22 : 0.28);
    const rgb = isDark ? '176, 192, 212' : '92, 68, 60';
    strokeLayer(relatedCounties, `rgba(${rgb}, ${alpha})`, zoom >= 7.6 ? 0.9 : 0.7, []);
  }

  if (adminData.provinces && adminData.provinces.length) {
    const provStroke = isDark ? 'rgba(170, 190, 214, 0.48)' : 'rgba(42, 56, 70, 0.64)';
    strokeLayer(adminData.provinces, provStroke, zoom >= 7 ? 1.55 : 1.2, [6, 3]);
  }

  const hoverCounty = adminData.hoverCounty || null;
  if (hoverCounty) {
    ctx.save();
    ctx.beginPath();
    traceRings(hoverCounty.r);
    ctx.fillStyle = isDark ? 'rgba(232, 93, 82, 0.16)' : 'rgba(184, 50, 39, 0.11)';
    ctx.fill('evenodd');
    ctx.strokeStyle = isDark ? 'rgba(232, 93, 82, 0.78)' : 'rgba(184, 50, 39, 0.68)';
    ctx.lineWidth = 1.4;
    ctx.stroke();
    ctx.restore();
  }

  const occupied = [];
  const canPlace = (x, y, w, h) => {
    const pad = 4;
    const x0 = x - w / 2 - pad;
    const y0 = y - h / 2 - pad;
    const x1 = x + w / 2 + pad;
    const y1 = y + h / 2 + pad;
    if (x0 < 8 || y0 < 8 || x1 > engine.width - 8 || y1 > engine.height - 8) return false;
    for (const box of occupied) {
      if (!(x1 < box[0] || x0 > box[2] || y1 < box[1] || y0 > box[3])) return false;
    }
    occupied.push([x0, y0, x1, y1]);
    return true;
  };

  const haloStroke = isDark ? 'rgba(16, 21, 28, 0.9)' : 'rgba(252, 249, 242, 0.88)';
  const drawLabels = (items, font, fillStyle, textHeight, prioritizeHan, transformName) => {
    if (!items || !items.length) return;
    ctx.save();
    ctx.font = font;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = haloStroke;
    ctx.lineWidth = 3;
    ctx.fillStyle = fillStyle;

    const visibleItems = [];
    for (const item of items) {
      const c = item.c;
      if (!c || c[0] < minLon || c[0] > maxLon || c[1] < minLat || c[1] > maxLat) continue;
      visibleItems.push(item);
    }
    if (prioritizeHan) {
      visibleItems.sort((a, b) => (HAN_RE.test(b.n) ? 1 : 0) - (HAN_RE.test(a.n) ? 1 : 0));
    }

    for (const item of visibleItems) {
      const [x, y] = engine.lonLatToScreen(item.c[0], item.c[1]);
      const label = transformName ? transformName(item.n) : item.n;
      const w = ctx.measureText(label).width;
      if (!canPlace(x, y, w, textHeight)) continue;
      ctx.strokeText(label, x, y);
      ctx.fillText(label, x, y);
    }
    ctx.restore();
  };

  if (zoom < 8.2 && adminData.provinces) {
    drawLabels(
      adminData.provinces,
      '600 11.5px Georgia, "Songti SC", "Noto Serif SC", serif',
      isDark ? 'rgba(184, 198, 216, 0.72)' : 'rgba(54, 68, 84, 0.72)',
      14,
      false,
      normalizeProvName,
    );
  }
  if (zoom >= 6.8 && relatedCounties.length) {
    drawLabels(
      relatedCounties,
      '500 10.5px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif',
      isDark ? 'rgba(196, 174, 152, 0.78)' : 'rgba(82, 56, 48, 0.82)',
      12,
      true,
    );
  }
  if (hoverCounty && hoverCounty.c) {
    const [hx, hy] = engine.lonLatToScreen(hoverCounty.c[0], hoverCounty.c[1]);
    if (hx > 10 && hx < engine.width - 10 && hy > 10 && hy < engine.height - 10) {
      ctx.save();
      ctx.font = '600 11px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineJoin = 'round';
      ctx.strokeStyle = isDark ? 'rgba(16, 21, 28, 0.96)' : 'rgba(252, 249, 242, 0.96)';
      ctx.lineWidth = 3.5;
      ctx.fillStyle = isDark ? '#f27c72' : '#9e281f';
      ctx.strokeText(hoverCounty.n, hx, hy);
      ctx.fillText(hoverCounty.n, hx, hy);
      ctx.restore();
    }
  }

  ctx.restore();
}
