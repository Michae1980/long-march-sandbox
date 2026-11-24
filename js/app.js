/* Long March Sandbox — Application Controller (MIT) */
(function () {
  'use strict';

  const START_DATE = '1934-10-10';
  const END_DATE = '1936-10-22';
  const START_MS = new Date(`${START_DATE}T00:00:00Z`).getTime();
  const TOTAL_DAYS = Math.round((new Date(`${END_DATE}T00:00:00Z`).getTime() - START_MS) / 86400000);
  // Broad China Central/East/West context covering all four Red Army Long March routes
  const DEFAULT_BBOX = [96.0, 20.5, 121.5, 40.5];
  const BAND_COLORS = [
    'rgba(184, 50, 39, 0.16)',
    'rgba(194, 109, 31, 0.22)',
    'rgba(155, 89, 56, 0.17)',
    'rgba(184, 50, 39, 0.22)',
    'rgba(74, 116, 156, 0.19)',
    'rgba(194, 109, 31, 0.18)',
    'rgba(122, 148, 168, 0.22)',
    'rgba(104, 134, 108, 0.22)',
    'rgba(166, 77, 52, 0.20)',
    'rgba(139, 30, 63, 0.16)',
    'rgba(184, 50, 39, 0.24)',
  ];
  const MAJOR_ACTIVITIES = new Set(['battle', 'meeting', 'crossing', 'join', 'mountain']);

  const S = {
    dayOffset: 0,
    trailDays: 15,
    showTerrain: true,
    showAdmin: true,
    showRed: true,
    showKmt: true,
    showBarriers: true,
    showManeuvers: true,
    showGrid: true,
    armies: { 'red-1': true, 'red-2': true, 'red-4': true, 'red-25': true },
    highlightUnitId: null,
    sideCollapsed: false,
    playing: false,
    speedDaysPerSec: 3,
    unitsById: new Map(),
    tracks: [],
    barriers: [],
    rivers: [],
    campaigns: [],
    majorEvents: [],   // sorted [{ date, offset, label, lon, lat }]
    searchIndex: [],
    admin: { provinces: [], counties: null, countiesLoading: false },
    activeCampaignId: null,
    editMode: false,
  };

  const $ = (id) => document.getElementById(id);
  const el = {};
  let engine = null;
  let editor = null;
  let rafId = null;
  let playTimer = null;

  function offsetToDate(offset) {
    const clamped = Math.max(0, Math.min(TOTAL_DAYS, Math.round(offset)));
    return new Date(START_MS + clamped * 86400000).toISOString().slice(0, 10);
  }

  function dateToOffset(dateStr) {
    const ms = new Date(`${dateStr}T00:00:00Z`).getTime();
    if (Number.isNaN(ms)) return 0;
    return Math.max(0, Math.min(TOTAL_DAYS, Math.round((ms - START_MS) / 86400000)));
  }

  function esc(s) {
    return String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  }

  function expandBboxForContext(bbox) {
    if (!Array.isArray(bbox) || bbox.length !== 4) return DEFAULT_BBOX;
    const cx = (bbox[0] + bbox[2]) / 2;
    const cy = (bbox[1] + bbox[3]) / 2;
    const halfLon = Math.max((bbox[2] - bbox[0]) / 2 + 2.5, 8.0);
    const halfLat = Math.max((bbox[3] - bbox[1]) / 2 + 2.0, 5.5);
    return [
      Math.max(93.5, cx - halfLon),
      Math.max(19.5, cy - halfLat),
      Math.min(123.0, cx + halfLon),
      Math.min(41.5, cy + halfLat),
    ];
  }

  function scheduleRender() {
    if (rafId) return;
    rafId = requestAnimationFrame(() => {
      rafId = null;
      renderAll();
    });
  }

  function ensureCountiesLoaded() {
    if (S.admin.counties || S.admin.countiesLoading) return;
    S.admin.countiesLoading = true;
    fetch('data/admin/counties.json')
      .then((r) => (r.ok ? r.json() : null))
      .then((doc) => {
        S.admin.counties = doc && Array.isArray(doc.items) ? doc.items : [];
        S.admin.countiesLoading = false;
        scheduleRender();
      })
      .catch(() => {
        S.admin.counties = [];
        S.admin.countiesLoading = false;
      });
  }

  function findCampaign(dateStr) {
    return S.campaigns.find((c) => dateStr >= c.from_date && dateStr <= c.to_date) || null;
  }

  function setCampaignMenuOpen(open) {
    if (!el.campaignMenu || !el.campaignToggle) return;
    el.campaignMenu.classList.toggle('hidden', !open);
    el.campaignToggle.setAttribute('aria-expanded', open ? 'true' : 'false');
    if (open) setLayersPopoverOpen(false);
  }

  function setLayersPopoverOpen(open) {
    if (!el.layersPopover || !el.layersToggle) return;
    el.layersPopover.classList.toggle('hidden', !open);
    el.layersToggle.setAttribute('aria-expanded', open ? 'true' : 'false');
    if (open) setCampaignMenuOpen(false);
  }

  function focusLonLat(lon, lat, zoom = 7.6) {
    engine.view.lon = lon;
    engine.view.lat = lat;
    engine.view.zoom = Math.max(engine.minZoom, Math.min(engine.maxZoom, zoom));
    scheduleRender();
  }

  function renderDetail(item) {
    if (!item) return;
    if (S.sideCollapsed) setSideCollapsed(false);
    if (item.type === 'river') {
      const r = item.data;
      el.detailBody.innerHTML = `
        <h3>${esc(r.name)}（核心战区水系）</h3>
        <div class="detail-meta">可信度：${esc(r.confidence)}</div>
        <p>${esc(r.note || '')}</p>
        <div class="detail-src">来源：${esc(r.source)}</div>`;
      return;
    }
    if (item.type === 'barrier') {
      const b = item.data;
      const statusText = b.breached ? `已突破（${b.breach_date}）` : '封锁警戒中';
      el.detailBody.innerHTML = `
        <h3>${esc(b.name)}</h3>
        <div class="detail-meta">${esc(statusText)} · 守军：${esc(b.defender)}</div>
        <p>${esc(b.summary)}</p>
        <div class="detail-src">区间：${esc(b.from_date)} 至 ${esc(b.to_date)} · 可信度：${esc(b.confidence)}<br>来源：${esc(b.source)}</div>`;
      return;
    }
    const p = item.data;
    const unit = item.unit;
    const elev = p.elev_m != null ? `${p.elev_m} m` : '待采样';
    const strength = Array.isArray(p.strength_est)
      ? `${p.strength_est[0].toLocaleString()}—${p.strength_est[1].toLocaleString()} 人`
      : '—';
    el.detailBody.innerHTML = `
      <h3>${esc(p.place)}</h3>
      <div class="detail-meta">${esc(unit.name)} · ${esc(p.date)}${p.interpolated ? '（日间推算）' : ''}</div>
      <p>${esc(p.summary)}</p>
      <div class="detail-src">海拔：${esc(elev)} · 兵力估计：${esc(strength)} · 可信度：${esc(p.confidence)}<br>来源：${esc(p.source)}</div>`;
  }

  function renderLegend(camp, livePositions) {
    if (!el.legendUnits) return;
    const campIdx = camp ? S.campaigns.findIndex((c) => c.id === camp.id) + 1 : 0;
    el.legendStageKicker.textContent = camp ? `阶段 ${campIdx}/${S.campaigns.length} · ${camp.name}` : '长征机动阶段';
    el.legendStageDates.textContent = camp ? `${camp.from_date} — ${camp.to_date}` : '';
    el.legendSummary.textContent = camp ? camp.summary : '拖动底部阶段时间轴查看四路红军与国军追堵态势。';

    el.legendUnits.replaceChildren();
    const frag = document.createDocumentFragment();
    for (const lp of livePositions) {
      const u = lp.unit;
      const chip = document.createElement('button');
      chip.type = 'button';
      chip.className = `legend-chip${S.highlightUnitId === u.id ? ' is-hl' : ''}`;
      chip.title = `悬停高亮 · 点击聚焦 ${u.name}`;
      const swatch = document.createElement('span');
      swatch.className = `legend-swatch${u.faction === 'kmt' ? ' is-dashed' : ''}`;
      swatch.style.backgroundColor = u.color;
      swatch.style.color = u.color;
      chip.appendChild(swatch);
      chip.appendChild(document.createTextNode(u.short_name || u.name));

      chip.addEventListener('mouseenter', () => {
        S.highlightUnitId = u.id;
        scheduleRender();
      });
      chip.addEventListener('mouseleave', () => {
        if (S.highlightUnitId === u.id) {
          S.highlightUnitId = null;
          scheduleRender();
        }
      });
      chip.addEventListener('click', () => {
        focusLonLat(lp.current.lon, lp.current.lat, Math.max(engine.view.zoom, 7.2));
        renderDetail({ type: 'point', unit: u, data: lp.current });
      });
      frag.appendChild(chip);
    }
    el.legendUnits.appendChild(frag);
  }

  function updateTimelineUI(currentDate, camp) {
    const pct = Math.max(0, Math.min(100, (S.dayOffset / Math.max(1, TOTAL_DAYS)) * 100));
    if (el.railHandle) el.railHandle.style.left = `${pct}%`;
    if (el.timelineRail) el.timelineRail.setAttribute('aria-valuenow', String(S.dayOffset));
    if (el.railBubble) {
      el.railBubble.textContent = camp ? `${currentDate} · ${camp.name}` : currentDate;
      // Keep bubble inside rail horizontal bounds
      const clampedPct = Math.max(11, Math.min(89, pct));
      el.railBubble.style.left = `${clampedPct}%`;
    }
  }

  function renderSituation(currentDate, livePositions, activeBarriers) {
    el.sitDate.textContent = currentDate;
    el.dateLabel.textContent = currentDate;
    const camp = findCampaign(currentDate);
    el.sitCampaign.textContent = camp ? camp.name : '长征机动阶段';

    if (el.campaignCurrentName) {
      el.campaignCurrentName.textContent = camp ? camp.name : '长征机动阶段';
    }
    if (el.campaignCurrentDates) {
      el.campaignCurrentDates.textContent = camp ? `${camp.from_date} — ${camp.to_date}` : currentDate;
    }
    if (el.campaignMenu) {
      for (const btn of el.campaignMenu.querySelectorAll('button')) {
        btn.classList.toggle('active', !!(camp && btn.dataset.id === camp.id));
      }
    }

    updateTimelineUI(currentDate, camp);
    renderLegend(camp, livePositions);

    const redMain = livePositions.find((x) => x.unit.id === 'red-1-hq') || livePositions.find((x) => x.unit.faction === 'red');
    const kmtUnits = livePositions.filter((x) => x.unit.faction === 'kmt');

    let nearestEnemy = '当前窗口无追踪敌军';
    if (redMain && kmtUnits.length) {
      let best = null;
      for (const k of kmtUnits) {
        const km = window.LM.haversineKm(redMain.current.lon, redMain.current.lat, k.current.lon, k.current.lat);
        if (!best || km < best.km) best = { k, km };
      }
      if (best) {
        nearestEnemy = `${best.k.unit.short_name || best.k.unit.name}（直线约 ${Math.round(best.km)} km）`;
      }
    }

    const elevText = redMain && redMain.current.elev_m != null ? `${redMain.current.elev_m} m` : '待采样';
    const posText = redMain ? redMain.current.place : '未出发';
    el.sitMetrics.innerHTML = `
      <dt>红军主力</dt><dd>${esc(posText)}</dd>
      <dt>参考海拔</dt><dd>${esc(elevText)}</dd>
      <dt>最近追堵</dt><dd>${esc(nearestEnemy)}</dd>
      <dt>拖尾窗口</dt><dd>${S.trailDays > 0 ? `近 ${S.trailDays} 天` : '全程轨迹'}</dd>`;

    if (!activeBarriers.length) {
      el.sitBarriers.innerHTML = '<li class="empty">当日无激活封锁线</li>';
    } else {
      el.sitBarriers.innerHTML = '';
      for (const b of activeBarriers) {
        const li = document.createElement('li');
        if (b.breached) li.classList.add('breached');
        li.innerHTML = `${esc(b.name)}<span class="badge${b.breached ? ' breached' : ''}">${b.breached ? '已突破' : '封锁中'}</span>`;
        li.addEventListener('click', () => renderDetail({ type: 'barrier', data: b }));
        el.sitBarriers.appendChild(li);
      }
    }
  }

  function renderAll() {
    const currentDate = offsetToDate(S.dayOffset);
    if (S.showAdmin && engine.view.zoom >= 6.2) {
      ensureCountiesLoaded();
    }
    engine.render(S.showTerrain);
    window.LM.Tactical.renderAdminCanvas(el.adminCanvas, engine, S.admin, S.showAdmin);
    window.LM.Tactical.renderGrid(el.gGrid, engine, S.showGrid);
    window.LM.Tactical.renderHydroLabels(el.gHydro, engine, S.rivers, S.showTerrain, renderDetail);
    const activeBarriers = window.LM.Tactical.renderBarriers(
      el.gBarriers, engine, S.barriers, currentDate, S.showBarriers, renderDetail,
    );
    window.LM.Tactical.renderManeuvers(el.gManeuvers, engine, S.campaigns, currentDate, S.showManeuvers);
    const livePositions = window.LM.Tactical.renderTracksAndUnits(
      { gTracks: el.gTracks, gUnits: el.gUnits, gLabels: el.gLabels },
      engine, S.unitsById, S.tracks, currentDate,
      {
        showRed: S.showRed,
        showKmt: S.showKmt,
        trailDays: S.trailDays,
        armies: S.armies,
        highlightUnitId: S.highlightUnitId,
      },
      renderDetail,
    );
    if (editor) {
      editor.render({
        currentDate,
        tracks: S.tracks,
        barriers: S.barriers,
        unitsById: S.unitsById,
        opts: { showRed: S.showRed, showKmt: S.showKmt, showBarriers: S.showBarriers, armies: S.armies },
      });
    }
    window.LM.Tactical.updateScaleBar(el.scaleLabel, el.scaleLine, engine);
    const hqTrack = S.tracks.find((t) => t.unit_id === 'red-1-hq');
    window.LM.Tactical.renderElevationProfile(
      el.elevChart, hqTrack, START_DATE, END_DATE, currentDate,
      (dateStr) => setDayOffset(dateToOffset(dateStr)),
    );
    renderSituation(currentDate, livePositions, activeBarriers);

    if (engine.loadedCount === 0 && engine.missingCount > 0 && S.showTerrain) {
      el.tileStatus.textContent = '当前为矢量沙盘基底（离线地形瓦片 tiles/ 生成后自动加载）';
    }
  }

  function updateUrl() {
    if (location.protocol === 'file:') return;
    const p = new URLSearchParams();
    p.set('date', offsetToDate(S.dayOffset));
    p.set('trail', String(S.trailDays));
    if (S.activeCampaignId) p.set('campaign', S.activeCampaignId);
    if (S.editMode) p.set('edit', '1');
    try {
      history.replaceState(null, '', `${location.pathname}?${p.toString()}`);
    } catch { /* ignore */ }
  }

  function setDayOffset(offset, silent = false) {
    S.dayOffset = Math.max(0, Math.min(TOTAL_DAYS, Math.round(offset)));
    scheduleRender();
    if (!silent) updateUrl();
  }

  function setSideCollapsed(collapsed) {
    S.sideCollapsed = !!collapsed;
    document.body.classList.toggle('side-collapsed', S.sideCollapsed);
    if (el.toggleSideBtn) {
      el.toggleSideBtn.setAttribute('aria-expanded', S.sideCollapsed ? 'false' : 'true');
      el.toggleSideBtn.querySelector('.ts-arrow').textContent = S.sideCollapsed ? '‹' : '›';
      el.toggleSideBtn.querySelector('.ts-label').textContent = S.sideCollapsed ? '态势' : '全图';
    }
    // Wait for flex transition to settle, then resize canvas cleanly
    setTimeout(() => {
      const r = el.mapBox.getBoundingClientRect();
      engine.resize(r.width, r.height);
      scheduleRender();
    }, 200);
  }

  function stepMajorEvent(dir) {
    if (!S.majorEvents.length) {
      setDayOffset(S.dayOffset + dir * 7);
      return;
    }
    if (dir > 0) {
      const next = S.majorEvents.find((ev) => ev.offset > S.dayOffset);
      if (next) setDayOffset(next.offset);
    } else {
      for (let i = S.majorEvents.length - 1; i >= 0; i -= 1) {
        if (S.majorEvents[i].offset < S.dayOffset) {
          setDayOffset(S.majorEvents[i].offset);
          return;
        }
      }
    }
  }

  function setPlaying(on) {
    S.playing = on;
    el.playBtn.classList.toggle('playing', on);
    el.playBtn.textContent = on ? '❚❚' : '▶';
    el.playBtn.setAttribute('aria-label', on ? '暂停' : '播放');
    if (playTimer) clearInterval(playTimer);
    playTimer = null;
    if (!on) return;
    playTimer = setInterval(() => {
      if (S.dayOffset >= TOTAL_DAYS) setDayOffset(0);
      else setDayOffset(S.dayOffset + 1);
    }, Math.round(1000 / S.speedDaysPerSec));
  }

  function buildSearchIndex() {
    const idx = [];
    for (const c of S.campaigns) {
      idx.push({
        kind: '阶段',
        title: c.name,
        meta: `${c.from_date.slice(0, 7)}`,
        keywords: `${c.name} ${c.summary} ${c.from_date}`.toLowerCase(),
        action: () => {
          S.activeCampaignId = c.id;
          engine.fitBbox(expandBboxForContext(c.bbox));
          setDayOffset(dateToOffset(c.from_date));
        },
      });
    }
    for (const tr of S.tracks) {
      const unit = S.unitsById.get(tr.unit_id);
      if (!unit) continue;
      idx.push({
        kind: unit.faction === 'red' ? '红军' : '国军',
        title: unit.name,
        meta: unit.short_name || '',
        keywords: `${unit.name} ${unit.short_name || ''} ${unit.commander || ''}`.toLowerCase(),
        action: () => {
          const first = tr.points[0];
          if (!first) return;
          S.highlightUnitId = unit.id;
          setDayOffset(dateToOffset(first.date));
          focusLonLat(first.lon, first.lat, 6.8);
          renderDetail({ type: 'point', unit, data: first });
          setTimeout(() => { S.highlightUnitId = null; scheduleRender(); }, 2500);
        },
      });
      for (const pt of tr.points) {
        idx.push({
          kind: unit.short_name || unit.name,
          title: pt.place,
          meta: pt.date,
          keywords: `${pt.place} ${pt.date} ${pt.summary} ${unit.short_name || ''}`.toLowerCase(),
          action: () => {
            setDayOffset(dateToOffset(pt.date));
            focusLonLat(pt.lon, pt.lat, 7.8);
            renderDetail({ type: 'point', unit, data: pt });
          },
        });
      }
    }
    for (const b of S.barriers) {
      idx.push({
        kind: '封锁线',
        title: b.name,
        meta: b.breach_date || b.from_date,
        keywords: `${b.name} ${b.defender} ${b.summary}`.toLowerCase(),
        action: () => {
          const targetDate = b.breach_date || b.from_date;
          setDayOffset(dateToOffset(targetDate));
          if (b.breach_point) focusLonLat(b.breach_point[0], b.breach_point[1], 8.2);
          renderDetail({ type: 'barrier', data: { ...b, breached: !!b.breach_date } });
        },
      });
    }
    for (const r of S.rivers) {
      idx.push({
        kind: '水系',
        title: r.name,
        meta: '战区河道',
        keywords: `${r.name} ${r.note || ''}`.toLowerCase(),
        action: () => {
          focusLonLat(r.label_at[0], r.label_at[1], 7.8);
          renderDetail({ type: 'river', data: r });
        },
      });
    }
    S.searchIndex = idx;
  }

  function buildTimelineRail() {
    if (el.stageBands) {
      el.stageBands.replaceChildren();
      S.campaigns.forEach((c, i) => {
        const sOff = dateToOffset(c.from_date);
        const eOff = dateToOffset(c.to_date);
        const leftPct = (sOff / Math.max(1, TOTAL_DAYS)) * 100;
        const widthPct = Math.max(1.2, ((eOff - sOff) / Math.max(1, TOTAL_DAYS)) * 100);
        const band = document.createElement('div');
        band.className = 'stage-band';
        band.style.left = `${leftPct}%`;
        band.style.width = `${widthPct}%`;
        band.style.background = BAND_COLORS[i % BAND_COLORS.length];
        band.title = `${c.name}（${c.from_date} — ${c.to_date}）`;
        if (widthPct >= 7) {
          band.textContent = c.name.replace(/（.*?）/g, '').slice(0, 6);
        }
        el.stageBands.appendChild(band);
      });
    }

    // Collect deduplicated major historical events along primary Red Army tracks
    const seenDates = new Set();
    const events = [];
    const primaryIds = new Set(['red-1-hq', 'red-2', 'red-4', 'red-25']);
    for (const tr of S.tracks) {
      if (!primaryIds.has(tr.unit_id)) continue;
      for (const pt of tr.points) {
        if (!MAJOR_ACTIVITIES.has(pt.activity)) continue;
        if (seenDates.has(pt.date)) continue;
        seenDates.add(pt.date);
        events.push({
          date: pt.date,
          offset: dateToOffset(pt.date),
          label: pt.place,
          lon: pt.lon,
          lat: pt.lat,
        });
      }
    }
    events.sort((a, b) => a.offset - b.offset);
    S.majorEvents = events;

    if (el.eventDots) {
      el.eventDots.replaceChildren();
      for (const ev of events) {
        const dot = document.createElement('span');
        dot.className = 'event-dot';
        dot.style.left = `${(ev.offset / Math.max(1, TOTAL_DAYS)) * 100}%`;
        dot.title = `${ev.date} · ${ev.label}`;
        el.eventDots.appendChild(dot);
      }
    }
  }

  function wireSearchBox() {
    let activeIdx = -1;
    let currentHits = [];

    const closeResults = () => {
      el.mapSearchResults.classList.add('hidden');
      activeIdx = -1;
    };

    const renderResults = (query) => {
      const q = query.trim().toLowerCase();
      el.mapSearchResults.replaceChildren();
      if (!q) {
        // Show quick curated picks when focused with empty input
        currentHits = S.searchIndex.filter((it) =>
          ['湘江战役（第四道封锁线）', '四渡赤水', '贵州遵义（遵义会议）', '四川泸定（飞夺泸定桥）', '宁夏西吉将台堡（红军三大主力大会师）'].includes(it.title),
        ).slice(0, 6);
      } else {
        const terms = q.split(/\s+/).filter(Boolean);
        currentHits = S.searchIndex.filter((it) => terms.every((t) => it.keywords.includes(t))).slice(0, 10);
      }

      if (!currentHits.length) {
        const li = document.createElement('li');
        li.className = 'sr-empty';
        li.textContent = '未找到匹配的部队、战役或地名';
        el.mapSearchResults.appendChild(li);
      } else {
        currentHits.forEach((hit, idx) => {
          const li = document.createElement('li');
          if (idx === activeIdx) li.classList.add('active');
          li.innerHTML = `<span class="sr-title">${esc(hit.title)}</span><span class="sr-meta">${esc(hit.kind)} · ${esc(hit.meta)}</span>`;
          li.addEventListener('mousedown', (e) => {
            e.preventDefault();
            hit.action();
            el.mapSearchInput.value = '';
            closeResults();
          });
          el.mapSearchResults.appendChild(li);
        });
      }
      el.mapSearchResults.classList.remove('hidden');
    };

    el.mapSearchInput.addEventListener('focus', () => renderResults(el.mapSearchInput.value));
    el.mapSearchInput.addEventListener('input', () => {
      activeIdx = 0;
      renderResults(el.mapSearchInput.value);
    });
    el.mapSearchInput.addEventListener('blur', () => setTimeout(closeResults, 120));
    el.mapSearchInput.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        if (currentHits.length) {
          activeIdx = (activeIdx + 1) % currentHits.length;
          renderResults(el.mapSearchInput.value);
        }
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        if (currentHits.length) {
          activeIdx = (activeIdx - 1 + currentHits.length) % currentHits.length;
          renderResults(el.mapSearchInput.value);
        }
      } else if (e.key === 'Enter') {
        e.preventDefault();
        const chosen = currentHits[activeIdx >= 0 ? activeIdx : 0];
        if (chosen) {
          chosen.action();
          el.mapSearchInput.value = '';
          el.mapSearchInput.blur();
          closeResults();
        }
      } else if (e.key === 'Escape') {
        closeResults();
        el.mapSearchInput.blur();
      }
    });
  }

  function wireInteractions() {
    let dragging = false;
    let lastX = 0;
    let lastY = 0;

    if (el.layersToggle) {
      el.layersToggle.addEventListener('click', (e) => {
        e.stopPropagation();
        setLayersPopoverOpen(el.layersPopover.classList.contains('hidden'));
      });
    }
    if (el.campaignToggle) {
      el.campaignToggle.addEventListener('click', (e) => {
        e.stopPropagation();
        setCampaignMenuOpen(el.campaignMenu.classList.contains('hidden'));
      });
    }
    document.addEventListener('click', (e) => {
      if (el.campaignWidget && !el.campaignWidget.contains(e.target)) setCampaignMenuOpen(false);
      if (el.layersWidget && !el.layersWidget.contains(e.target)) setLayersPopoverOpen(false);
    });

    el.mapBox.addEventListener('pointerdown', (e) => {
      if (e.target.closest('.map-search-box, .map-legend, .map-br-dock, .toggle-side-btn, .edit-bar, .edit-popover, #gEditor')) return;
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      dragging = true;
      lastX = e.clientX;
      lastY = e.clientY;
      el.mapBox.classList.add('dragging');
      try { el.mapBox.setPointerCapture(e.pointerId); } catch { /* ignore */ }
    });
    el.mapBox.addEventListener('pointermove', (e) => {
      if (!dragging) return;
      engine.panBy(e.clientX - lastX, e.clientY - lastY);
      lastX = e.clientX;
      lastY = e.clientY;
      scheduleRender();
    });
    const endDrag = () => {
      dragging = false;
      el.mapBox.classList.remove('dragging');
    };
    el.mapBox.addEventListener('pointerup', endDrag);
    el.mapBox.addEventListener('pointercancel', endDrag);

    el.mapBox.addEventListener('wheel', (e) => {
      if (e.target.closest('.map-search-box, .map-legend, .edit-bar, .edit-popover')) return;
      e.preventDefault();
      const r = el.mapBox.getBoundingClientRect();
      engine.zoomAt(e.clientX - r.left, e.clientY - r.top, -e.deltaY * 0.0022);
      scheduleRender();
    }, { passive: false });

    el.mapBox.addEventListener('dblclick', (e) => {
      if (e.target.closest('.map-search-box, .map-legend, .map-br-dock, .toggle-side-btn, .edit-bar, .edit-popover, #gEditor')) return;
      const r = el.mapBox.getBoundingClientRect();
      engine.zoomAt(e.clientX - r.left, e.clientY - r.top, 0.85);
      scheduleRender();
    });

    // Segmented timeline rail pointer scrubbing
    let scrubbing = false;
    const scrubFromEvent = (e) => {
      const rect = el.timelineRail.getBoundingClientRect();
      const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / Math.max(1, rect.width)));
      setDayOffset(Math.round(ratio * TOTAL_DAYS));
    };
    el.timelineRail.addEventListener('pointerdown', (e) => {
      scrubbing = true;
      try { el.timelineRail.setPointerCapture(e.pointerId); } catch { /* ignore */ }
      scrubFromEvent(e);
    });
    el.timelineRail.addEventListener('pointermove', (e) => {
      if (scrubbing) scrubFromEvent(e);
    });
    el.timelineRail.addEventListener('pointerup', () => { scrubbing = false; });
    el.timelineRail.addEventListener('pointercancel', () => { scrubbing = false; });

    el.playBtn.addEventListener('click', () => setPlaying(!S.playing));
    el.speedBtn.addEventListener('click', () => {
      S.speedDaysPerSec = S.speedDaysPerSec === 1 ? 3 : S.speedDaysPerSec === 3 ? 7 : 1;
      el.speedBtn.textContent = `${S.speedDaysPerSec}天/秒`;
      if (S.playing) setPlaying(true);
    });
    el.prevEventBtn.addEventListener('click', () => stepMajorEvent(-1));
    el.nextEventBtn.addEventListener('click', () => stepMajorEvent(1));
    el.resetViewBtn.addEventListener('click', () => {
      S.activeCampaignId = null;
      engine.fitBbox(DEFAULT_BBOX);
      scheduleRender();
      updateUrl();
    });
    if (el.toggleSideBtn) {
      el.toggleSideBtn.addEventListener('click', () => setSideCollapsed(!S.sideCollapsed));
    }
    if (el.editModeBtn) {
      el.editModeBtn.addEventListener('click', () => {
        S.editMode = !S.editMode;
        if (editor) editor.setEnabled(S.editMode);
        scheduleRender();
        updateUrl();
      });
    }

    for (const cb of document.querySelectorAll('#layersPopover input[data-layer]')) {
      cb.addEventListener('change', () => {
        const k = cb.dataset.layer;
        if (k === 'terrain') S.showTerrain = cb.checked;
        else if (k === 'admin') S.showAdmin = cb.checked;
        else if (k === 'red') S.showRed = cb.checked;
        else if (k === 'kmt') S.showKmt = cb.checked;
        else if (k === 'barriers') S.showBarriers = cb.checked;
        else if (k === 'maneuvers') S.showManeuvers = cb.checked;
        else if (k === 'grid') S.showGrid = cb.checked;
        scheduleRender();
      });
    }

    for (const cb of document.querySelectorAll('#layersPopover input[data-army]')) {
      cb.addEventListener('change', () => {
        S.armies[cb.dataset.army] = cb.checked;
        scheduleRender();
      });
    }

    for (const btn of el.trailGroup.querySelectorAll('button[data-trail]')) {
      btn.addEventListener('click', () => {
        S.trailDays = Number(btn.dataset.trail);
        for (const b of el.trailGroup.querySelectorAll('button')) b.classList.toggle('active', b === btn);
        scheduleRender();
        updateUrl();
      });
    }

    document.addEventListener('keydown', (e) => {
      const tag = (e.target.tagName || '').toLowerCase();
      const inInput = tag === 'input' || tag === 'textarea' || tag === 'select';
      if (e.key === 'Escape') {
        setCampaignMenuOpen(false);
        setLayersPopoverOpen(false);
        return;
      }
      if ((e.key === '/' && !inInput) || ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k')) {
        e.preventDefault();
        el.mapSearchInput.focus();
        return;
      }
      if (inInput) return;
      if (e.key === 'ArrowLeft') { e.preventDefault(); setDayOffset(S.dayOffset - (e.shiftKey ? 7 : 1)); }
      else if (e.key === 'ArrowRight') { e.preventDefault(); setDayOffset(S.dayOffset + (e.shiftKey ? 7 : 1)); }
      else if (e.code === 'Space') { e.preventDefault(); setPlaying(!S.playing); }
    });

    window.addEventListener('resize', () => {
      const r = el.mapBox.getBoundingClientRect();
      engine.resize(r.width, r.height);
      scheduleRender();
    });

    wireSearchBox();
  }

  function buildCampaignMenu() {
    el.campaignMenu.innerHTML = '';
    for (const c of S.campaigns) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.role = 'option';
      btn.dataset.id = c.id;
      btn.innerHTML = `<span>${esc(c.name)}</span><span class="cm-dates">${esc(c.from_date)} — ${esc(c.to_date)}</span>`;
      btn.addEventListener('click', () => {
        S.activeCampaignId = c.id;
        if (c.trail_days) {
          S.trailDays = c.trail_days;
          for (const b of el.trailGroup.querySelectorAll('button')) {
            b.classList.toggle('active', Number(b.dataset.trail) === S.trailDays);
          }
        }
        engine.fitBbox(expandBboxForContext(c.bbox));
        setDayOffset(dateToOffset(c.from_date));
        setCampaignMenuOpen(false);
      });
      el.campaignMenu.appendChild(btn);
    }
  }

  async function loadData() {
    const trackFiles = [
      'data/tracks/red-1-hq.json',
      'data/tracks/red-1-corps1.json',
      'data/tracks/red-1-corps3.json',
      'data/tracks/red-1-corps5.json',
      'data/tracks/red-1-corps9.json',
      'data/tracks/red-2.json',
      'data/tracks/red-4.json',
      'data/tracks/red-25.json',
      'data/tracks/kmt-xueyue.json',
      'data/tracks/kmt-xiang.json',
      'data/tracks/kmt-gui.json',
      'data/tracks/kmt-qian.json',
      'data/tracks/kmt-chuan.json',
      'data/tracks/kmt-dian.json',
    ];
    const [unitsDoc, barriersDoc, hydroDoc, campaignsDoc, provincesDoc, ...tracks] = await Promise.all([
      fetch('data/units.json').then((r) => r.json()),
      fetch('data/barriers.json').then((r) => r.json()),
      fetch('data/hydro.json').then((r) => r.json()),
      fetch('data/campaigns.json').then((r) => r.json()),
      fetch('data/admin/provinces.json').then((r) => (r.ok ? r.json() : null)).catch(() => null),
      ...trackFiles.map((f) => fetch(f).then((r) => r.json())),
    ]);
    for (const u of unitsDoc.units || []) S.unitsById.set(u.id, u);
    S.barriers = barriersDoc.barriers || [];
    S.rivers = hydroDoc.rivers || [];
    S.campaigns = campaignsDoc.campaigns || [];
    S.admin.provinces = provincesDoc && Array.isArray(provincesDoc.items) ? provincesDoc.items : [];
    S.tracks = tracks;
  }

  async function init() {
    el.mapBox = $('mapBox');
    el.canvas = $('terrainCanvas');
    el.adminCanvas = $('adminCanvas');
    el.gGrid = $('gGrid');
    el.gHydro = $('gHydro');
    el.gBarriers = $('gBarriers');
    el.gManeuvers = $('gManeuvers');
    el.gTracks = $('gTracks');
    el.gUnits = $('gUnits');
    el.gLabels = $('gLabels');
    el.gEditor = $('gEditor');
    el.layersWidget = $('layersWidget');
    el.layersToggle = $('layersToggle');
    el.layersPopover = $('layersPopover');
    el.campaignWidget = $('campaignWidget');
    el.campaignToggle = $('campaignToggle');
    el.campaignCurrentName = $('campaignCurrentName');
    el.campaignCurrentDates = $('campaignCurrentDates');
    el.campaignMenu = $('campaignMenu');
    el.mapSearchInput = $('mapSearchInput');
    el.mapSearchResults = $('mapSearchResults');
    el.legendStageKicker = $('legendStageKicker');
    el.legendStageDates = $('legendStageDates');
    el.legendSummary = $('legendSummary');
    el.legendUnits = $('legendUnits');
    el.toggleSideBtn = $('toggleSideBtn');
    el.trailGroup = $('trailGroup');
    el.scaleLabel = $('scaleLabel');
    el.scaleLine = $('scaleLine');
    el.tileStatus = $('tileStatus');
    el.sitDate = $('sitDate');
    el.sitCampaign = $('sitCampaign');
    el.sitMetrics = $('sitMetrics');
    el.elevChart = $('elevChart');
    el.sitBarriers = $('sitBarriers');
    el.detailBody = $('detailBody');
    el.playBtn = $('playBtn');
    el.speedBtn = $('speedBtn');
    el.dateLabel = $('dateLabel');
    el.timelineRail = $('timelineRail');
    el.stageBands = $('stageBands');
    el.eventDots = $('eventDots');
    el.railHandle = $('railHandle');
    el.railBubble = $('railBubble');
    el.prevEventBtn = $('prevEventBtn');
    el.nextEventBtn = $('nextEventBtn');
    el.editModeBtn = $('editModeBtn');
    el.resetViewBtn = $('resetViewBtn');

    el.timelineRail.setAttribute('aria-valuemax', String(TOTAL_DAYS));

    engine = new window.LM.TileEngine(el.canvas, { onTileUpdate: scheduleRender });
    if (window.LM.SandboxEditor && el.gEditor) {
      editor = new window.LM.SandboxEditor({
        gEditor: el.gEditor,
        mapBox: el.mapBox,
        engine,
        onMutate: scheduleRender,
        onExit: () => {
          S.editMode = false;
          editor.setEnabled(false);
          scheduleRender();
          updateUrl();
        },
      });
    }
    const rect = el.mapBox.getBoundingClientRect();
    engine.resize(rect.width, rect.height);
    engine.fitBbox(DEFAULT_BBOX);

    wireInteractions();

    try {
      await loadData();
    } catch (err) {
      el.detailBody.textContent = `数据加载失败：${err.message}。请通过 node scripts/serve.mjs 启动本地 HTTP 服务访问。`;
      return;
    }

    buildCampaignMenu();
    buildTimelineRail();
    buildSearchIndex();

    const params = new URLSearchParams(location.search);
    const trail = parseInt(params.get('trail') || '', 10);
    if ([0, 7, 15, 30].includes(trail)) {
      S.trailDays = trail;
      for (const b of el.trailGroup.querySelectorAll('button')) {
        b.classList.toggle('active', Number(b.dataset.trail) === S.trailDays);
      }
    }
    const campId = params.get('campaign');
    if (campId) {
      const hit = S.campaigns.find((c) => c.id === campId);
      if (hit) {
        S.activeCampaignId = hit.id;
        engine.fitBbox(expandBboxForContext(hit.bbox));
        S.dayOffset = dateToOffset(hit.from_date);
      }
    }
    if (params.get('date')) {
      S.dayOffset = dateToOffset(params.get('date'));
    }
    if (params.get('edit') === '1' && editor) {
      S.editMode = true;
      editor.setEnabled(true);
    }

    renderAll();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
