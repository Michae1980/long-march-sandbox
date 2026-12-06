/* Long March Sandbox — Native SVG Tactical, Barrier, Track & Tour Renderer (MIT) */
import { svgEl } from '../core/dom.js';
import { dateToOffset, daysDiff } from '../core/geo.js';
import { t } from '../core/i18n.js';
import { LabelPlacer } from './label-placer.js';

const FRONT_ARMY_IDS = new Set(['red-1-hq', 'red-4', 'red-2']);

function resolveUnitLabelColor(hex, faction, isDark) {
  const fallback = isDark
    ? (faction === 'red' ? '#ff9c92' : '#8ec5f7')
    : (faction === 'red' ? '#9e281f' : '#234a70');
  if (typeof hex !== 'string' || !/^#[0-9a-fA-F]{6}$/.test(hex)) return fallback;

  const r = parseInt(hex.slice(1, 3), 16) / 255;
  const g = parseInt(hex.slice(3, 5), 16) / 255;
  const b = parseInt(hex.slice(5, 7), 16) / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const d = max - min;
  let h = 0;
  let s = 0;
  let l = (max + min) / 2;

  if (d > 0) {
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    if (max === r) h = ((g - b) / d + (g < b ? 6 : 0)) / 6;
    else if (max === g) h = ((b - r) / d + 2) / 6;
    else h = ((r - g) / d + 4) / 6;
  }

  if (isDark) {
    l = Math.max(0.70, Math.min(0.80, l));
    s = Math.max(s, 0.58);
  } else {
    l = Math.max(0.24, Math.min(0.39, l));
    s = Math.max(s, 0.50);
  }

  const hue2rgb = (p, q, tRaw) => {
    let t = tRaw;
    if (t < 0) t += 1;
    if (t > 1) t -= 1;
    if (t < 1 / 6) return p + (q - p) * 6 * t;
    if (t < 1 / 2) return q;
    if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
    return p;
  };
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  const toHex = (v) => Math.round(v * 255).toString(16).padStart(2, '0');
  return `#${toHex(hue2rgb(p, q, h + 1 / 3))}${toHex(hue2rgb(p, q, h))}${toHex(hue2rgb(p, q, h - 1 / 3))}`;
}

export function interpolateAtDate(points, targetDate) {
  if (!points || !points.length || targetDate < points[0].date) return null;
  for (let i = 0; i < points.length; i += 1) {
    const p = points[i];
    if (p.date === targetDate) return { ...p, interpolated: false };
    if (p.date > targetDate) {
      if (i === 0) return null;
      const prev = points[i - 1];
      const span = Math.max(1, daysDiff(prev.date, p.date));
      const ratio = Math.max(0, Math.min(1, daysDiff(prev.date, targetDate) / span));
      return {
        date: targetDate,
        lon: prev.lon + (p.lon - prev.lon) * ratio,
        lat: prev.lat + (p.lat - prev.lat) * ratio,
        elev_m: prev.elev_m != null && p.elev_m != null
          ? Math.round(prev.elev_m + (p.elev_m - prev.elev_m) * ratio)
          : prev.elev_m ?? null,
        place: `${prev.place} → ${p.place}`,
        activity: prev.activity,
        strength_est: prev.strength_est || null,
        summary: t('interpSummary', { date: prev.date, from: prev.place, to: p.place }),
        source: prev.source,
        confidence: 'approx',
        interpolated: true,
      };
    }
  }
  return { ...points[points.length - 1], interpolated: false };
}

export function sampleTrack(points, currentDate, trailDays = 0) {
  if (!points || !points.length) return null;
  if (currentDate < points[0].date) return null;

  const lastDate = points[points.length - 1].date;
  let fadeFactor = 1.0;
  if (currentDate > lastDate) {
    const daysPast = daysDiff(lastDate, currentDate);
    if (daysPast > 10) return null;
    fadeFactor = Math.max(0.08, 1 - daysPast / 10);
  }

  const history = [];
  for (let i = 0; i < points.length; i += 1) {
    const p = points[i];
    if (p.date <= currentDate) history.push(p);
    else break;
  }
  const headIdx = history.length - 1;
  const current = interpolateAtDate(points, currentDate);
  if (!current || headIdx < 0) return null;

  if (trailDays <= 0) {
    return {
      current,
      history,
      visibleHistory: history,
      tailAnchor: null,
      transitionWake: [],
      archiveWake: [],
      fadeFactor,
    };
  }

  const refOff = dateToOffset(points[headIdx].date);
  let tailIdx = headIdx;
  while (tailIdx > 0 && (refOff - dateToOffset(points[tailIdx - 1].date)) <= trailDays) {
    tailIdx -= 1;
  }
  if (headIdx > 0 && tailIdx === headIdx) tailIdx = headIdx - 1;

  const visibleHistory = history.slice(tailIdx);
  const tailRefOff = dateToOffset(points[tailIdx].date);
  let wakeStartIdx = tailIdx;
  while (wakeStartIdx > 0 && (tailRefOff - dateToOffset(points[wakeStartIdx - 1].date)) <= 20) {
    wakeStartIdx -= 1;
  }
  if (tailIdx > 0 && wakeStartIdx === tailIdx) wakeStartIdx = tailIdx - 1;

  const transitionWake = tailIdx > 0 ? history.slice(wakeStartIdx, tailIdx + 1) : [];
  const archiveWake = wakeStartIdx > 0 ? history.slice(0, wakeStartIdx + 1) : [];

  return {
    current,
    history,
    visibleHistory,
    tailAnchor: null,
    transitionWake,
    archiveWake,
    fadeFactor,
  };
}

export function renderGrid(gGrid, engine, visible) {
  gGrid.replaceChildren();
  if (!visible) return;
  const frag = document.createDocumentFragment();
  const step = engine.view.zoom >= 8 ? 1 : engine.view.zoom >= 6.5 ? 2 : 4;
  const [minLon, maxLat] = engine.screenToLonLat(0, 0);
  const [maxLon, minLat] = engine.screenToLonLat(engine.width, engine.height);

  const startLon = Math.floor(minLon / step) * step;
  for (let lon = startLon; lon <= maxLon + step; lon += step) {
    const [x] = engine.lonLatToScreen(lon, engine.view.lat);
    frag.appendChild(svgEl('line', { x1: x.toFixed(1), y1: 0, x2: x.toFixed(1), y2: engine.height }));
    const txt = svgEl('text', { x: (x + 4).toFixed(1), y: 14 });
    txt.textContent = `${lon}°E`;
    frag.appendChild(txt);
  }

  const startLat = Math.floor(minLat / step) * step;
  for (let lat = startLat; lat <= maxLat + step; lat += step) {
    const [, y] = engine.lonLatToScreen(engine.view.lon, lat);
    frag.appendChild(svgEl('line', { x1: 0, y1: y.toFixed(1), x2: engine.width, y2: y.toFixed(1) }));
    const txt = svgEl('text', { x: 6, y: (y - 4).toFixed(1) });
    txt.textContent = `${lat}°N`;
    frag.appendChild(txt);
  }
  gGrid.appendChild(frag);
}

export function renderHydroLabels(gHydro, engine, rivers, visible, onSelect, placer) {
  gHydro.replaceChildren();
  if (!visible || !rivers || !rivers.length) return;
  const zoom = engine.view.zoom;
  for (const r of rivers) {
    if (r.min_zoom && zoom < r.min_zoom - 0.6) continue;
    const [lx, ly] = engine.lonLatToScreen(r.label_at[0], r.label_at[1]);
    if (lx > -40 && lx < engine.width + 40 && ly > -20 && ly < engine.height + 20) {
      if (placer) {
        placer.add({
          x: lx,
          y: ly,
          text: r.name,
          priority: 42,
          fontSize: 11.5,
          anchorRadius: 2,
          className: 'hydro-label',
          onClick: onSelect ? () => onSelect({ type: 'river', data: r }) : null,
        });
      }
    }
  }
}

export function renderBarriers(gBarriers, engine, barriers, currentDate, visible, onSelect, placer) {
  gBarriers.replaceChildren();
  const activeList = [];
  if (!visible) return activeList;

  const frag = document.createDocumentFragment();
  for (const b of barriers) {
    if (currentDate < b.from_date || currentDate > b.to_date) continue;
    const breached = !!(b.breach_date && currentDate >= b.breach_date);
    activeList.push({ ...b, breached });

    const coords = b.geometry.type === 'Polygon'
      ? (b.geometry.coordinates[0] || [])
      : (b.geometry.coordinates || []);
    const pts = coords.map(([lon, lat]) => engine.lonLatToScreen(lon, lat));
    if (pts.length < 2) continue;

    const d = pts.map(([x, y], idx) => `${idx === 0 ? 'M' : 'L'}${x.toFixed(1)} ${y.toFixed(1)}`).join(' ');
    const line = svgEl('path', {
      d,
      class: 'barrier-line',
      stroke: breached ? 'var(--red)' : 'var(--warn)',
      'stroke-width': breached ? 2.4 : 3.4,
      'stroke-dasharray': breached ? '6 6' : '10 4',
      opacity: breached ? 0.76 : 0.94,
    });
    line.addEventListener('click', () => onSelect({ type: 'barrier', data: { ...b, breached } }));
    frag.appendChild(line);

    const mid = pts[Math.floor(pts.length / 2)];
    if (placer) {
      placer.add({
        x: mid[0],
        y: mid[1],
        text: breached ? t('breachedParen', { name: b.name }) : b.name,
        priority: 72,
        fontSize: 10.5,
        anchorRadius: 5,
        className: 'barrier-label',
        fill: breached ? 'var(--red)' : null,
      });
    }

    if (breached && b.breach_point) {
      const [bx, by] = engine.lonLatToScreen(b.breach_point[0], b.breach_point[1]);
      const ring = svgEl('circle', {
        cx: bx.toFixed(1),
        cy: by.toFixed(1),
        r: 7,
        fill: 'rgba(184, 50, 39, 0.18)',
        stroke: 'var(--red)',
        'stroke-width': 1.8,
        class: 'barrier-breach',
      });
      ring.addEventListener('click', () => onSelect({ type: 'barrier', data: { ...b, breached } }));
      frag.appendChild(ring);
    }
  }
  gBarriers.appendChild(frag);
  return activeList;
}

function unitArrowStyle(unit, current, isBoosted, zoom = 6.5, activeCount = 1) {
  let strength = unit.faction === 'red' ? 12000 : 25000;
  if (Array.isArray(unit.initial_strength) && unit.initial_strength.length === 2) {
    strength = (unit.initial_strength[0] + unit.initial_strength[1]) / 2;
  }
  if (current && Array.isArray(current.strength_est) && current.strength_est.length === 2) {
    const mid = (current.strength_est[0] + current.strength_est[1]) / 2;
    if (mid > 0) strength = mid;
  }

  let tier;
  if (strength >= 50000) {
    tier = { rank: 5, strokeW: 4.8, headLen: 18.0, headHalfW: 8.2, dotR: 5.8 };
  } else if (strength >= 16000) {
    tier = { rank: 4, strokeW: 3.9, headLen: 15.5, headHalfW: 7.0, dotR: 5.2 };
  } else if (strength >= 8500) {
    tier = { rank: 3, strokeW: 3.1, headLen: 13.0, headHalfW: 5.9, dotR: 4.6 };
  } else if (strength >= 4000) {
    tier = { rank: 2, strokeW: 2.4, headLen: 11.0, headHalfW: 5.0, dotR: 4.0 };
  } else {
    tier = { rank: 1, strokeW: 1.8, headLen: 9.5, headHalfW: 4.3, dotR: 3.6 };
  }

  const zoomScale = Math.max(0.84, Math.min(1.16, 0.84 + (zoom - 5.0) * 0.08));
  const crowdScale = (!isBoosted && activeCount > 6) ? Math.max(0.76, 1 - (activeCount - 6) * 0.025) : 1.0;
  const isKmt = unit.faction === 'kmt';
  const isFrontArmy = FRONT_ARMY_IDS.has(unit.id);
  const kmtScale = isKmt ? 0.82 : 1.0;
  const boost = isBoosted ? 1.18 : 1.0;

  return {
    rank: tier.rank,
    isFrontArmy,
    dashArray: isKmt ? (tier.rank >= 4 ? '10 5' : '7 4') : null,
    strokeW: +(tier.strokeW * kmtScale * crowdScale * (0.88 + 0.12 * zoomScale) * boost).toFixed(2),
    headLen: +(tier.headLen * (isKmt ? 0.88 : 1.0) * crowdScale * zoomScale * (isBoosted ? 1.14 : 1.0)).toFixed(2),
    headHalfW: +(tier.headHalfW * (isKmt ? 0.88 : 1.0) * crowdScale * zoomScale * (isBoosted ? 1.14 : 1.0)).toFixed(2),
    dotR: +(tier.dotR * (0.9 + 0.1 * zoomScale) * (isBoosted ? 1.14 : 1.0)).toFixed(2),
    curveBias: unit.curve_bias ?? (unit.faction === 'red' ? 0.1 : -0.1),
  };
}

function lerpPt(a, b, t) {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
}

function distPt(a, b) {
  return Math.hypot(b[0] - a[0], b[1] - a[1]);
}

function splitCubicAt(p0, p1, p2, p3, t) {
  const q0 = lerpPt(p0, p1, t);
  const q1 = lerpPt(p1, p2, t);
  const q2 = lerpPt(p2, p3, t);
  const r0 = lerpPt(q0, q1, t);
  const r1 = lerpPt(q1, q2, t);
  const s = lerpPt(r0, r1, t);
  return { c1: q0, c2: r0, end: s, tangentFrom: r0 };
}

function buildCurvedArrowGeom(rawPts, curveBias = 0.12, pullBackPx = 0, notchBackPx = 0, midSpacingPx = 190) {
  if (!rawPts || rawPts.length < 2) return null;
  const pts = [rawPts[0]];
  for (let i = 1; i < rawPts.length; i += 1) {
    if (distPt(pts[pts.length - 1], rawPts[i]) >= 1.5) pts.push(rawPts[i]);
  }
  if (pts.length < 2) return null;

  let totalLen = 0;
  for (let i = 0; i < pts.length - 1; i += 1) totalLen += distPt(pts[i], pts[i + 1]);
  if (totalLen < 2) return null;

  const segments = [];
  const n = pts.length;
  if (n === 2) {
    const p0 = pts[0];
    const p3 = pts[1];
    const dx = p3[0] - p0[0];
    const dy = p3[1] - p0[1];
    const len = Math.max(1, Math.hypot(dx, dy));
    const nx = -dy / len;
    const ny = dx / len;
    const sign = curveBias >= 0 ? 1 : -1;
    const mag = Math.min(10, len * Math.abs(curveBias) * 0.45);
    const ctrl = [(p0[0] + p3[0]) / 2 + nx * mag * sign, (p0[1] + p3[1]) / 2 + ny * mag * sign];
    const c1 = [p0[0] + (2 / 3) * (ctrl[0] - p0[0]), p0[1] + (2 / 3) * (ctrl[1] - p0[1])];
    const c2 = [p3[0] + (2 / 3) * (ctrl[0] - p3[0]), p3[1] + (2 / 3) * (ctrl[1] - p3[1])];
    segments.push({ p0, c1, c2, p3, len });
  } else {
    const uSeg = [];
    for (let i = 0; i < n - 1; i += 1) {
      const dx = pts[i + 1][0] - pts[i][0];
      const dy = pts[i + 1][1] - pts[i][1];
      const len = Math.max(1, Math.hypot(dx, dy));
      uSeg.push([dx / len, dy / len, len]);
    }
    const tan = [];
    for (let i = 0; i < n; i += 1) {
      if (i === 0) {
        tan.push([uSeg[0][0], uSeg[0][1]]);
      } else if (i === n - 1) {
        tan.push([uSeg[n - 2][0], uSeg[n - 2][1]]);
      } else {
        const sx = uSeg[i - 1][0] + uSeg[i][0];
        const sy = uSeg[i - 1][1] + uSeg[i][1];
        const sl = Math.hypot(sx, sy);
        tan.push(sl > 0.25 ? [sx / sl, sy / sl] : [0, 0]);
      }
    }
    for (let i = 0; i < n - 1; i += 1) {
      const p0 = pts[i];
      const p3 = pts[i + 1];
      const [ux, uy, len] = uSeg[i];
      const nx = -uy;
      const ny = ux;
      const handle = len * 0.24;
      const bow = Math.max(-3.5, Math.min(3.5, len * curveBias * 0.12));
      const c1 = [
        p0[0] + tan[i][0] * handle + nx * bow,
        p0[1] + tan[i][1] * handle + ny * bow,
      ];
      const c2 = [
        p3[0] - tan[i + 1][0] * handle + nx * bow,
        p3[1] - tan[i + 1][1] * handle + ny * bow,
      ];
      segments.push({ p0, c1, c2, p3, len });
    }
  }

  const last = segments[segments.length - 1];
  const approxLastLen = Math.max(
    1,
    (distPt(last.p0, last.c1) + distPt(last.c1, last.c2) + distPt(last.c2, last.p3) + last.len) * 0.5,
  );

  const tTip = pullBackPx > 0 ? Math.max(0.15, 1 - pullBackPx / approxLastLen) : 1;
  const tipSplit = tTip < 0.999 ? splitCubicAt(last.p0, last.c1, last.c2, last.p3, tTip) : {
    end: last.p3,
    tangentFrom: last.c2,
  };

  const tShaft = (pullBackPx + notchBackPx) > 0
    ? Math.max(0.05, 1 - (pullBackPx + notchBackPx) / approxLastLen)
    : 1;
  const shaftSplit = tShaft < 0.999 ? splitCubicAt(last.p0, last.c1, last.c2, last.p3, tShaft) : {
    c1: last.c1,
    c2: last.c2,
    end: last.p3,
  };

  let d = `M${segments[0].p0[0].toFixed(1)} ${segments[0].p0[1].toFixed(1)}`;
  for (let i = 0; i < segments.length - 1; i += 1) {
    const s = segments[i];
    d += ` C${s.c1[0].toFixed(1)} ${s.c1[1].toFixed(1)}, ${s.c2[0].toFixed(1)} ${s.c2[1].toFixed(1)}, ${s.p3[0].toFixed(1)} ${s.p3[1].toFixed(1)}`;
  }
  d += ` C${shaftSplit.c1[0].toFixed(1)} ${shaftSplit.c1[1].toFixed(1)}, ${shaftSplit.c2[0].toFixed(1)} ${shaftSplit.c2[1].toFixed(1)}, ${shaftSplit.end[0].toFixed(1)} ${shaftSplit.end[1].toFixed(1)}`;

  let tx = tipSplit.end[0] - tipSplit.tangentFrom[0];
  let ty = tipSplit.end[1] - tipSplit.tangentFrom[1];
  let tLen = Math.hypot(tx, ty);
  if (tLen < 0.5) {
    tx = last.p3[0] - last.p0[0];
    ty = last.p3[1] - last.p0[1];
    tLen = Math.max(1, Math.hypot(tx, ty));
  }

  const midHeads = [];
  if (midSpacingPx > 0) {
    const tipGuard = Math.max(54, notchBackPx * 2.8);
    for (let i = 0; i < segments.length; i += 1) {
      const s = segments[i];
      const segLen = (distPt(s.p0, s.c1) + distPt(s.c1, s.c2) + distPt(s.c2, s.p3) + s.len) * 0.5;
      if (segLen < 200) continue;
      const count = Math.min(3, Math.max(1, Math.floor(segLen / midSpacingPx)));
      for (let k = 1; k <= count; k += 1) {
        const t = k / (count + 1);
        const sp = splitCubicAt(s.p0, s.c1, s.c2, s.p3, t);
        if (distPt(sp.end, tipSplit.end) < tipGuard) continue;
        let mx = sp.end[0] - sp.tangentFrom[0];
        let my = sp.end[1] - sp.tangentFrom[1];
        let mLen = Math.hypot(mx, my);
        if (mLen < 0.5) {
          mx = s.p3[0] - s.p0[0];
          my = s.p3[1] - s.p0[1];
          mLen = Math.max(1, Math.hypot(mx, my));
        }
        midHeads.push({ tip: sp.end, dir: [mx / mLen, my / mLen] });
      }
    }
  }

  return {
    d,
    tip: tipSplit.end,
    dir: [tx / tLen, ty / tLen],
    totalLen,
    midHeads,
  };
}

function buildSculptedArrowhead(tip, dir, headLen, headHalfW, fill, opacity = 1, isBoosted = false) {
  const [ux, uy] = dir;
  const bx = -ux;
  const by = -uy;
  const nx = -uy;
  const ny = ux;

  const leftX = tip[0] + bx * headLen + nx * headHalfW;
  const leftY = tip[1] + by * headLen + ny * headHalfW;
  const notchX = tip[0] + bx * (headLen * 0.68);
  const notchY = tip[1] + by * (headLen * 0.68);
  const rightX = tip[0] + bx * headLen - nx * headHalfW;
  const rightY = tip[1] + by * headLen - ny * headHalfW;

  const points = [
    `${tip[0].toFixed(1)},${tip[1].toFixed(1)}`,
    `${leftX.toFixed(1)},${leftY.toFixed(1)}`,
    `${notchX.toFixed(1)},${notchY.toFixed(1)}`,
    `${rightX.toFixed(1)},${rightY.toFixed(1)}`,
  ].join(' ');

  return svgEl('polygon', {
    points,
    fill,
    stroke: isBoosted ? '#fff8df' : 'var(--map-halo)',
    'stroke-width': (Math.max(1.0, Math.min(1.8, headLen * 0.08)) + (isBoosted ? 0.5 : 0)).toFixed(2),
    'stroke-linejoin': 'round',
    opacity,
    class: isBoosted ? 'tactical-arrowhead is-boosted' : 'tactical-arrowhead',
  });
}

export function renderManeuvers(gManeuvers, engine, campaigns, currentDate, visible, placer) {
  if (!gManeuvers) return;
  gManeuvers.replaceChildren();
  if (!visible || !campaigns || !campaigns.length) return;
  const frag = document.createDocumentFragment();
  const zoomScale = Math.max(0.84, Math.min(1.16, 0.84 + (engine.view.zoom - 5.0) * 0.08));

  for (const c of campaigns) {
    if (!Array.isArray(c.maneuvers)) continue;
    for (const m of c.maneuvers) {
      if (currentDate < m.from_date || currentDate > m.to_date) continue;
      const pts = (m.path || []).map(([lon, lat]) => engine.lonLatToScreen(lon, lat));
      if (pts.length < 2) continue;

      const isRed = m.faction === 'red';
      const isAdvance = m.kind === 'advance';
      const isDashed = m.kind === 'feint' || m.kind === 'encircle' || !isRed;
      const strokeW = (isAdvance ? 3.8 : 2.9) * (0.9 + 0.1 * zoomScale);
      const headLen = (isAdvance ? 16.5 : 13.5) * zoomScale;
      const headHalfW = (isAdvance ? 7.5 : 6.2) * zoomScale;
      const color = isRed ? '#b83227' : '#2e5c8a';

      const geom = buildCurvedArrowGeom(pts, isRed ? 0.14 : -0.14, 0, headLen * 0.62, 0);
      if (!geom) continue;

      frag.appendChild(svgEl('path', {
        d: geom.d,
        class: 'maneuver-line',
        stroke: 'var(--map-halo-soft)',
        'stroke-width': (strokeW + 2.0).toFixed(2),
        'stroke-dasharray': isDashed ? '8 5' : null,
        opacity: 0.72,
      }));
      frag.appendChild(svgEl('path', {
        d: geom.d,
        class: 'maneuver-line',
        stroke: color,
        'stroke-width': strokeW.toFixed(2),
        'stroke-dasharray': isDashed ? '8 5' : null,
        opacity: 0.74,
      }));
      if (geom.totalLen >= 14) {
        frag.appendChild(buildSculptedArrowhead(geom.tip, geom.dir, headLen, headHalfW, color, 0.78));
      }

      const anchor = pts[Math.floor(pts.length / 2)];
      if (placer) {
        placer.add({
          x: anchor[0],
          y: anchor[1],
          text: m.label,
          priority: 66,
          fontSize: 10.5,
          anchorRadius: 4,
          className: 'maneuver-label',
          fill: isRed ? 'var(--maneuver-red-text)' : 'var(--maneuver-kmt-text)',
        });
      }
    }
  }
  gManeuvers.appendChild(frag);
}

function buildWaypointGlyph(px, py, activity, unit, isBoosted, opacity) {
  const g = svgEl('g', { class: 'tactical-glyph', opacity });
  const x = px.toFixed(1);
  const y = py.toFixed(1);
  const scale = isBoosted ? 1.2 : 1.0;

  if (activity === 'meeting') {
    const rOut = 6.4 * scale;
    const rIn = 2.8 * scale;
    const pts = [];
    for (let i = 0; i < 10; i += 1) {
      const ang = -Math.PI / 2 + (i * Math.PI) / 5;
      const r = i % 2 === 0 ? rOut : rIn;
      pts.push(`${(px + Math.cos(ang) * r).toFixed(1)},${(py + Math.sin(ang) * r).toFixed(1)}`);
    }
    g.appendChild(svgEl('polygon', {
      points: pts.join(' '), fill: '#d49b27', stroke: '#7a1c15', 'stroke-width': 1.2,
    }));
    return g;
  }

  if (activity === 'battle') {
    const s = 5.4 * scale;
    g.appendChild(svgEl('polygon', {
      points: `${x},${(py - s).toFixed(1)} ${(px + s).toFixed(1)},${y} ${x},${(py + s).toFixed(1)} ${(px - s).toFixed(1)},${y}`,
      fill: unit.color, stroke: 'var(--map-halo)', 'stroke-width': 1.5,
    }));
    return g;
  }

  if (activity === 'crossing') {
    g.appendChild(svgEl('circle', {
      cx: x, cy: y, r: (5.4 * scale).toFixed(1),
      fill: 'var(--map-halo)', stroke: unit.color, 'stroke-width': 1.8,
    }));
    g.appendChild(svgEl('circle', {
      cx: x, cy: y, r: (2.3 * scale).toFixed(1), fill: '#357499',
    }));
    return g;
  }

  if (activity === 'mountain' || activity === 'grassland') {
    const s = 5.8 * scale;
    g.appendChild(svgEl('polygon', {
      points: `${x},${(py - s).toFixed(1)} ${(px + s).toFixed(1)},${(py + s * 0.78).toFixed(1)} ${(px - s).toFixed(1)},${(py + s * 0.78).toFixed(1)}`,
      fill: activity === 'mountain' ? '#586e7d' : '#5f7d58',
      stroke: 'var(--map-halo)', 'stroke-width': 1.5,
    }));
    return g;
  }

  if (activity === 'join') {
    g.appendChild(svgEl('circle', {
      cx: x, cy: y, r: (6.6 * scale).toFixed(1),
      fill: '#b83227', stroke: '#f3d27a', 'stroke-width': 2.0,
    }));
    g.appendChild(svgEl('circle', {
      cx: x, cy: y, r: (2.2 * scale).toFixed(1), fill: '#fffdf8',
    }));
    return g;
  }

  g.appendChild(svgEl('circle', {
    cx: x, cy: y,
    r: (unit.faction === 'red' ? 4.2 : 3.5) * scale,
    fill: unit.color, class: 'track-node',
  }));
  return g;
}

export function renderTracksAndUnits(layers, engine, unitsById, tracks, currentDate, opts, onSelect, placer) {
  const { gTracks, gUnits } = layers;
  gTracks.replaceChildren();
  gUnits.replaceChildren();

  const trackFrag = document.createDocumentFragment();
  const unitFrag = document.createDocumentFragment();
  const livePositions = [];

  const hlId = opts.highlightUnitId || null;
  const zoom = engine.view.zoom;

  const activeUnits = [];
  for (const tr of tracks) {
    const unit = unitsById.get(tr.unit_id);
    if (!unit) continue;
    if (unit.faction === 'red') {
      if (!opts.showRed) continue;
      if (opts.visibleUnits && opts.visibleUnits[unit.id] === false) continue;
    }
    if (unit.faction === 'kmt' && !opts.showKmt) continue;

    const sampled = sampleTrack(tr.points, currentDate, opts.trailDays);
    if (!sampled) continue;

    livePositions.push({ unit, current: sampled.current });
    activeUnits.push({ unit, sampled });
  }

  const activeCount = activeUnits.length;
  const renderItems = activeUnits.map(({ unit, sampled }) => {
    const isDimmed = !!(hlId && hlId !== unit.id);
    const isBoosted = !!(hlId && hlId === unit.id);
    const style = unitArrowStyle(unit, sampled.current, isBoosted, zoom, activeCount);
    return { unit, sampled, isDimmed, isBoosted, style };
  });

  renderItems.sort((a, b) => {
    if (a.isBoosted !== b.isBoosted) return a.isBoosted ? 1 : -1;
    if (a.unit.faction !== b.unit.faction) return a.unit.faction === 'kmt' ? -1 : 1;
    return b.style.rank - a.style.rank;
  });

  for (const { unit, sampled, isDimmed, isBoosted, style } of renderItems) {
    const crowdAlpha = (!hlId && activeCount > 8) ? (unit.faction === 'kmt' ? 0.78 : 0.94) : 1;
    const unitOpacity = (isDimmed ? 0.56 : crowdAlpha) * sampled.fadeFactor;

    if (opts.trailDays > 0 && sampled.archiveWake.length > 1) {
      const archPts = sampled.archiveWake.map((p) => engine.lonLatToScreen(p.lon, p.lat));
      const archGeom = buildCurvedArrowGeom(archPts, style.curveBias, 0, 0, 0);
      if (archGeom) {
        trackFrag.appendChild(svgEl('path', {
          d: archGeom.d,
          class: 'track-path',
          stroke: unit.color,
          'stroke-width': Math.max(1.1, style.strokeW * 0.34).toFixed(2),
          opacity: (isDimmed ? 0.06 : (isBoosted ? 0.20 : 0.10)) * sampled.fadeFactor,
          'stroke-dasharray': style.dashArray,
        }));
      }
    }

    if (opts.trailDays > 0 && sampled.transitionWake.length > 1) {
      const wakePts = sampled.transitionWake.map((p) => engine.lonLatToScreen(p.lon, p.lat));
      const wakeGeom = buildCurvedArrowGeom(wakePts, style.curveBias, 0, 0, 0);
      if (wakeGeom) {
        trackFrag.appendChild(svgEl('path', {
          d: wakeGeom.d,
          class: 'track-path',
          stroke: unit.color,
          'stroke-width': Math.max(1.4, style.strokeW * 0.48).toFixed(2),
          opacity: (isDimmed ? 0.12 : (isBoosted ? 0.36 : 0.22)) * sampled.fadeFactor,
          'stroke-dasharray': style.dashArray,
        }));
      }
    }

    const activePts = [];
    if (sampled.tailAnchor) {
      activePts.push(engine.lonLatToScreen(sampled.tailAnchor.lon, sampled.tailAnchor.lat));
    } else if (sampled.history.length && !sampled.visibleHistory.length) {
      activePts.push(engine.lonLatToScreen(sampled.history[0].lon, sampled.history[0].lat));
    }
    for (const p of sampled.visibleHistory) activePts.push(engine.lonLatToScreen(p.lon, p.lat));
    const curScreen = engine.lonLatToScreen(sampled.current.lon, sampled.current.lat);
    activePts.push(curScreen);

    if (activePts.length >= 2) {
      const pullBack = style.dotR + 2.0;
      const notchBack = style.headLen * 0.62;
      const midSpacing = (isBoosted || style.isFrontArmy) ? 280 : 0;
      const geom = buildCurvedArrowGeom(activePts, style.curveBias, pullBack, notchBack, midSpacing);
      if (geom) {
        if (isBoosted) {
          trackFrag.appendChild(svgEl('path', {
            d: geom.d,
            class: 'track-path track-boost-aura',
            stroke: unit.color,
            'stroke-width': (style.strokeW + 5.5).toFixed(2),
            opacity: 0.24,
          }));
        }
        trackFrag.appendChild(svgEl('path', {
          d: geom.d,
          class: 'track-path',
          stroke: 'var(--map-halo-soft)',
          'stroke-width': (style.strokeW + (isBoosted ? 2.4 : 1.8)).toFixed(2),
          opacity: isDimmed ? 0.42 : (isBoosted ? 0.94 : 0.72),
          'stroke-dasharray': style.dashArray,
        }));
        trackFrag.appendChild(svgEl('path', {
          d: geom.d,
          class: 'track-path',
          stroke: unit.color,
          'stroke-width': style.strokeW,
          opacity: unitOpacity,
          'stroke-dasharray': style.dashArray,
        }));
        if (style.isFrontArmy && !isBoosted) {
          trackFrag.appendChild(svgEl('path', {
            d: geom.d,
            class: 'track-path',
            stroke: 'rgba(255, 244, 218, 0.56)',
            'stroke-width': Math.max(1.1, style.strokeW * 0.24).toFixed(2),
            opacity: isDimmed ? 0.45 : 0.85,
          }));
        }
        if (isBoosted) {
          trackFrag.appendChild(svgEl('path', {
            d: geom.d,
            class: 'track-path track-flow-stream',
            stroke: 'rgba(255, 250, 232, 0.94)',
            'stroke-width': Math.max(1.6, style.strokeW * 0.4).toFixed(2),
            'stroke-dasharray': '12 16',
          }));
        }
        if (geom.midHeads && geom.midHeads.length) {
          const midLen = style.headLen * 0.68;
          const midHalfW = style.headHalfW * 0.68;
          for (const mh of geom.midHeads) {
            const [mx, my] = mh.tip;
            if (mx < -60 || mx > engine.width + 60 || my < -60 || my > engine.height + 60) continue;
            trackFrag.appendChild(
              buildSculptedArrowhead(mh.tip, mh.dir, midLen, midHalfW, unit.color, unitOpacity, isBoosted),
            );
          }
        }
        if (geom.totalLen >= 14) {
          trackFrag.appendChild(
            buildSculptedArrowhead(geom.tip, geom.dir, style.headLen, style.headHalfW, unit.color, unitOpacity, isBoosted),
          );
        }
      }
    }

    for (const pt of sampled.visibleHistory) {
      const [px, py] = engine.lonLatToScreen(pt.lon, pt.lat);
      const glyph = buildWaypointGlyph(px, py, pt.activity, unit, isBoosted, unitOpacity);
      glyph.addEventListener('click', () => onSelect({ type: 'point', unit, data: pt }));
      unitFrag.appendChild(glyph);

      const isMajorPt = pt.activity === 'battle' || pt.activity === 'meeting' || pt.activity === 'crossing' || pt.activity === 'join' || pt.activity === 'mountain';
      if (placer && (isBoosted || zoom >= 6.3 || isMajorPt)) {
        placer.add({
          x: px,
          y: py,
          text: pt.place.split('（')[0],
          priority: isBoosted ? 90 : (isMajorPt ? 74 : 46),
          fontSize: 10.2,
          anchorRadius: 6,
          className: 'place-label',
          opacity: isDimmed ? 0.72 : 1,
        });
      }
    }

    if (isBoosted) {
      unitFrag.appendChild(svgEl('circle', {
        cx: curScreen[0].toFixed(1),
        cy: curScreen[1].toFixed(1),
        r: (style.dotR + 3).toFixed(1),
        fill: 'none',
        stroke: unit.color,
        'stroke-width': 2.2,
        class: 'unit-beacon-ring',
      }));
    }
    const halo = svgEl('circle', {
      cx: curScreen[0].toFixed(1),
      cy: curScreen[1].toFixed(1),
      r: (style.dotR + (isBoosted ? 6.0 : 4.0)).toFixed(1),
      fill: unit.faction === 'red' ? 'rgba(184, 50, 39, 0.22)' : 'rgba(46, 92, 138, 0.2)',
      opacity: unitOpacity,
    });
    const marker = svgEl('circle', {
      cx: curScreen[0].toFixed(1),
      cy: curScreen[1].toFixed(1),
      r: style.dotR.toFixed(1),
      fill: unit.color,
      opacity: unitOpacity,
      class: 'unit-dot',
    });
    marker.addEventListener('click', () => onSelect({ type: 'point', unit, data: sampled.current }));
    unitFrag.appendChild(halo);
    unitFrag.appendChild(marker);

    if (placer) {
      const isDark = opts.theme === 'dark';
      const labelColor = resolveUnitLabelColor(unit.color, unit.faction, isDark);
      placer.add({
        x: curScreen[0],
        y: curScreen[1],
        text: unit.short_name || unit.name,
        priority: isBoosted ? 100 : (unit.faction === 'red' ? 88 : 82),
        fontSize: 10.5,
        fontWeight: isBoosted ? '700' : '600',
        anchorRadius: style.dotR + 3,
        className: 'unit-label',
        fill: labelColor,
        opacity: isDimmed ? 0.72 : sampled.fadeFactor,
        onClick: () => onSelect({ type: 'point', unit, data: sampled.current }),
        badge: {
          bg: unit.faction === 'red' ? 'var(--unit-badge-red-bg)' : 'var(--unit-badge-kmt-bg)',
          border: labelColor,
          accent: labelColor,
          dashed: unit.faction === 'kmt',
          boosted: isBoosted,
        },
      });
    }
  }

  gTracks.appendChild(trackFrag);
  gUnits.appendChild(unitFrag);
  return livePositions;
}

export function renderDeepOverlays(gOverlays, engine, overlays, currentDate, visible, onSelect, placer) {
  if (!gOverlays) return;
  gOverlays.replaceChildren();
  if (!visible || !overlays || !overlays.length) return;

  const frag = document.createDocumentFragment();
  for (const ov of overlays) {
    const pts = (ov.points || []).filter((p) => p.date <= currentDate);
    if (!pts.length) continue;

    const screenPts = pts.map((p) => engine.lonLatToScreen(p.lon, p.lat));
    if (screenPts.length >= 2) {
      const ovGeom = buildCurvedArrowGeom(screenPts, 0.12, 0, 0);
      if (ovGeom) {
        frag.appendChild(svgEl('path', {
          d: ovGeom.d,
          class: 'track-path',
          stroke: ov.color || '#8e44ad',
          'stroke-width': 2.8,
          'stroke-dasharray': '9 4 2 4',
          opacity: currentDate <= ov.to_date ? 0.92 : 0.42,
        }));
      }
    }

    for (const m of ov.maneuvers || []) {
      if (currentDate < m.from_date || currentDate > m.to_date) continue;
      const mpts = (m.path || []).map(([lon, lat]) => engine.lonLatToScreen(lon, lat));
      if (mpts.length < 2) continue;
      const isRed = m.faction === 'red';
      const mColor = isRed ? (ov.color || '#8e44ad') : '#2e5c8a';
      const mGeom = buildCurvedArrowGeom(mpts, isRed ? 0.14 : -0.14, 0, 8.5);
      if (!mGeom) continue;
      frag.appendChild(svgEl('path', {
        d: mGeom.d,
        class: 'maneuver-line',
        stroke: mColor,
        'stroke-width': 3.2,
        'stroke-dasharray': '6 4',
        opacity: 0.88,
      }));
      if (mGeom.totalLen >= 16) {
        frag.appendChild(buildSculptedArrowhead(mGeom.tip, mGeom.dir, 13.0, 6.2, mColor, 0.9));
      }
      const mid = mpts[Math.floor(mpts.length / 2)];
      if (placer) {
        placer.add({
          x: mid[0],
          y: mid[1],
          text: m.label,
          priority: 62,
          fontSize: 10.5,
          anchorRadius: 4,
          className: 'maneuver-label',
          fill: isRed ? '#7e3a6e' : 'var(--maneuver-kmt-text)',
        });
      }
    }

    const pseudoUnit = {
      id: ov.id,
      name: ov.name,
      short_name: ov.short_name,
      faction: ov.faction || 'red',
      color: ov.color || '#8e44ad',
    };
    const isActive = currentDate <= ov.to_date;
    for (const pt of pts) {
      const [px, py] = engine.lonLatToScreen(pt.lon, pt.lat);
      const g = buildWaypointGlyph(px, py, pt.activity, pseudoUnit, false, isActive ? 0.95 : 0.45);
      if (onSelect) g.addEventListener('click', () => onSelect({ type: 'point', unit: pseudoUnit, data: pt }));
      frag.appendChild(g);

      if (placer && (isActive || engine.view.zoom >= 6.8)) {
        placer.add({
          x: px,
          y: py,
          text: pt.place.split('（')[0],
          priority: 56,
          fontSize: 10.2,
          anchorRadius: 5,
          className: 'place-label',
        });
      }
    }
  }
  gOverlays.appendChild(frag);
}

export function renderTourOverlay(gTour, engine, tourTrack, activeIndex, onSelectStop) {
  if (!gTour) return;
  gTour.replaceChildren();
  if (!tourTrack || !Array.isArray(tourTrack.points) || !tourTrack.points.length) return;

  const frag = document.createDocumentFragment();
  const pts = tourTrack.points;

  if (activeIndex > 0 && activeIndex < pts.length) {
    const [x1, y1] = engine.lonLatToScreen(pts[activeIndex - 1].lon, pts[activeIndex - 1].lat);
    const [x2, y2] = engine.lonLatToScreen(pts[activeIndex].lon, pts[activeIndex].lat);
    const mx = (x1 + x2) / 2;
    const my = (y1 + y2) / 2;
    const cx = mx - (y2 - y1) * 0.16;
    const cy = my + (x2 - x1) * 0.16;
    frag.appendChild(svgEl('path', {
      d: `M${x1.toFixed(1)} ${y1.toFixed(1)} Q${cx.toFixed(1)} ${cy.toFixed(1)} ${x2.toFixed(1)} ${y2.toFixed(1)}`,
      class: 'tour-leg-arc',
      'marker-end': 'url(#arrowRed)',
    }));
  }

  pts.forEach((pt, idx) => {
    const [x, y] = engine.lonLatToScreen(pt.lon, pt.lat);
    if (x < -20 || x > engine.width + 20 || y < -20 || y > engine.height + 20) return;
    const isCur = idx === activeIndex;
    const isPast = idx < activeIndex;
    const c = svgEl('circle', {
      cx: x.toFixed(1),
      cy: y.toFixed(1),
      r: isCur ? 10.5 : 8.0,
      fill: isCur ? '#b83227' : (isPast ? '#8f473e' : '#5d6b78'),
      class: 'tour-badge-circle',
    });
    c.addEventListener('click', (e) => {
      e.stopPropagation();
      if (onSelectStop) onSelectStop(idx);
    });
    const t = svgEl('text', { x: x.toFixed(1), y: y.toFixed(1), class: 'tour-badge-num' });
    t.textContent = String(idx + 1);
    frag.appendChild(c);
    frag.appendChild(t);
  });

  gTour.appendChild(frag);
}

export function renderFigureOverlay(gFigure, engine, figure, activeIndex, onSelectMilestone) {
  if (!gFigure) return;
  gFigure.replaceChildren();
  if (!figure || !Array.isArray(figure.milestones) || !figure.milestones.length) return;

  const isKmt = figure.faction === 'kmt';
  const curColor = isKmt ? '#2a5988' : '#9a6412';
  const idleColor = isKmt ? '#4e7ca8' : '#b8832c';
  const markerEnd = isKmt ? 'url(#arrowKmt)' : 'url(#arrowGold)';

  const frag = document.createDocumentFragment();
  const pts = figure.milestones;
  const screenPts = pts.map((m) => engine.lonLatToScreen(m.lon, m.lat));
  if (screenPts.length >= 2) {
    const d = screenPts.map(([x, y], i) => `${i === 0 ? 'M' : 'L'}${x.toFixed(1)} ${y.toFixed(1)}`).join(' ');
    frag.appendChild(svgEl('path', {
      d,
      class: isKmt ? 'figure-path is-kmt' : 'figure-path',
    }));
  }
  if (activeIndex > 0 && activeIndex < pts.length) {
    const [x1, y1] = screenPts[activeIndex - 1];
    const [x2, y2] = screenPts[activeIndex];
    const mx = (x1 + x2) / 2;
    const my = (y1 + y2) / 2;
    const cx = mx - (y2 - y1) * 0.14;
    const cy = my + (x2 - x1) * 0.14;
    frag.appendChild(svgEl('path', {
      d: `M${x1.toFixed(1)} ${y1.toFixed(1)} Q${cx.toFixed(1)} ${cy.toFixed(1)} ${x2.toFixed(1)} ${y2.toFixed(1)}`,
      class: isKmt ? 'figure-leg-arc is-kmt' : 'figure-leg-arc',
      'marker-end': markerEnd,
    }));
  }
  pts.forEach((m, idx) => {
    const [x, y] = screenPts[idx];
    if (x < -20 || x > engine.width + 20 || y < -20 || y > engine.height + 20) return;
    const isCur = idx === activeIndex;
    const c = svgEl('circle', {
      cx: x.toFixed(1),
      cy: y.toFixed(1),
      r: isCur ? 11 : 8.5,
      fill: isCur ? curColor : idleColor,
      class: 'tour-badge-circle',
    });
    c.addEventListener('click', (e) => {
      e.stopPropagation();
      if (onSelectMilestone) onSelectMilestone(idx);
    });
    const t = svgEl('text', { x: x.toFixed(1), y: y.toFixed(1), class: 'tour-badge-num' });
    t.textContent = String(idx + 1);
    frag.appendChild(c);
    frag.appendChild(t);
  });
  gFigure.appendChild(frag);
}

export function updateScaleBar(scaleLabel, scaleLine, engine) {
  if (!scaleLabel || !scaleLine) return;
  const mpp = engine.metersPerPixel();
  const targetMeters = mpp * 100;
  const steps = [5000, 10000, 20000, 50000, 100000, 200000, 500000];
  let chosen = steps[steps.length - 1];
  for (const s of steps) {
    if (s >= targetMeters * 0.7) {
      chosen = s;
      break;
    }
  }
  const px = Math.max(36, Math.round(chosen / mpp));
  scaleLine.style.width = `${px}px`;
  scaleLabel.textContent = `${chosen / 1000} km`;
}

export function createLabelPlacer(engine) {
  return new LabelPlacer(engine.width, engine.height);
}
