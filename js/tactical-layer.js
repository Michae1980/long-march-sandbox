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
  function sampleTrack(points, currentDate, trailDays) {
    if (!points || !points.length) return null;
    if (currentDate < points[0].date) return null;

    const history = [];
    let current = null;
    let exactPoint = null;

    for (let i = 0; i < points.length; i += 1) {
      const p = points[i];
      if (p.date <= currentDate) {
        history.push(p);
        if (p.date === currentDate) {
          exactPoint = p;
          current = { ...p, interpolated: false };
        }
      } else {
        if (!exactPoint && i > 0) {
          const prev = points[i - 1];
          const span = Math.max(1, daysDiff(prev.date, p.date));
          const ratio = Math.max(0, Math.min(1, daysDiff(prev.date, currentDate) / span));
          current = {
            date: currentDate,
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
        break;
      }
    }

    if (!current && history.length) {
      const last = history[history.length - 1];
      current = { ...last, interpolated: false };
    }

    let visibleHistory = history;
    if (trailDays > 0 && history.length > 1) {
      visibleHistory = history.filter((pt) => daysDiff(pt.date, currentDate) <= trailDays);
      if (visibleHistory.length === 0) visibleHistory = [history[history.length - 1]];
    }

    return { current, history, visibleHistory };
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

    // County / county-level city boundaries at zoom >= 6.4
    if (zoom >= 6.4 && adminData.counties && adminData.counties.length) {
      const alpha = zoom >= 7.6 ? 0.42 : 0.26;
      strokeLayer(adminData.counties, `rgba(62, 78, 96, ${alpha})`, zoom >= 7.6 ? 0.85 : 0.65, []);
    }

    // Provincial boundaries across all zoom levels
    if (adminData.provinces && adminData.provinces.length) {
      strokeLayer(adminData.provinces, 'rgba(54, 68, 84, 0.56)', zoom >= 7 ? 1.45 : 1.15, [6, 3]);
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

    const drawLabels = (items, font, fillStyle, textHeight, prioritizeHan) => {
      if (!items || !items.length) return;
      ctx.save();
      ctx.font = font;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineJoin = 'round';
      ctx.strokeStyle = 'rgba(252, 249, 242, 0.86)';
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
        const label = item.n;
        const w = ctx.measureText(label).width;
        if (!canPlace(x, y, w, textHeight)) continue;
        ctx.strokeText(label, x, y);
        ctx.fillText(label, x, y);
      }
      ctx.restore();
    };

    // Show province names at overview/regional zoom; show county/county-level city names at zoom >= 7.2
    if (zoom < 7.8 && adminData.provinces) {
      drawLabels(
        adminData.provinces,
        '600 11.5px Georgia, "Songti SC", "Noto Serif SC", serif',
        'rgba(54, 68, 84, 0.72)',
        14,
        false,
      );
    }
    if (zoom >= 7.2 && adminData.counties) {
      drawLabels(
        adminData.counties,
        '500 10px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif',
        'rgba(66, 82, 98, 0.78)',
        12,
        true,
      );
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
    for (const r of rivers) {
      if (r.min_zoom && engine.view.zoom < r.min_zoom - 0.8) continue;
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

  function renderManeuvers(gManeuvers, engine, campaigns, currentDate, visible) {
    if (!gManeuvers) return;
    gManeuvers.replaceChildren();
    if (!visible || !campaigns || !campaigns.length) return;
    const frag = document.createDocumentFragment();
    for (const c of campaigns) {
      if (!Array.isArray(c.maneuvers)) continue;
      for (const m of c.maneuvers) {
        if (currentDate < m.from_date || currentDate > m.to_date) continue;
        const pts = (m.path || []).map(([lon, lat]) => engine.lonLatToScreen(lon, lat));
        if (pts.length < 2) continue;
        let d = `M${pts[0][0].toFixed(1)} ${pts[0][1].toFixed(1)}`;
        if (pts.length === 3) {
          d += ` Q${pts[1][0].toFixed(1)} ${pts[1][1].toFixed(1)} ${pts[2][0].toFixed(1)} ${pts[2][1].toFixed(1)}`;
        } else {
          for (let i = 1; i < pts.length; i += 1) d += ` L${pts[i][0].toFixed(1)} ${pts[i][1].toFixed(1)}`;
        }
        const isRed = m.faction === 'red';
        const isDashed = m.kind === 'feint' || m.kind === 'encircle' || !isRed;
        frag.appendChild(svgEl('path', {
          d,
          class: 'maneuver-line',
          stroke: isRed ? 'rgba(184, 50, 39, 0.72)' : 'rgba(46, 92, 138, 0.78)',
          'stroke-width': m.kind === 'advance' ? 4.2 : 3.4,
          'stroke-dasharray': isDashed ? '8 5' : null,
          'marker-end': isRed ? 'url(#arrowRed)' : 'url(#arrowKmt)',
        }));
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

    for (const tr of tracks) {
      const unit = unitsById.get(tr.unit_id);
      if (!unit) continue;
      if (unit.faction === 'red') {
        if (!opts.showRed) continue;
        const armyKey = unit.parent_id || unit.id;
        if (opts.armies && opts.armies[armyKey] === false) continue;
      }
      if (unit.faction === 'kmt' && !opts.showKmt) continue;

      const sampled = sampleTrack(tr.points, currentDate, opts.trailDays);
      if (!sampled) continue;

      livePositions.push({ unit, current: sampled.current });
      const isDimmed = !!(hlId && hlId !== unit.id);
      const isBoosted = !!(hlId && hlId === unit.id);
      const unitOpacity = isDimmed ? 0.2 : 1;

      if (opts.trailDays > 0 && sampled.history.length > 1) {
        const ghostPts = sampled.history.map((p) => engine.lonLatToScreen(p.lon, p.lat));
        const gd = ghostPts.map(([x, y], i) => `${i === 0 ? 'M' : 'L'}${x.toFixed(1)} ${y.toFixed(1)}`).join(' ');
        trackFrag.appendChild(svgEl('path', {
          d: gd,
          class: 'track-path',
          stroke: unit.color,
          'stroke-width': isBoosted ? 2.2 : 1.5,
          opacity: isDimmed ? 0.08 : (isBoosted ? 0.4 : 0.22),
          'stroke-dasharray': unit.faction === 'kmt' ? '4 4' : null,
        }));
      }

      const activePts = sampled.visibleHistory.map((p) => engine.lonLatToScreen(p.lon, p.lat));
      const curScreen = engine.lonLatToScreen(sampled.current.lon, sampled.current.lat);
      activePts.push(curScreen);
      if (activePts.length >= 2) {
        const d = activePts.map(([x, y], i) => `${i === 0 ? 'M' : 'L'}${x.toFixed(1)} ${y.toFixed(1)}`).join(' ');
        const baseW = unit.faction === 'red' ? 3.2 : 2.2;
        trackFrag.appendChild(svgEl('path', {
          d,
          class: 'track-path',
          stroke: unit.color,
          'stroke-width': isBoosted ? baseW + 1.8 : baseW,
          opacity: unitOpacity,
          'stroke-dasharray': unit.faction === 'kmt' ? '6 4' : null,
          'marker-end': unit.faction === 'red' ? 'url(#arrowRed)' : 'url(#arrowKmt)',
        }));
      }

      for (const pt of sampled.visibleHistory) {
        const [px, py] = engine.lonLatToScreen(pt.lon, pt.lat);
        const glyph = buildWaypointGlyph(px, py, pt.activity, unit, isBoosted, unitOpacity);
        glyph.addEventListener('click', () => onSelect({ type: 'point', unit, data: pt }));
        unitFrag.appendChild(glyph);

        if (!isDimmed && (isBoosted || engine.view.zoom >= 6.3 || pt.activity === 'battle' || pt.activity === 'meeting' || pt.activity === 'crossing' || pt.activity === 'join' || pt.activity === 'mountain')) {
          const t = svgEl('text', { x: (px + 8).toFixed(1), y: (py - 6).toFixed(1), class: 'map-label' });
          t.textContent = pt.place.split('（')[0];
          labelFrag.appendChild(t);
        }
      }

      const halo = svgEl('circle', {
        cx: curScreen[0].toFixed(1),
        cy: curScreen[1].toFixed(1),
        r: isBoosted ? 12 : 9,
        fill: unit.faction === 'red' ? 'rgba(184, 50, 39, 0.22)' : 'rgba(46, 92, 138, 0.2)',
        opacity: unitOpacity,
      });
      const marker = svgEl('circle', {
        cx: curScreen[0].toFixed(1),
        cy: curScreen[1].toFixed(1),
        r: isBoosted ? 6.8 : 5.5,
        fill: unit.color,
        opacity: unitOpacity,
        class: 'unit-dot',
      });
      marker.addEventListener('click', () => onSelect({ type: 'point', unit, data: sampled.current }));
      unitFrag.appendChild(halo);
      unitFrag.appendChild(marker);

      if (!isDimmed) {
        const nameTag = svgEl('text', {
          x: (curScreen[0] + 10).toFixed(1),
          y: (curScreen[1] + 4).toFixed(1),
          class: 'map-label',
          'font-weight': '600',
        });
        nameTag.textContent = unit.short_name || unit.name;
        labelFrag.appendChild(nameTag);
      }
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
        const d = screenPts.map(([x, y], i) => `${i === 0 ? 'M' : 'L'}${x.toFixed(1)} ${y.toFixed(1)}`).join(' ');
        frag.appendChild(svgEl('path', {
          d,
          class: 'track-path',
          stroke: ov.color || '#8e44ad',
          'stroke-width': 2.6,
          'stroke-dasharray': '9 4 2 4',
          opacity: currentDate <= ov.to_date ? 0.92 : 0.42,
        }));
      }

      for (const m of ov.maneuvers || []) {
        if (currentDate < m.from_date || currentDate > m.to_date) continue;
        const mpts = (m.path || []).map(([lon, lat]) => engine.lonLatToScreen(lon, lat));
        if (mpts.length < 2) continue;
        let md = `M${mpts[0][0].toFixed(1)} ${mpts[0][1].toFixed(1)}`;
        if (mpts.length === 3) {
          md += ` Q${mpts[1][0].toFixed(1)} ${mpts[1][1].toFixed(1)} ${mpts[2][0].toFixed(1)} ${mpts[2][1].toFixed(1)}`;
        } else {
          for (let i = 1; i < mpts.length; i += 1) md += ` L${mpts[i][0].toFixed(1)} ${mpts[i][1].toFixed(1)}`;
        }
        const isRed = m.faction === 'red';
        frag.appendChild(svgEl('path', {
          d: md,
          class: 'maneuver-line',
          stroke: isRed ? (ov.color || '#8e44ad') : 'rgba(46, 92, 138, 0.8)',
          'stroke-width': 3.0,
          'stroke-dasharray': '6 4',
          'marker-end': isRed ? 'url(#arrowRed)' : 'url(#arrowKmt)',
        }));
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
    renderElevationProfile,
    renderStrengthProfile,
    updateScaleBar,
  };
})();
