/* Long March Sandbox — Interactive Elevation, Strength & Multi-Front Comparison Charts (MIT) */
import { svgEl } from '../core/dom.js';
import { daysDiff, END_DATE, START_DATE } from '../core/geo.js';
import { sampleTrack } from '../map/tactical-layer.js';

export function renderElevationProfile(svgNode, legendNode, track, currentDate, onJumpDate) {
  if (!svgNode) return;
  svgNode.replaceChildren();
  if (legendNode) legendNode.replaceChildren();
  const pts = (track && Array.isArray(track.points)) ? track.points.filter((p) => p.elev_m != null) : [];
  if (pts.length < 2) return;

  const W = 316;
  const H = 104;
  const padL = 30;
  const padR = 10;
  const padT = 12;
  const padB = 18;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;
  const spanStart = pts[0].date < START_DATE ? START_DATE : pts[0].date;
  const spanEnd = pts[pts.length - 1].date;
  const totalDays = Math.max(1, daysDiff(spanStart, spanEnd));
  const maxElev = Math.max(4500, ...pts.map((p) => p.elev_m));

  const xOf = (dateStr) => padL + (Math.max(0, Math.min(totalDays, daysDiff(spanStart, dateStr))) / totalDays) * plotW;
  const yOf = (m) => padT + (1 - Math.max(0, Math.min(maxElev, m)) / maxElev) * plotH;

  const frag = document.createDocumentFragment();
  for (const refM of [0, 2000, 4000]) {
    const y = yOf(refM);
    frag.appendChild(svgEl('line', {
      x1: padL, y1: y.toFixed(1), x2: W - padR, y2: y.toFixed(1),
      stroke: refM === 4000 ? 'rgba(184, 50, 39, 0.25)' : 'var(--line)',
      'stroke-width': 0.8,
      'stroke-dasharray': refM > 0 ? '3 3' : null,
    }));
    const t = svgEl('text', {
      x: (padL - 3).toFixed(1), y: (y + 3).toFixed(1),
      'text-anchor': 'end', 'font-size': 8.5, fill: 'var(--ink-3)',
    });
    t.textContent = refM === 0 ? '0' : `${refM / 1000}k`;
    frag.appendChild(t);
  }

  const coords = pts.map((p) => [xOf(p.date), yOf(p.elev_m)]);
  const lineD = coords.map(([x, y], i) => `${i === 0 ? 'M' : 'L'}${x.toFixed(1)} ${y.toFixed(1)}`).join(' ');
  const areaD = `${lineD} L${coords[coords.length - 1][0].toFixed(1)} ${(padT + plotH).toFixed(1)} L${coords[0][0].toFixed(1)} ${(padT + plotH).toFixed(1)} Z`;
  frag.appendChild(svgEl('path', { d: areaD, fill: 'rgba(184, 50, 39, 0.16)' }));
  frag.appendChild(svgEl('path', {
    d: lineD, fill: 'none', stroke: 'var(--red)', 'stroke-width': 1.6, 'stroke-linejoin': 'round',
  }));

  let peak = pts[0];
  for (const p of pts) if (p.elev_m > peak.elev_m) peak = p;
  const peakX = xOf(peak.date);
  const peakY = yOf(peak.elev_m);
  const peakTxt = svgEl('text', {
    x: Math.min(W - padR - 2, peakX + 3).toFixed(1),
    y: Math.max(padT + 8, peakY - 2).toFixed(1),
    'font-size': 8.5, fill: 'var(--red)', 'font-weight': 600,
  });
  peakTxt.textContent = `${peak.elev_m}m`;
  frag.appendChild(peakTxt);

  const clampedCur = currentDate < spanStart ? spanStart : (currentDate > spanEnd ? spanEnd : currentDate);
  const curX = xOf(clampedCur);
  frag.appendChild(svgEl('line', {
    x1: curX.toFixed(1), y1: padT, x2: curX.toFixed(1), y2: padT + plotH,
    stroke: 'var(--ink)', 'stroke-width': 1, 'stroke-dasharray': '2 2', opacity: 0.65,
  }));
  const sampled = sampleTrack(pts, clampedCur, 0);
  if (sampled && sampled.current && sampled.current.elev_m != null) {
    const curY = yOf(sampled.current.elev_m);
    frag.appendChild(svgEl('circle', {
      cx: curX.toFixed(1), cy: curY.toFixed(1), r: 3.4,
      fill: 'var(--red)', stroke: 'var(--card)', 'stroke-width': 1.3,
    }));
  }

  for (const [label, xPos, anchor] of [
    [spanStart.slice(0, 7).replace('-', '.'), padL, 'start'],
    [spanEnd.slice(0, 7).replace('-', '.'), W - padR, 'end'],
  ]) {
    const dt = svgEl('text', {
      x: xPos.toFixed(1), y: (H - 4).toFixed(1),
      'text-anchor': anchor, 'font-size': 8.5, fill: 'var(--ink-3)',
    });
    dt.textContent = label;
    frag.appendChild(dt);
  }

  const hit = svgEl('rect', { x: padL, y: 0, width: plotW, height: H, fill: 'transparent' });
  hit.addEventListener('click', (e) => {
    if (!onJumpDate) return;
    const rect = svgNode.getBoundingClientRect();
    const relX = ((e.clientX - rect.left) / Math.max(1, rect.width)) * W;
    const ratio = Math.max(0, Math.min(1, (relX - padL) / plotW));
    const targetDay = Math.round(ratio * totalDays);
    const ms = new Date(`${spanStart}T00:00:00Z`).getTime() + targetDay * 86400000;
    onJumpDate(new Date(ms).toISOString().slice(0, 10));
  });
  frag.appendChild(hit);
  svgNode.appendChild(frag);
}

export function renderStrengthProfile(svgNode, legendNode, track, unit, currentDate, onJumpDate) {
  if (!svgNode) return;
  svgNode.replaceChildren();
  if (legendNode) legendNode.replaceChildren();
  const pts = (track && Array.isArray(track.points))
    ? track.points.filter((p) => Array.isArray(p.strength_est) && p.strength_est.length === 2)
    : [];
  if (pts.length < 2) {
    const t = svgEl('text', { x: 158, y: 54, 'text-anchor': 'middle', 'font-size': 10.5, fill: 'var(--ink-3)' });
    t.textContent = `${unit?.short_name || '当前部队'} 暂无连续兵力节点`;
    svgNode.appendChild(t);
    return;
  }

  const W = 316;
  const H = 104;
  const padL = 32;
  const padR = 10;
  const padT = 12;
  const padB = 18;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;
  const spanStart = pts[0].date;
  const spanEnd = pts[pts.length - 1].date;
  const totalDays = Math.max(1, daysDiff(spanStart, spanEnd));
  const midVal = (p) => Math.round((p.strength_est[0] + p.strength_est[1]) / 2);
  const maxRaw = Math.max(...pts.map(midVal));
  const maxVal = maxRaw >= 60000 ? 90000 : (maxRaw >= 15000 ? 25000 : 6000);

  const xOf = (dateStr) => padL + (Math.max(0, Math.min(totalDays, daysDiff(spanStart, dateStr))) / totalDays) * plotW;
  const yOf = (v) => padT + (1 - Math.max(0, Math.min(maxVal, v)) / maxVal) * plotH;

  const frag = document.createDocumentFragment();
  const refs = maxVal === 90000 ? [0, 30000, 86000] : (maxVal === 25000 ? [0, 10000, 20000] : [0, 3000, 5000]);
  for (const refV of refs) {
    const y = yOf(refV);
    frag.appendChild(svgEl('line', {
      x1: padL, y1: y.toFixed(1), x2: W - padR, y2: y.toFixed(1),
      stroke: 'var(--line)', 'stroke-width': 0.8, 'stroke-dasharray': refV > 0 ? '3 3' : null,
    }));
    const t = svgEl('text', {
      x: (padL - 3).toFixed(1), y: (y + 3).toFixed(1),
      'text-anchor': 'end', 'font-size': 8.5, fill: 'var(--ink-3)',
    });
    t.textContent = refV === 0 ? '0' : (refV >= 10000 ? `${(refV / 10000).toFixed(refV % 10000 === 0 ? 0 : 1)}万` : `${(refV / 1000).toFixed(0)}k`);
    frag.appendChild(t);
  }

  const coords = pts.map((p) => [xOf(p.date), yOf(midVal(p))]);
  const lineD = coords.map(([x, y], i) => `${i === 0 ? 'M' : 'L'}${x.toFixed(1)} ${y.toFixed(1)}`).join(' ');
  const areaD = `${lineD} L${coords[coords.length - 1][0].toFixed(1)} ${(padT + plotH).toFixed(1)} L${coords[0][0].toFixed(1)} ${(padT + plotH).toFixed(1)} Z`;
  frag.appendChild(svgEl('path', { d: areaD, fill: 'rgba(46, 92, 138, 0.16)' }));
  frag.appendChild(svgEl('path', {
    d: lineD, fill: 'none', stroke: 'var(--kmt)', 'stroke-width': 1.7, 'stroke-linejoin': 'round',
  }));

  const clampedCur = currentDate < spanStart ? spanStart : (currentDate > spanEnd ? spanEnd : currentDate);
  const curX = xOf(clampedCur);
  frag.appendChild(svgEl('line', {
    x1: curX.toFixed(1), y1: padT, x2: curX.toFixed(1), y2: padT + plotH,
    stroke: 'var(--ink)', 'stroke-width': 1, 'stroke-dasharray': '2 2', opacity: 0.65,
  }));

  for (const [label, xPos, anchor] of [
    [`${spanStart.slice(0, 7).replace('-', '.')} ${(midVal(pts[0]) / 10000).toFixed(1)}万`, padL, 'start'],
    [`${spanEnd.slice(0, 7).replace('-', '.')} ${(midVal(pts[pts.length - 1]) / 10000).toFixed(1)}万`, W - padR, 'end'],
  ]) {
    const dt = svgEl('text', {
      x: xPos.toFixed(1), y: (H - 4).toFixed(1),
      'text-anchor': anchor, 'font-size': 8.2, fill: 'var(--ink-3)',
    });
    dt.textContent = label;
    frag.appendChild(dt);
  }

  const hit = svgEl('rect', { x: padL, y: 0, width: plotW, height: H, fill: 'transparent' });
  hit.addEventListener('click', (e) => {
    if (!onJumpDate) return;
    const rect = svgNode.getBoundingClientRect();
    const relX = ((e.clientX - rect.left) / Math.max(1, rect.width)) * W;
    const ratio = Math.max(0, Math.min(1, (relX - padL) / plotW));
    const targetDay = Math.round(ratio * totalDays);
    const ms = new Date(`${spanStart}T00:00:00Z`).getTime() + targetDay * 86400000;
    onJumpDate(new Date(ms).toISOString().slice(0, 10));
  });
  frag.appendChild(hit);
  svgNode.appendChild(frag);
}

export function renderCompareProfile(svgNode, legendNode, state, currentDate, onJumpDate) {
  if (!svgNode) return;
  svgNode.replaceChildren();
  if (legendNode) legendNode.replaceChildren();

  const W = 316;
  const H = 104;
  const padL = 30;
  const padR = 10;
  const padT = 12;
  const padB = 18;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;
  const totalDays = Math.max(1, daysDiff(START_DATE, END_DATE));
  const maxVal = 90000;

  const xOf = (dateStr) => padL + (Math.max(0, Math.min(totalDays, daysDiff(START_DATE, dateStr))) / totalDays) * plotW;
  const yOf = (v) => padT + (1 - Math.max(0, Math.min(maxVal, v)) / maxVal) * plotH;

  const frag = document.createDocumentFragment();
  for (const refV of [0, 30000, 80000]) {
    const y = yOf(refV);
    frag.appendChild(svgEl('line', {
      x1: padL, y1: y.toFixed(1), x2: W - padR, y2: y.toFixed(1),
      stroke: 'var(--line)', 'stroke-width': 0.8, 'stroke-dasharray': refV > 0 ? '3 3' : null,
    }));
    const t = svgEl('text', {
      x: (padL - 3).toFixed(1), y: (y + 3).toFixed(1),
      'text-anchor': 'end', 'font-size': 8.5, fill: 'var(--ink-3)',
    });
    t.textContent = refV === 0 ? '0' : `${refV / 10000}万`;
    frag.appendChild(t);
  }

  const series = [
    { id: 'red-1-hq', label: '红一方面军' },
    { id: 'red-4', label: '红四方面军' },
    { id: 'red-2', label: '红二方面军' },
    { id: 'red-25', label: '红二十五军' },
  ];

  for (const s of series) {
    const unit = state.unitsById.get(s.id);
    const tr = state.tracksByUnitId.get(s.id);
    if (!unit || !tr) continue;
    const pts = tr.points.filter((p) => Array.isArray(p.strength_est) && p.strength_est.length === 2);
    if (pts.length >= 2) {
      const coords = pts.map((p) => [xOf(p.date), yOf((p.strength_est[0] + p.strength_est[1]) / 2)]);
      const d = coords.map(([x, y], i) => `${i === 0 ? 'M' : 'L'}${x.toFixed(1)} ${y.toFixed(1)}`).join(' ');
      frag.appendChild(svgEl('path', {
        d, fill: 'none', stroke: unit.color, 'stroke-width': 1.7, 'stroke-linejoin': 'round',
      }));
    }
    if (legendNode) {
      const span = document.createElement('span');
      span.className = 'chart-leg-item';
      span.innerHTML = `<span class="chart-leg-dot" style="background:${unit.color}"></span>${s.label}`;
      legendNode.appendChild(span);
    }
  }

  const curX = xOf(currentDate);
  frag.appendChild(svgEl('line', {
    x1: curX.toFixed(1), y1: padT, x2: curX.toFixed(1), y2: padT + plotH,
    stroke: 'var(--ink)', 'stroke-width': 1, 'stroke-dasharray': '2 2', opacity: 0.7,
  }));

  for (const [label, xPos, anchor] of [
    ['1934.10', padL, 'start'],
    ['1935.10', padL + plotW * 0.5, 'middle'],
    ['1936.10', W - padR, 'end'],
  ]) {
    const dt = svgEl('text', {
      x: xPos.toFixed(1), y: (H - 4).toFixed(1),
      'text-anchor': anchor, 'font-size': 8.5, fill: 'var(--ink-3)',
    });
    dt.textContent = label;
    frag.appendChild(dt);
  }

  const hit = svgEl('rect', { x: padL, y: 0, width: plotW, height: H, fill: 'transparent' });
  hit.addEventListener('click', (e) => {
    if (!onJumpDate) return;
    const rect = svgNode.getBoundingClientRect();
    const relX = ((e.clientX - rect.left) / Math.max(1, rect.width)) * W;
    const ratio = Math.max(0, Math.min(1, (relX - padL) / plotW));
    const targetDay = Math.round(ratio * totalDays);
    const ms = new Date(`${START_DATE}T00:00:00Z`).getTime() + targetDay * 86400000;
    onJumpDate(new Date(ms).toISOString().slice(0, 10));
  });
  frag.appendChild(hit);
  svgNode.appendChild(frag);
}
