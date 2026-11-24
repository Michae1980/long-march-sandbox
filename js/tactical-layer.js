/* Long March Sandbox — Native SVG Tactical, Admin Canvas & Blockade Layer Renderer (MIT) */
(function () {
  'use strict';

  const LM = (window.LM = window.LM || {});
  const SVG_NS = 'http://www.w3.org/2000/svg';
  const HAN_RE = /[\u4e00-\u9fff]/;

  function svgEl(tag, attrs = {}) {
    const node = document.createElementNS(SVG_NS, tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (v !== undefined && v !== null) node.setAttribute(k, String(v));
    }
    return node;
  }

  function toDayMs(dateStr) {
    return new Date(`${dateStr}T00:00:00Z`).getTime();
  }

  function daysDiff(a, b) {
    return Math.round((toDayMs(b) - toDayMs(a)) / 86400000);
  }

  /**
   * Compute a unit's position on a given date via linear interpolation between
   * adjacent dated waypoints, and collect the visible trail points within the
   * selected trailing window (0 = full route up to currentDate).
   */
  function interpolateAtDate(points, targetDate) {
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
          summary: `行军途中（自 ${prev.date} ${prev.place} 向 ${p.place} 机动）`,
          source: prev.source,
          confidence: 'approx',
          interpolated: true,
        };
      }
    }
    return { ...points[points.length - 1], interpolated: false };
  }

  function sampleTrack(points, currentDate, trailDays, stageFromDate) {
    if (!points || !points.length) return null;
    if (currentDate < points[0].date) return null;
    if (stageFromDate && points[points.length - 1].date < stageFromDate) return null;

    const history = [];
    for (let i = 0; i < points.length; i += 1) {
      const p = points[i];
      if (p.date <= currentDate) history.push(p);
      else break;
    }
    const current = interpolateAtDate(points, currentDate);
    if (!current) return null;

    // When viewing a specific campaign stage (trailDays > 0), keep only this stage's track & nodes
    const scopedHistory = stageFromDate
      ? history.filter((pt) => pt.date >= stageFromDate)
      : history;

    let visibleHistory = scopedHistory;
    if (trailDays > 0 && scopedHistory.length > 0) {
      visibleHistory = scopedHistory.filter((pt) => daysDiff(pt.date, currentDate) <= trailDays);
    }

    // Compute an unlabeled stage-entry anchor if the unit was already in transit across stageFromDate
    let stageAnchor = null;
    if (stageFromDate && (!scopedHistory.length || scopedHistory[0].date > stageFromDate)) {
      stageAnchor = interpolateAtDate(points, stageFromDate);
    }

    return { current, history: scopedHistory, visibleHistory, stageAnchor };
  }

  function renderGrid(gGrid, engine, visible) {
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

  /**
   * Render modern China administrative boundaries (provinces + county/county-level cities)
   * onto a dedicated Canvas layer with viewport culling and collision-free labels.
   */
  const PROVINCE_NAME_FIX = {
    'Ningxia Ningxia Hui Autonomous Region': '宁夏回族自治区',
    'Guangzhou Province': '广东省',
  };
  const PROVINCE_FILLS = [
    'rgba(222, 188, 118, 0.27)',
    'rgba(128, 182, 134, 0.26)',
    'rgba(218, 146, 134, 0.25)',
    'rgba(124, 170, 212, 0.26)',
    'rgba(130, 186, 174, 0.26)',
    'rgba(196, 162, 198, 0.24)',
    'rgba(176, 194, 122, 0.26)',
    'rgba(208, 176, 146, 0.25)',
  ];
  const PROVINCE_COLOR_INDEX = {
    '江西省': 2, '湖南省': 1, '广西壮族自治区': 3, '广东省': 0,
    '贵州省': 4, '云南省': 2, '四川省': 0, '重庆市': 5,
    '湖北省': 3, '河南省': 6, '陕西省': 1, '甘肃省': 7,
    '宁夏回族自治区': 2, '青海省': 3, '西藏自治区': 5, '福建省': 6,
  };

  function normalizeProvName(name) {
    return PROVINCE_NAME_FIX[name] || name;
  }

  function provinceFillFor(name) {
    const norm = normalizeProvName(name);
    if (norm in PROVINCE_COLOR_INDEX) return PROVINCE_FILLS[PROVINCE_COLOR_INDEX[norm]];
    let h = 0;
    for (let i = 0; i < norm.length; i += 1) h = (h * 31 + norm.charCodeAt(i)) >>> 0;
    return PROVINCE_FILLS[h % PROVINCE_FILLS.length];
  }

  function renderAdminCanvas(canvas, engine, adminData, visible) {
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

    // 1. Subtle pastel province area fills (keeps terrain relief clearly legible)
    if (adminData.provinces && adminData.provinces.length) {
      ctx.save();
      for (const prov of adminData.provinces) {
        const b = prov.b;
        if (b[2] < minLon || b[0] > maxLon || b[3] < minLat || b[1] > maxLat) continue;
        ctx.beginPath();
        traceRings(prov.r);
        ctx.fillStyle = provinceFillFor(prov.n);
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

    // 2. Default county borders: ONLY Long-March-related counties (keeps unrelated areas uncluttered)
    const relatedCounties = adminData.relatedCounties || [];
    if (zoom >= 6.4 && relatedCounties.length) {
      const alpha = zoom >= 7.6 ? 0.42 : 0.28;
      strokeLayer(relatedCounties, `rgba(92, 68, 60, ${alpha})`, zoom >= 7.6 ? 0.9 : 0.7, []);
    }

    // 3. Provincial boundaries across all zoom levels
    if (adminData.provinces && adminData.provinces.length) {
      strokeLayer(adminData.provinces, 'rgba(42, 56, 70, 0.66)', zoom >= 7 ? 1.6 : 1.25, [6, 3]);
    }

    // 4. Hovered / focused county polygon highlight (reveals any county on demand)
    const hoverCounty = adminData.hoverCounty || null;
    if (hoverCounty) {
      ctx.save();
      ctx.beginPath();
      traceRings(hoverCounty.r);
      ctx.fillStyle = 'rgba(184, 50, 39, 0.11)';
      ctx.fill('evenodd');
      ctx.strokeStyle = 'rgba(184, 50, 39, 0.68)';
      ctx.lineWidth = 1.4;
      ctx.stroke();
      ctx.restore();
    }

    // Collision-free administrative labels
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

    const drawLabels = (items, font, fillStyle, textHeight, prioritizeHan, transformName) => {
      if (!items || !items.length) return;
      ctx.save();
      ctx.font = font;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineJoin = 'round';
      ctx.strokeStyle = 'rgba(252, 249, 242, 0.88)';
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

    // Province names at overview / regional zoom
    if (zoom < 8.2 && adminData.provinces) {
      drawLabels(
        adminData.provinces,
        '600 11.5px Georgia, "Songti SC", "Noto Serif SC", serif',
        'rgba(54, 68, 84, 0.72)',
        14,
        false,
        normalizeProvName,
      );
    }
    // Default county labels: ONLY Long-March-related counties
    if (zoom >= 6.8 && relatedCounties.length) {
      drawLabels(
        relatedCounties,
        '500 10.5px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif',
        'rgba(82, 56, 48, 0.82)',
        12,
        true,
      );
    }
    // Always draw the hovered county's label clearly on top
    if (hoverCounty && hoverCounty.c) {
      const [hx, hy] = engine.lonLatToScreen(hoverCounty.c[0], hoverCounty.c[1]);
      if (hx > 10 && hx < engine.width - 10 && hy > 10 && hy < engine.height - 10) {
        ctx.save();
        ctx.font = '600 11px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.lineJoin = 'round';
        ctx.strokeStyle = 'rgba(252, 249, 242, 0.96)';
        ctx.lineWidth = 3.5;
        ctx.fillStyle = '#9e281f';
        ctx.strokeText(hoverCounty.n, hx, hy);
        ctx.fillText(hoverCounty.n, hx, hy);
        ctx.restore();
      }
    }

    ctx.restore();
  }

  /**
   * Real 1:10m rivers & lakes are baked into the unified terrain tiles;
   * SVG only renders clickable river name labels for historical reference.
   */
  function renderHydroLabels(gHydro, engine, rivers, visible, onSelect) {
    gHydro.replaceChildren();
    if (!visible || !rivers || !rivers.length) return;
    const frag = document.createDocumentFragment();
    const zoom = engine.view.zoom;
    for (const r of rivers) {
      if (r.min_zoom && zoom < r.min_zoom - 0.6) continue;
      const [lx, ly] = engine.lonLatToScreen(r.label_at[0], r.label_at[1]);
      if (lx > -40 && lx < engine.width + 40 && ly > -20 && ly < engine.height + 20) {
        const lbl = svgEl('text', { x: (lx + 4).toFixed(1), y: (ly - 4).toFixed(1), class: 'hydro-label' });
        lbl.textContent = r.name;
        if (onSelect) lbl.addEventListener('click', () => onSelect({ type: 'river', data: r }));
        frag.appendChild(lbl);
      }
    }
    gHydro.appendChild(frag);
  }

  function renderBarriers(gBarriers, engine, barriers, currentDate, visible, onSelect) {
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
        stroke: breached ? '#b83227' : '#c26d1f',
        'stroke-width': breached ? 2.4 : 3.4,
        'stroke-dasharray': breached ? '6 6' : '10 4',
        opacity: breached ? 0.72 : 0.92,
      });
      line.addEventListener('click', () => onSelect({ type: 'barrier', data: { ...b, breached } }));
      frag.appendChild(line);

      const mid = pts[Math.floor(pts.length / 2)];
      const lbl = svgEl('text', {
        x: (mid[0] + 6).toFixed(1),
        y: (mid[1] - 6).toFixed(1),
        class: 'map-label',
      });
      lbl.textContent = breached ? `${b.name}（已突破）` : b.name;
      frag.appendChild(lbl);

      if (breached && b.breach_point) {
        const [bx, by] = engine.lonLatToScreen(b.breach_point[0], b.breach_point[1]);
        const ring = svgEl('circle', {
          cx: bx.toFixed(1),
          cy: by.toFixed(1),
          r: 7,
          fill: 'rgba(184, 50, 39, 0.18)',
          stroke: '#b83227',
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

  /**
   * Strength-referenced, aesthetically balanced 5-tier arrow sizing & corps-category styling.
   * Differentiates Front Army / Central HQ (double-ribbon wide arrow), Main Assault Corps
   * (solid bold arrow), Rear/Flank/Vanguard Corps (slender arrow), and KMT pursuit forces
   * (dashed steel-blue arrow scaled by兵团 vs 地方军).
   */
  const UNIT_BASE_STRENGTH = {
    'red-4': 80000,
    'red-1-hq': 35000,
    'red-2': 18000,
    'red-1-corps1': 15000,
    'red-1-corps3': 12000,
    'red-1-corps5': 6500,
    'red-1-corps9': 5500,
    'red-25': 3000,
    'kmt-dongbei': 110000,
    'kmt-xueyue': 85000,
    'kmt-chuan': 85000,
    'kmt-xiang': 75000,
    'kmt-yue': 70000,
    'kmt-fansongfu': 70000,
    'kmt-dengxihou': 68000,
    'kmt-majiajun': 52000,
    'kmt-gui': 45000,
    'kmt-zhouhunyuan': 40000,
    'kmt-chuan-pan': 40000,
    'kmt-huzongnan': 38000,
    'kmt-wuqiwei': 36000,
    'kmt-dian': 35000,
    'kmt-liuwenhui': 30000,
    'kmt-qian': 26000,
    'kmt-ludachang': 11000,
  };

  const FRONT_ARMY_IDS = new Set(['red-1-hq', 'red-4', 'red-2']);

  const UNIT_CURVE_BIAS = {
    'red-1-hq': 0.06,
    'red-1-corps1': -0.14,
    'red-1-corps3': 0.16,
    'red-1-corps5': -0.22,
    'red-1-corps9': 0.22,
    'red-4': 0.12,
    'red-2': -0.12,
    'red-25': 0.10,
    'kmt-xueyue': -0.12,
    'kmt-wuqiwei': 0.14,
    'kmt-zhouhunyuan': -0.19,
    'kmt-yue': 0.16,
    'kmt-xiang': 0.12,
    'kmt-gui': -0.15,
    'kmt-qian': 0.15,
    'kmt-chuan': -0.13,
    'kmt-chuan-pan': 0.17,
    'kmt-dian': 0.14,
    'kmt-liuwenhui': -0.16,
    'kmt-dengxihou': 0.15,
    'kmt-huzongnan': -0.12,
    'kmt-ludachang': 0.16,
    'kmt-dongbei': -0.15,
    'kmt-majiajun': 0.18,
    'kmt-fansongfu': -0.14,
  };

  function unitArrowStyle(unit, current, isBoosted, zoom = 6.5) {
    let strength = UNIT_BASE_STRENGTH[unit.id] || (unit.faction === 'red' ? 12000 : 10000);
    if (current && Array.isArray(current.strength_est) && current.strength_est.length === 2) {
      const mid = (current.strength_est[0] + current.strength_est[1]) / 2;
      if (mid > 0) strength = mid;
    }

    let tier;
    if (strength >= 50000) {
      tier = { rank: 5, strokeW: 8.6, headLen: 36.0, headHalfW: 17.5, dotR: 7.4 };
    } else if (strength >= 16000) {
      tier = { rank: 4, strokeW: 6.8, headLen: 30.0, headHalfW: 14.6, dotR: 6.6 };
    } else if (strength >= 8500) {
      tier = { rank: 3, strokeW: 4.8, headLen: 24.5, headHalfW: 11.8, dotR: 5.6 };
    } else if (strength >= 4000) {
      tier = { rank: 2, strokeW: 3.1, headLen: 18.5, headHalfW: 9.0, dotR: 4.7 };
    } else {
      tier = { rank: 1, strokeW: 2.1, headLen: 15.0, headHalfW: 7.4, dotR: 4.1 };
    }

    const zoomScale = Math.max(0.88, Math.min(1.42, 0.88 + (zoom - 5.0) * 0.13));
    const isKmt = unit.faction === 'kmt';
    const isFrontArmy = FRONT_ARMY_IDS.has(unit.id);
    const kmtScale = isKmt ? 0.82 : 1.0;
    const boost = isBoosted ? 1.2 : 1.0;

    return {
      rank: tier.rank,
      isFrontArmy,
      dashArray: isKmt ? (tier.rank >= 4 ? '12 6' : '8 5') : null,
      strokeW: +(tier.strokeW * kmtScale * (0.85 + 0.15 * zoomScale) * boost).toFixed(2),
      headLen: +(tier.headLen * (isKmt ? 0.88 : 1.0) * zoomScale * (isBoosted ? 1.14 : 1.0)).toFixed(2),
      headHalfW: +(tier.headHalfW * (isKmt ? 0.88 : 1.0) * zoomScale * (isBoosted ? 1.14 : 1.0)).toFixed(2),
      dotR: +(tier.dotR * (0.9 + 0.1 * zoomScale) * (isBoosted ? 1.16 : 1.0)).toFixed(2),
      curveBias: UNIT_CURVE_BIAS[unit.id] ?? (unit.faction === 'red' ? 0.1 : -0.1),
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

  /**
   * Build a smooth Catmull-Rom / Quadratic curved SVG path with subtle perpendicular bow
   * plus intermediate directional markers along long segments so arrowheads stay clearly
   * visible even when zoomed in closely along the middle of a march route.
   */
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
      const mag = Math.min(len * 0.26, Math.max(10, len * Math.abs(curveBias)));
      const ctrl = [(p0[0] + p3[0]) / 2 + nx * mag * sign, (p0[1] + p3[1]) / 2 + ny * mag * sign];
      const c1 = [p0[0] + (2 / 3) * (ctrl[0] - p0[0]), p0[1] + (2 / 3) * (ctrl[1] - p0[1])];
      const c2 = [p3[0] + (2 / 3) * (ctrl[0] - p3[0]), p3[1] + (2 / 3) * (ctrl[1] - p3[1])];
      segments.push({ p0, c1, c2, p3, len });
    } else {
      const tau = 0.22;
      for (let i = 0; i < n - 1; i += 1) {
        const pPrev = pts[Math.max(0, i - 1)];
        const p0 = pts[i];
        const p3 = pts[i + 1];
        const pNext = pts[Math.min(n - 1, i + 2)];
        const dx = p3[0] - p0[0];
        const dy = p3[1] - p0[1];
        const len = Math.max(1, Math.hypot(dx, dy));
        const nx = -dy / len;
        const ny = dx / len;
        const bow = Math.max(-28, Math.min(28, len * curveBias * 0.42));
        const c1 = [
          p0[0] + (p3[0] - pPrev[0]) * tau + nx * bow,
          p0[1] + (p3[1] - pPrev[1]) * tau + ny * bow,
        ];
        const c2 = [
          p3[0] - (pNext[0] - p0[0]) * tau + nx * bow,
          p3[1] - (pNext[1] - p0[1]) * tau + ny * bow,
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

    // Compute intermediate directional arrowheads along long segments so zoomed-in views always show direction & scale
    const midHeads = [];
    if (midSpacingPx > 0) {
      const tipGuard = Math.max(54, notchBackPx * 2.8);
      for (let i = 0; i < segments.length; i += 1) {
        const s = segments[i];
        const segLen = (distPt(s.p0, s.c1) + distPt(s.c1, s.c2) + distPt(s.c2, s.p3) + s.len) * 0.5;
        if (segLen < 125) continue;
        const count = Math.min(5, Math.max(1, Math.floor(segLen / midSpacingPx)));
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

  /**
   * Build a sculpted military-map notched spearhead polygon with warm parchment edge casing.
   */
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
      stroke: isBoosted ? '#fff8df' : '#fcf9f2',
      'stroke-width': (Math.max(1.5, Math.min(2.6, headLen * 0.072)) + (isBoosted ? 0.7 : 0)).toFixed(2),
      'stroke-linejoin': 'round',
      opacity,
      class: isBoosted ? 'tactical-arrowhead is-boosted' : 'tactical-arrowhead',
    });
  }

  function renderManeuvers(gManeuvers, engine, campaigns, currentDate, visible) {
    if (!gManeuvers) return;
    gManeuvers.replaceChildren();
    if (!visible || !campaigns || !campaigns.length) return;
    const frag = document.createDocumentFragment();
    const zoomScale = Math.max(0.88, Math.min(1.38, 0.88 + (engine.view.zoom - 5.0) * 0.12));

    for (const c of campaigns) {
      if (!Array.isArray(c.maneuvers)) continue;
      for (const m of c.maneuvers) {
        if (currentDate < m.from_date || currentDate > m.to_date) continue;
        const pts = (m.path || []).map(([lon, lat]) => engine.lonLatToScreen(lon, lat));
        if (pts.length < 2) continue;

        const isRed = m.faction === 'red';
        const isAdvance = m.kind === 'advance';
        const isDashed = m.kind === 'feint' || m.kind === 'encircle' || !isRed;
        const strokeW = (isAdvance ? 6.0 : 4.4) * (0.9 + 0.1 * zoomScale);
        const headLen = (isAdvance ? 27.0 : 21.0) * zoomScale;
        const headHalfW = (isAdvance ? 13.0 : 10.2) * zoomScale;
        const color = isRed ? '#b83227' : '#2e5c8a';
        const opacity = isRed ? 0.84 : 0.84;

        const geom = buildCurvedArrowGeom(pts, isRed ? 0.14 : -0.14, 0, headLen * 0.62, 240);
        if (!geom) continue;

        frag.appendChild(svgEl('path', {
          d: geom.d,
          class: 'maneuver-line',
          stroke: 'rgba(252, 249, 242, 0.64)',
          'stroke-width': (strokeW + 2.8).toFixed(2),
          'stroke-dasharray': isDashed ? '10 6' : null,
          opacity: 0.78,
        }));
        frag.appendChild(svgEl('path', {
          d: geom.d,
          class: 'maneuver-line',
          stroke: color,
          'stroke-width': strokeW.toFixed(2),
          'stroke-dasharray': isDashed ? '10 6' : null,
          opacity,
        }));
        if (geom.totalLen >= 18) {
          frag.appendChild(buildSculptedArrowhead(geom.tip, geom.dir, headLen, headHalfW, color, opacity));
        }

        const anchor = pts[Math.floor(pts.length / 2)];
        const lbl = svgEl('text', {
          x: (anchor[0] + 6).toFixed(1),
          y: (anchor[1] - 6).toFixed(1),
          class: 'maneuver-label',
          fill: isRed ? '#9e281f' : '#234a70',
        });
        lbl.textContent = m.label;
        frag.appendChild(lbl);
      }
    }
    gManeuvers.appendChild(frag);
  }

  function renderTracksAndUnits(layers, engine, unitsById, tracks, currentDate, opts, onSelect) {
    const { gTracks, gUnits, gLabels } = layers;
    gTracks.replaceChildren();
    gUnits.replaceChildren();
    gLabels.replaceChildren();

    const trackFrag = document.createDocumentFragment();
    const unitFrag = document.createDocumentFragment();
    const labelFrag = document.createDocumentFragment();
    const livePositions = [];

    const hlId = opts.highlightUnitId || null;
    const zoom = engine.view.zoom;

    // Prepare active items first so wider Front Army ribbons draw underneath slimmer corps arrows
    const renderItems = [];
    for (const tr of tracks) {
      const unit = unitsById.get(tr.unit_id);
      if (!unit) continue;
      if (unit.faction === 'red') {
        if (!opts.showRed) continue;
        if (opts.visibleUnits && opts.visibleUnits[unit.id] === false) continue;
      }
      if (unit.faction === 'kmt' && !opts.showKmt) continue;

      const sampled = sampleTrack(tr.points, currentDate, opts.trailDays, opts.stageFromDate || null);
      if (!sampled) continue;

      livePositions.push({ unit, current: sampled.current });
      const isDimmed = !!(hlId && hlId !== unit.id);
      const isBoosted = !!(hlId && hlId === unit.id);
      const style = unitArrowStyle(unit, sampled.current, isBoosted, zoom);
      renderItems.push({ unit, sampled, isDimmed, isBoosted, style });
    }

    // Draw order: KMT first, then wider Front Army ribbons, then slimmer corps on top, boosted always topmost
    renderItems.sort((a, b) => {
      if (a.isBoosted !== b.isBoosted) return a.isBoosted ? 1 : -1;
      if (a.unit.faction !== b.unit.faction) return a.unit.faction === 'kmt' ? -1 : 1;
      return b.style.rank - a.style.rank;
    });

    for (const { unit, sampled, isDimmed, isBoosted, style } of renderItems) {
      // Keep unselected units clearly legible (0.64) while distinguishing the selected unit via motion & glow
      const unitOpacity = isDimmed ? 0.64 : 1;

      if (opts.trailDays > 0 && sampled.history.length > 1) {
        const ghostPts = [];
        if (sampled.stageAnchor) ghostPts.push(engine.lonLatToScreen(sampled.stageAnchor.lon, sampled.stageAnchor.lat));
        for (const p of sampled.history) ghostPts.push(engine.lonLatToScreen(p.lon, p.lat));
        const ghostGeom = buildCurvedArrowGeom(ghostPts, style.curveBias, 0, 0, 0);
        if (ghostGeom) {
          trackFrag.appendChild(svgEl('path', {
            d: ghostGeom.d,
            class: 'track-path',
            stroke: unit.color,
            'stroke-width': Math.max(1.5, style.strokeW * 0.48).toFixed(2),
            opacity: isDimmed ? 0.16 : (isBoosted ? 0.44 : 0.24),
            'stroke-dasharray': style.dashArray,
          }));
        }
      }

      const activePts = [];
      if (sampled.stageAnchor && (!sampled.visibleHistory.length || sampled.visibleHistory[0].date > opts.stageFromDate)) {
        activePts.push(engine.lonLatToScreen(sampled.stageAnchor.lon, sampled.stageAnchor.lat));
      }
      for (const p of sampled.visibleHistory) activePts.push(engine.lonLatToScreen(p.lon, p.lat));
      const curScreen = engine.lonLatToScreen(sampled.current.lon, sampled.current.lat);
      activePts.push(curScreen);

      if (activePts.length >= 2) {
        const pullBack = style.dotR + 2.0;
        const notchBack = style.headLen * 0.62;
        const geom = buildCurvedArrowGeom(activePts, style.curveBias, pullBack, notchBack, 185);
        if (geom) {
          // Selected unit outer glow aura
          if (isBoosted) {
            trackFrag.appendChild(svgEl('path', {
              d: geom.d,
              class: 'track-path track-boost-aura',
              stroke: unit.color,
              'stroke-width': (style.strokeW + 7.5).toFixed(2),
              opacity: 0.24,
            }));
          }
          // Warm parchment outer halo keeps all corps legible over terrain
          trackFrag.appendChild(svgEl('path', {
            d: geom.d,
            class: 'track-path',
            stroke: 'rgba(252, 249, 242, 0.74)',
            'stroke-width': (style.strokeW + (isBoosted ? 3.4 : 2.6)).toFixed(2),
            opacity: isDimmed ? 0.48 : (isBoosted ? 0.96 : 0.78),
            'stroke-dasharray': style.dashArray,
          }));
          // Primary colored curved shaft
          trackFrag.appendChild(svgEl('path', {
            d: geom.d,
            class: 'track-path',
            stroke: unit.color,
            'stroke-width': style.strokeW,
            opacity: unitOpacity,
            'stroke-dasharray': style.dashArray,
          }));
          // Front Army / Central HQ double-ribbon inner highlight ridge
          if (style.isFrontArmy && !isBoosted) {
            trackFrag.appendChild(svgEl('path', {
              d: geom.d,
              class: 'track-path',
              stroke: 'rgba(255, 244, 218, 0.56)',
              'stroke-width': Math.max(1.3, style.strokeW * 0.26).toFixed(2),
              opacity: isDimmed ? 0.45 : 0.85,
            }));
          }
          // Animated marching flow stream along the selected unit's curved arrow
          if (isBoosted) {
            trackFrag.appendChild(svgEl('path', {
              d: geom.d,
              class: 'track-path track-flow-stream',
              stroke: 'rgba(255, 250, 232, 0.94)',
              'stroke-width': Math.max(2.0, style.strokeW * 0.42).toFixed(2),
              'stroke-dasharray': '14 18',
            }));
          }
          // Intermediate directional arrowheads along long segments
          if (geom.midHeads && geom.midHeads.length) {
            const midLen = style.headLen * 0.84;
            const midHalfW = style.headHalfW * 0.84;
            for (const mh of geom.midHeads) {
              const [mx, my] = mh.tip;
              if (mx < -60 || mx > engine.width + 60 || my < -60 || my > engine.height + 60) continue;
              trackFrag.appendChild(
                buildSculptedArrowhead(mh.tip, mh.dir, midLen, midHalfW, unit.color, unitOpacity, isBoosted),
              );
            }
          }
          // Leading sculpted arrowhead at the unit's current spearhead
          if (geom.totalLen >= 18) {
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

        if (isBoosted || zoom >= 6.3 || pt.activity === 'battle' || pt.activity === 'meeting' || pt.activity === 'crossing' || pt.activity === 'join' || pt.activity === 'mountain') {
          const t = svgEl('text', {
            x: (px + 8).toFixed(1),
            y: (py - 6).toFixed(1),
            class: 'map-label',
            opacity: isDimmed ? 0.68 : 1,
          });
          t.textContent = pt.place.split('（')[0];
          labelFrag.appendChild(t);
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

      const nameTag = svgEl('text', {
        x: (curScreen[0] + style.dotR + 5).toFixed(1),
        y: (curScreen[1] + 4).toFixed(1),
        class: 'map-label',
        'font-weight': isBoosted ? '700' : '600',
        opacity: isDimmed ? 0.72 : 1,
      });
      nameTag.textContent = unit.short_name || unit.name;
      labelFrag.appendChild(nameTag);
    }

    gTracks.appendChild(trackFrag);
    gUnits.appendChild(unitFrag);
    gLabels.appendChild(labelFrag);
    return livePositions;
  }

  function updateScaleBar(scaleLabel, scaleLine, engine) {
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

  /**
   * Render interactive SVG elevation profile for Central Red Army HQ track.
   * Clicking anywhere on the chart jumps the timeline to the corresponding date.
   */
  function renderElevationProfile(svgNode, track, startDate, endDate, currentDate, onJumpDate) {
    if (!svgNode) return;
    svgNode.replaceChildren();
    const pts = (track && Array.isArray(track.points)) ? track.points.filter((p) => p.elev_m != null) : [];
    if (pts.length < 2) return;

    const W = 296;
    const H = 92;
    const padL = 28;
    const padR = 8;
    const padT = 10;
    const padB = 18;
    const plotW = W - padL - padR;
    const plotH = H - padT - padB;
    const totalDays = Math.max(1, daysDiff(startDate, endDate));
    const maxElev = Math.max(4500, ...pts.map((p) => p.elev_m));

    const xOf = (dateStr) => padL + (Math.max(0, Math.min(totalDays, daysDiff(startDate, dateStr))) / totalDays) * plotW;
    const yOf = (m) => padT + (1 - Math.max(0, Math.min(maxElev, m)) / maxElev) * plotH;

    const frag = document.createDocumentFragment();

    // Horizontal elevation reference lines (0m, 2000m, 4000m)
    for (const refM of [0, 2000, 4000]) {
      const y = yOf(refM);
      frag.appendChild(svgEl('line', {
        x1: padL, y1: y.toFixed(1), x2: W - padR, y2: y.toFixed(1),
        stroke: refM === 4000 ? 'rgba(184, 50, 39, 0.22)' : 'rgba(34, 44, 53, 0.1)',
        'stroke-width': 0.8,
        'stroke-dasharray': refM > 0 ? '3 3' : null,
      }));
      const t = svgEl('text', {
        x: (padL - 3).toFixed(1), y: (y + 3).toFixed(1),
        'text-anchor': 'end', 'font-size': 8.5, fill: '#6c7a86',
      });
      t.textContent = refM === 0 ? '0' : `${refM / 1000}k`;
      frag.appendChild(t);
    }

    // Elevation area & line path
    const coords = pts.map((p) => [xOf(p.date), yOf(p.elev_m)]);
    const lineD = coords.map(([x, y], i) => `${i === 0 ? 'M' : 'L'}${x.toFixed(1)} ${y.toFixed(1)}`).join(' ');
    const areaD = `${lineD} L${coords[coords.length - 1][0].toFixed(1)} ${(padT + plotH).toFixed(1)} L${coords[0][0].toFixed(1)} ${(padT + plotH).toFixed(1)} Z`;
    frag.appendChild(svgEl('path', { d: areaD, fill: 'rgba(184, 50, 39, 0.14)' }));
    frag.appendChild(svgEl('path', {
      d: lineD, fill: 'none', stroke: '#b83227', 'stroke-width': 1.5, 'stroke-linejoin': 'round',
    }));

    // Peak label (highest point, e.g. Jiajinshan)
    let peak = pts[0];
    for (const p of pts) if (p.elev_m > peak.elev_m) peak = p;
    const peakX = xOf(peak.date);
    const peakY = yOf(peak.elev_m);
    const peakTxt = svgEl('text', {
      x: Math.min(W - padR - 2, peakX + 3).toFixed(1),
      y: Math.max(padT + 8, peakY - 2).toFixed(1),
      'font-size': 8.5, fill: '#8e2420', 'font-weight': 600,
    });
    peakTxt.textContent = `${peak.elev_m}m`;
    frag.appendChild(peakTxt);

    // Current date cursor + interpolated elevation marker
    const sampled = sampleTrack(pts, currentDate, 0);
    const curX = xOf(currentDate);
    frag.appendChild(svgEl('line', {
      x1: curX.toFixed(1), y1: padT, x2: curX.toFixed(1), y2: padT + plotH,
      stroke: '#222c35', 'stroke-width': 1, 'stroke-dasharray': '2 2', opacity: 0.65,
    }));
    if (sampled && sampled.current && sampled.current.elev_m != null) {
      const curY = yOf(sampled.current.elev_m);
      frag.appendChild(svgEl('circle', {
        cx: curX.toFixed(1), cy: curY.toFixed(1), r: 3.3,
        fill: '#b83227', stroke: '#fff', 'stroke-width': 1.2,
      }));
    }

    // Axis date captions
    for (const [label, xPos, anchor] of [
      [startDate.slice(0, 7).replace('-', '.'), padL, 'start'],
      ['1935.10', padL + plotW * 0.5, 'middle'],
      [endDate.slice(0, 7).replace('-', '.'), W - padR, 'end'],
    ]) {
      const dt = svgEl('text', {
        x: xPos.toFixed(1), y: (H - 4).toFixed(1),
        'text-anchor': anchor, 'font-size': 8.5, fill: '#6c7a86',
      });
      dt.textContent = label;
      frag.appendChild(dt);
    }

    // Transparent hit-rect for click-to-scrub date
    const hit = svgEl('rect', { x: padL, y: 0, width: plotW, height: H, fill: 'transparent' });
    hit.addEventListener('click', (e) => {
      if (!onJumpDate) return;
      const rect = svgNode.getBoundingClientRect();
      const relX = ((e.clientX - rect.left) / Math.max(1, rect.width)) * W;
      const ratio = Math.max(0, Math.min(1, (relX - padL) / plotW));
      const targetDay = Math.round(ratio * totalDays);
      const ms = toDayMs(startDate) + targetDay * 86400000;
      onJumpDate(new Date(ms).toISOString().slice(0, 10));
    });
    frag.appendChild(hit);

    svgNode.appendChild(frag);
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
        fill: unit.color, stroke: '#fcf9f2', 'stroke-width': 1.5,
      }));
      return g;
    }

    if (activity === 'crossing') {
      g.appendChild(svgEl('circle', {
        cx: x, cy: y, r: (5.4 * scale).toFixed(1),
        fill: '#fcf9f2', stroke: unit.color, 'stroke-width': 1.8,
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
        stroke: '#fcf9f2', 'stroke-width': 1.5,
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

  function renderTourOverlay(gTour, engine, tourTrack, activeIndex, onSelectStop) {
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

  /**
   * Render interactive SVG troop-strength evolution curve for Central Red Army HQ track.
   */
  function renderStrengthProfile(svgNode, track, startDate, endDate, currentDate, onJumpDate) {
    if (!svgNode) return;
    svgNode.replaceChildren();
    const pts = (track && Array.isArray(track.points))
      ? track.points.filter((p) => Array.isArray(p.strength_est) && p.strength_est.length === 2)
      : [];
    if (pts.length < 2) return;

    const W = 296;
    const H = 92;
    const padL = 28;
    const padR = 8;
    const padT = 10;
    const padB = 18;
    const plotW = W - padL - padR;
    const plotH = H - padT - padB;
    const spanEnd = pts[pts.length - 1].date;
    const totalDays = Math.max(1, daysDiff(startDate, spanEnd));
    const maxVal = 90000;

    const midVal = (p) => Math.round((p.strength_est[0] + p.strength_est[1]) / 2);
    const xOf = (dateStr) => padL + (Math.max(0, Math.min(totalDays, daysDiff(startDate, dateStr))) / totalDays) * plotW;
    const yOf = (v) => padT + (1 - Math.max(0, Math.min(maxVal, v)) / maxVal) * plotH;

    const frag = document.createDocumentFragment();
    for (const refV of [0, 30000, 86000]) {
      const y = yOf(refV);
      frag.appendChild(svgEl('line', {
        x1: padL, y1: y.toFixed(1), x2: W - padR, y2: y.toFixed(1),
        stroke: refV === 30000 ? 'rgba(184, 50, 39, 0.25)' : 'rgba(34, 44, 53, 0.1)',
        'stroke-width': 0.8,
        'stroke-dasharray': refV > 0 ? '3 3' : null,
      }));
      const t = svgEl('text', {
        x: (padL - 3).toFixed(1), y: (y + 3).toFixed(1),
        'text-anchor': 'end', 'font-size': 8.5, fill: '#6c7a86',
      });
      t.textContent = refV === 0 ? '0' : `${(refV / 10000).toFixed(refV === 86000 ? 1 : 0)}万`;
      frag.appendChild(t);
    }

    const coords = pts.map((p) => [xOf(p.date), yOf(midVal(p))]);
    const lineD = coords.map(([x, y], i) => `${i === 0 ? 'M' : 'L'}${x.toFixed(1)} ${y.toFixed(1)}`).join(' ');
    const areaD = `${lineD} L${coords[coords.length - 1][0].toFixed(1)} ${(padT + plotH).toFixed(1)} L${coords[0][0].toFixed(1)} ${(padT + plotH).toFixed(1)} Z`;
    frag.appendChild(svgEl('path', { d: areaD, fill: 'rgba(46, 92, 138, 0.14)' }));
    frag.appendChild(svgEl('path', {
      d: lineD, fill: 'none', stroke: '#2e5c8a', 'stroke-width': 1.6, 'stroke-linejoin': 'round',
    }));

    const clampedCur = currentDate > spanEnd ? spanEnd : currentDate;
    const curX = xOf(clampedCur);
    frag.appendChild(svgEl('line', {
      x1: curX.toFixed(1), y1: padT, x2: curX.toFixed(1), y2: padT + plotH,
      stroke: '#222c35', 'stroke-width': 1, 'stroke-dasharray': '2 2', opacity: 0.65,
    }));

    for (const [label, xPos, anchor] of [
      ['1934.10 8.6万', padL, 'start'],
      ['1934.12 湘江后~3万', padL + plotW * 0.36, 'middle'],
      ['1935.10 ~0.8万', W - padR, 'end'],
    ]) {
      const dt = svgEl('text', {
        x: xPos.toFixed(1), y: (H - 4).toFixed(1),
        'text-anchor': anchor, 'font-size': 8.2, fill: '#6c7a86',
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
      const ms = toDayMs(startDate) + targetDay * 86400000;
      onJumpDate(new Date(ms).toISOString().slice(0, 10));
    });
    frag.appendChild(hit);
    svgNode.appendChild(frag);
  }

  function renderDeepOverlays(gOverlays, engine, overlays, currentDate, visible, onSelect) {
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
        const mlbl = svgEl('text', {
          x: (mid[0] + 6).toFixed(1),
          y: (mid[1] - 6).toFixed(1),
          class: 'maneuver-label',
          fill: isRed ? '#6c2f5c' : '#234a70',
        });
        mlbl.textContent = m.label;
        frag.appendChild(mlbl);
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

        if (isActive || engine.view.zoom >= 6.8) {
          const lbl = svgEl('text', {
            x: (px + 8).toFixed(1),
            y: (py - 6).toFixed(1),
            class: 'map-label',
            fill: '#5b2c51',
          });
          lbl.textContent = pt.place.split('（')[0];
          frag.appendChild(lbl);
        }
      }
    }
    gOverlays.appendChild(frag);
  }

  function renderFigureOverlay(gFigure, engine, figure, activeIndex, onSelectMilestone) {
    if (!gFigure) return;
    gFigure.replaceChildren();
    if (!figure || !Array.isArray(figure.milestones) || !figure.milestones.length) return;

    const frag = document.createDocumentFragment();
    const pts = figure.milestones;
    const screenPts = pts.map((m) => engine.lonLatToScreen(m.lon, m.lat));
    if (screenPts.length >= 2) {
      const d = screenPts.map(([x, y], i) => `${i === 0 ? 'M' : 'L'}${x.toFixed(1)} ${y.toFixed(1)}`).join(' ');
      frag.appendChild(svgEl('path', {
        d,
        class: 'figure-path',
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
        class: 'figure-leg-arc',
        'marker-end': 'url(#arrowGold)',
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
        fill: isCur ? '#9a6412' : '#b8832c',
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

  LM.Tactical = {
    daysDiff,
    renderGrid,
    renderAdminCanvas,
    renderHydroLabels,
    renderBarriers,
    renderManeuvers,
    renderDeepOverlays,
    renderTracksAndUnits,
    renderTourOverlay,
    renderFigureOverlay,
    renderElevationProfile,
    renderStrengthProfile,
    updateScaleBar,
  };
})();
