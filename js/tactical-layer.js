/* Long March Sandbox — Native SVG Tactical & Blockade Layer Renderer (MIT) */
(function () {
  'use strict';

  const LM = (window.LM = window.LM || {});
  const SVG_NS = 'http://www.w3.org/2000/svg';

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

    // Apply trailing window filter for crisp visual clarity (e.g., Four Crossings of Chishui)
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

  function renderHydro(gHydro, engine, rivers, visible, onSelect) {
    gHydro.replaceChildren();
    if (!visible || !rivers || !rivers.length) return;
    const frag = document.createDocumentFragment();
    const baseWidth = engine.view.zoom >= 8 ? 3.0 : engine.view.zoom >= 6.5 ? 2.2 : 1.6;
    for (const r of rivers) {
      if (r.min_zoom && engine.view.zoom < r.min_zoom - 0.5) continue;
      const pts = r.coordinates.map(([lon, lat]) => engine.lonLatToScreen(lon, lat));
      if (pts.length < 2) continue;
      const d = pts.map(([x, y], idx) => `${idx === 0 ? 'M' : 'L'}${x.toFixed(1)} ${y.toFixed(1)}`).join(' ');
      frag.appendChild(svgEl('path', { d, class: 'hydro-casing', 'stroke-width': (baseWidth + 2.0).toFixed(1) }));
      const line = svgEl('path', { d, class: 'hydro-line', 'stroke-width': baseWidth.toFixed(1) });
      if (onSelect) line.addEventListener('click', () => onSelect({ type: 'river', data: r }));
      frag.appendChild(line);

      const [lx, ly] = engine.lonLatToScreen(r.label_at[0], r.label_at[1]);
      if (lx > -40 && lx < engine.width + 40 && ly > -20 && ly < engine.height + 20) {
        const lbl = svgEl('text', { x: (lx + 4).toFixed(1), y: (ly - 4).toFixed(1), class: 'hydro-label' });
        lbl.textContent = r.name;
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

    for (const tr of tracks) {
      const unit = unitsById.get(tr.unit_id);
      if (!unit) continue;
      if (unit.faction === 'red' && !opts.showRed) continue;
      if (unit.faction === 'kmt' && !opts.showKmt) continue;

      const sampled = sampleTrack(tr.points, currentDate, opts.trailDays);
      if (!sampled) continue;

      livePositions.push({ unit, current: sampled.current });

      // Full history ghost line (faint) when trailing window is active
      if (opts.trailDays > 0 && sampled.history.length > 1) {
        const ghostPts = sampled.history.map((p) => engine.lonLatToScreen(p.lon, p.lat));
        const gd = ghostPts.map(([x, y], i) => `${i === 0 ? 'M' : 'L'}${x.toFixed(1)} ${y.toFixed(1)}`).join(' ');
        trackFrag.appendChild(svgEl('path', {
          d: gd,
          class: 'track-path',
          stroke: unit.color,
          'stroke-width': 1.5,
          opacity: 0.22,
          'stroke-dasharray': unit.faction === 'kmt' ? '4 4' : null,
        }));
      }

      // Active trailing path up to interpolated current position
      const activePts = sampled.visibleHistory.map((p) => engine.lonLatToScreen(p.lon, p.lat));
      const curScreen = engine.lonLatToScreen(sampled.current.lon, sampled.current.lat);
      activePts.push(curScreen);
      if (activePts.length >= 2) {
        const d = activePts.map(([x, y], i) => `${i === 0 ? 'M' : 'L'}${x.toFixed(1)} ${y.toFixed(1)}`).join(' ');
        trackFrag.appendChild(svgEl('path', {
          d,
          class: 'track-path',
          stroke: unit.color,
          'stroke-width': unit.faction === 'red' ? 3.2 : 2.2,
          'stroke-dasharray': unit.faction === 'kmt' ? '6 4' : null,
          'marker-end': unit.faction === 'red' ? 'url(#arrowRed)' : 'url(#arrowKmt)',
        }));
      }

      // Clickable historical waypoints within visible trail
      for (const pt of sampled.visibleHistory) {
        const [px, py] = engine.lonLatToScreen(pt.lon, pt.lat);
        const dot = svgEl('circle', {
          cx: px.toFixed(1),
          cy: py.toFixed(1),
          r: unit.faction === 'red' ? 4.2 : 3.5,
          fill: unit.color,
          class: 'track-node',
        });
        dot.addEventListener('click', () => onSelect({ type: 'point', unit, data: pt }));
        unitFrag.appendChild(dot);

        if (engine.view.zoom >= 6.3 || pt.activity === 'battle' || pt.activity === 'meeting' || pt.activity === 'crossing') {
          const t = svgEl('text', { x: (px + 7).toFixed(1), y: (py - 5).toFixed(1), class: 'map-label' });
          t.textContent = pt.place.split('（')[0];
          labelFrag.appendChild(t);
        }
      }

      // Live current unit marker
      const halo = svgEl('circle', {
        cx: curScreen[0].toFixed(1),
        cy: curScreen[1].toFixed(1),
        r: 9,
        fill: unit.faction === 'red' ? 'rgba(184, 50, 39, 0.22)' : 'rgba(46, 92, 138, 0.2)',
      });
      const marker = svgEl('circle', {
        cx: curScreen[0].toFixed(1),
        cy: curScreen[1].toFixed(1),
        r: 5.5,
        fill: unit.color,
        class: 'unit-dot',
      });
      marker.addEventListener('click', () => onSelect({ type: 'point', unit, data: sampled.current }));
      unitFrag.appendChild(halo);
      unitFrag.appendChild(marker);

      const nameTag = svgEl('text', {
        x: (curScreen[0] + 10).toFixed(1),
        y: (curScreen[1] + 4).toFixed(1),
        class: 'map-label',
        'font-weight': '600',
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

  LM.Tactical = {
    daysDiff,
    renderGrid,
    renderHydro,
    renderBarriers,
    renderManeuvers,
    renderTracksAndUnits,
    updateScaleBar,
  };
})();
