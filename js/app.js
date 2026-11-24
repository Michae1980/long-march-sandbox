/* Long March Sandbox — Application Controller (MIT) */
(function () {
  'use strict';

  const START_DATE = '1934-10-10';
  const END_DATE = '1936-10-22';
  const START_MS = new Date(`${START_DATE}T00:00:00Z`).getTime();
  const TOTAL_DAYS = Math.round((new Date(`${END_DATE}T00:00:00Z`).getTime() - START_MS) / 86400000);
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
  const MAJOR_ACTIVITIES = new Set(['battle', 'meeting', 'crossing', 'join', 'mountain', 'grassland']);
  const ACT_LABELS = {
    march: '常规行军',
    forced_march: '昼夜急行军',
    crossing: '江河抢渡',
    battle: '重大战斗',
    mountain: '翻越雪山',
    grassland: '穿越草地',
    meeting: '重要会议',
    rest: '休整整编',
    join: '胜利会师',
    blocking: '阻击掩护',
    pursuit: '追剿堵截',
  };

  // Curated classical poetry & historical excerpts for iconic Long March landmarks
  const LANDMARK_QUOTES = [
    { key: '娄山关', text: '雄关漫道真如铁，而今迈步从头越。从头越，苍山如海，残阳如血。', cite: '毛泽东《忆秦娥·娄山关》（1935年2月）' },
    { key: '金沙江', text: '金沙水拍云崖暖，大渡桥横铁索寒。', cite: '毛泽东《七律·长征》（1935年10月）' },
    { key: '泸定', text: '金沙水拍云崖暖，大渡桥横铁索寒。', cite: '毛泽东《七律·长征》（1935年10月）' },
    { key: '夹金山', text: '更喜岷山千里雪，三军过后尽开颜。', cite: '毛泽东《七律·长征》（1935年10月）' },
    { key: '吴起镇', text: '山高路远坑深，大军纵横驰奔。谁敢横刀立马？唯我彭大将军！', cite: '毛泽东赠彭德怀诗（1935年10月吴起镇切尾巴战斗）' },
    { key: '遵义会议', text: '这次会议在极端危急的历史关头，挽救了党，挽救了红军，挽救了中国革命。', cite: '《中国共产党历史》第一卷' },
    { key: '将台堡', text: '红军三大主力在会宁、将台堡胜利会师，宣告二万五千里长征圆满结束。', cite: '《中国工农红军长征史》' },
  ];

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
    showDeepOverlay: false,  // optional deep-campaign overlays (default OFF)
    showVideoRef: false,     // optional external YouTube reference layer (default OFF)
    armies: { 'red-1': true, 'red-2': true, 'red-4': true, 'red-25': true },
    highlightUnitId: null,
    sideCollapsed: false,
    chronicleScope: 'stage', // 'stage' | 'all'
    chartMode: 'elev',       // 'elev' | 'strength'
    tour: null,              // { unitId, index } | null
    playing: false,
    speedDaysPerSec: 3,
    unitsById: new Map(),
    tracks: [],
    barriers: [],
    rivers: [],
    campaigns: [],
    overlays: null,
    overlaysLoading: false,
    videoRefMeta: null,
    videoRefs: [],
    majorEvents: [],
    chronicleItems: [],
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

  function pointInRing(x, y, ring) {
    let inside = false;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i, i += 1) {
      const xi = ring[i][0];
      const yi = ring[i][1];
      const xj = ring[j][0];
      const yj = ring[j][1];
      const intersect = ((yi > y) !== (yj > y)) && (x < ((xj - xi) * (y - yi)) / ((yj - yi) || 1e-12) + xi);
      if (intersect) inside = !inside;
    }
    return inside;
  }

  function locateModernAdmin(lon, lat) {
    if (!Number.isFinite(lon) || !Number.isFinite(lat)) return null;
    let prov = null;
    for (const p of S.admin.provinces || []) {
      const b = p.b;
      if (lon < b[0] || lon > b[2] || lat < b[1] || lat > b[3]) continue;
      if (p.r.some((ring) => pointInRing(lon, lat, ring))) {
        prov = p.n;
        break;
      }
    }
    let county = null;
    for (const c of S.admin.counties || []) {
      const b = c.b;
      if (lon < b[0] || lon > b[2] || lat < b[1] || lat > b[3]) continue;
      if (c.r.some((ring) => pointInRing(lon, lat, ring))) {
        county = c.n;
        break;
      }
    }
    if (!prov && !county) return null;
    return [prov, county].filter(Boolean).join(' · ');
  }

  function findQuote(place) {
    if (!place) return null;
    return LANDMARK_QUOTES.find((q) => place.includes(q.key)) || null;
  }

  function matchVideoRefs(camp, placeText) {
    if (!S.showVideoRef || !S.videoRefs.length) return [];
    const hits = [];
    const text = String(placeText || '');
    if (text) {
      for (const v of S.videoRefs) {
        if (Array.isArray(v.keywords) && v.keywords.some((kw) => text.includes(kw))) {
          hits.push(v);
        }
      }
    }
    if (!hits.length && camp) {
      for (const v of S.videoRefs) {
        if (Array.isArray(v.campaigns) && v.campaigns.includes(camp.id)) hits.push(v);
      }
    }
    return hits.slice(0, 2);
  }

  function videoRefHtml(videos) {
    if (!S.showVideoRef || !videos.length) return '';
    const links = videos.map((v) =>
      `<a class="vref-link" href="${esc(v.url)}" target="_blank" rel="noopener noreferrer">▶ 参考视频：${esc(v.title)} ↗</a>`,
    ).join('');
    return `<div class="trace-vref">${links}</div>`;
  }

  function ensureOverlaysLoaded() {
    if (S.overlays || S.overlaysLoading) return;
    S.overlaysLoading = true;
    const files = [
      'data/overlays/red-7-vanguard.json',
      'data/overlays/baozuo-campaign.json',
    ];
    Promise.all(files.map((f) => fetch(f).then((r) => (r.ok ? r.json() : null)).catch(() => null)))
      .then((docs) => {
        S.overlays = docs.filter(Boolean);
        S.overlaysLoading = false;
        scheduleRender();
      })
      .catch(() => {
        S.overlays = [];
        S.overlaysLoading = false;
      });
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

  function closeAllTopMenus() {
    if (el.campaignMenu && el.campaignToggle) {
      el.campaignMenu.classList.add('hidden');
      el.campaignToggle.setAttribute('aria-expanded', 'false');
    }
    if (el.layersPopover && el.layersToggle) {
      el.layersPopover.classList.add('hidden');
      el.layersToggle.setAttribute('aria-expanded', 'false');
    }
    if (el.tourMenu && el.tourToggle) {
      el.tourMenu.classList.add('hidden');
      el.tourToggle.setAttribute('aria-expanded', 'false');
    }
  }

  function setMenuOpen(menuEl, toggleEl, open) {
    closeAllTopMenus();
    if (open && menuEl && toggleEl) {
      menuEl.classList.remove('hidden');
      toggleEl.setAttribute('aria-expanded', 'true');
    }
  }

  function focusLonLat(lon, lat, zoom = 7.6) {
    engine.view.lon = lon;
    engine.view.lat = lat;
    engine.view.zoom = Math.max(engine.minZoom, Math.min(engine.maxZoom, zoom));
    scheduleRender();
  }

  function closeTraceCard() {
    if (el.traceCard) el.traceCard.classList.add('hidden');
  }

  function openTraceCard(item) {
    if (!item || !el.traceCard || !el.traceBody) return;
    ensureCountiesLoaded();
    // If tour mode is open, close tour card only if user inspects a different entity
    if (S.tour) exitTour();

    if (item.type === 'river') {
      const r = item.data;
      el.traceKicker.textContent = '水系溯源 · 核心战区河道';
      el.traceBody.innerHTML = `
        <h3>${esc(r.name)}</h3>
        <div class="trace-meta">可信度：${esc(r.confidence)}</div>
        <p>${esc(r.note || '')}</p>
        <div class="trace-src">来源：${esc(r.source)}</div>`;
      el.traceCard.classList.remove('hidden');
      return;
    }

    if (item.type === 'barrier') {
      const b = item.data;
      const statusText = b.breached ? `已突破（${b.breach_date}）` : '封锁警戒中';
      const modern = b.breach_point ? locateModernAdmin(b.breach_point[0], b.breach_point[1]) : null;
      el.traceKicker.textContent = '动态封锁线 · 突破考据';
      el.traceBody.innerHTML = `
        <h3>${esc(b.name)}</h3>
        <div class="trace-meta">${esc(statusText)} · 守军：${esc(b.defender)}<br>激活区间：${esc(b.from_date)} 至 ${esc(b.to_date)}</div>
        ${modern ? `<div class="trace-modern">今属：${esc(modern)}</div>` : ''}
        <p>${esc(b.summary)}</p>
        <div class="trace-src">可信度：${esc(b.confidence)} · 来源：${esc(b.source)}</div>`;
      el.traceCard.classList.remove('hidden');
      return;
    }

    const p = item.data;
    const unit = item.unit;
    const actText = ACT_LABELS[p.activity] || p.activity || '行军';
    const elev = p.elev_m != null ? `${p.elev_m} m` : '待采样';
    const strength = Array.isArray(p.strength_est)
      ? `${p.strength_est[0].toLocaleString()}—${p.strength_est[1].toLocaleString()} 人`
      : null;
    const modern = locateModernAdmin(p.lon, p.lat);
    const quote = findQuote(p.place);
    const canTour = ['red-1-hq', 'red-1-corps1', 'red-2', 'red-4', 'red-25'].includes(unit.id);

    el.traceKicker.textContent = `节点溯源 · ${actText}`;
    el.traceBody.innerHTML = `
      <h3>${esc(p.place)}</h3>
      <div class="trace-meta">${esc(unit.name)} · ${esc(p.date)}${p.interpolated ? '（日间推算）' : ''}<br>参考海拔：${esc(elev)}${strength ? ` · 兵力估计：${esc(strength)}` : ''}</div>
      ${modern ? `<div class="trace-modern">现代政区对照：${esc(modern)}</div>` : ''}
      <p>${esc(p.summary)}</p>
      ${quote ? `<blockquote class="trace-quote">${esc(quote.text)}<cite>—— ${esc(quote.cite)}</cite></blockquote>` : ''}
      ${videoRefHtml(matchVideoRefs(findCampaign(p.date), p.place))}
      <div class="trace-src">可信度：${esc(p.confidence)} · 来源：${esc(p.source)}</div>
      ${canTour ? `<div class="trace-actions"><button type="button" class="trace-act-btn" id="traceStartTourBtn">进入 ${esc(unit.short_name || unit.name)} 分路巡礼 ›</button></div>` : ''}`;
    el.traceCard.classList.remove('hidden');

    const startBtn = el.traceBody.querySelector('#traceStartTourBtn');
    if (startBtn) {
      startBtn.addEventListener('click', () => {
        const tr = S.tracks.find((x) => x.unit_id === unit.id);
        const idx = tr ? Math.max(0, tr.points.findIndex((pt) => pt.date === p.date)) : 0;
        startTour(unit.id, idx);
      });
    }
  }

  function startTour(unitId, startIndex = 0) {
    const tr = S.tracks.find((x) => x.unit_id === unitId);
    const unit = S.unitsById.get(unitId);
    if (!tr || !unit || !tr.points.length) return;
    closeTraceCard();
    closeAllTopMenus();
    S.tour = { unitId, index: Math.max(0, Math.min(tr.points.length - 1, startIndex)) };
    S.highlightUnitId = unitId;
    // Show full trail during route tour for spatial continuity
    S.trailDays = 0;
    for (const b of el.trailGroup.querySelectorAll('button')) {
      b.classList.toggle('active', Number(b.dataset.trail) === 0);
    }
    syncTourStop(true);
  }

  function exitTour() {
    if (!S.tour) return;
    S.tour = null;
    S.highlightUnitId = null;
    if (el.tourCard) el.tourCard.classList.add('hidden');
    for (const btn of el.tourMenu.querySelectorAll('button')) btn.classList.remove('active');
    scheduleRender();
  }

  function syncTourStop(panToStop = true) {
    if (!S.tour) return;
    const tr = S.tracks.find((x) => x.unit_id === S.tour.unitId);
    const unit = S.unitsById.get(S.tour.unitId);
    if (!tr || !unit) { exitTour(); return; }
    const idx = Math.max(0, Math.min(tr.points.length - 1, S.tour.index));
    S.tour.index = idx;
    const pt = tr.points[idx];

    for (const btn of el.tourMenu.querySelectorAll('button')) {
      btn.classList.toggle('active', btn.dataset.tour === S.tour.unitId);
    }

    el.tourTitle.textContent = `${unit.short_name || unit.name} · 巡礼`;
    el.tourStepBadge.textContent = `${idx + 1} / ${tr.points.length}`;
    const modern = locateModernAdmin(pt.lon, pt.lat);
    const quote = findQuote(pt.place);
    const actText = ACT_LABELS[pt.activity] || pt.activity;
    el.tourStopBody.innerHTML = `
      <h4>${idx + 1}. ${esc(pt.place)}</h4>
      <div class="trace-meta">${esc(pt.date)} · ${esc(actText)} · 海拔 ${pt.elev_m != null ? `${pt.elev_m} m` : '—'}</div>
      ${modern ? `<div class="trace-modern">今属：${esc(modern)}</div>` : ''}
      <p>${esc(pt.summary)}</p>
      ${quote ? `<blockquote class="trace-quote">${esc(quote.text)}<cite>—— ${esc(quote.cite)}</cite></blockquote>` : ''}
      ${videoRefHtml(matchVideoRefs(findCampaign(pt.date), pt.place))}`;
    el.tourPrevBtn.disabled = idx <= 0;
    el.tourNextBtn.disabled = idx >= tr.points.length - 1;
    el.tourCard.classList.remove('hidden');

    S.dayOffset = dateToOffset(pt.date);
    if (panToStop) {
      focusLonLat(pt.lon, pt.lat, Math.max(engine.view.zoom, 7.2));
    } else {
      scheduleRender();
    }
    updateUrl();
  }

  function fitTourOverview() {
    if (!S.tour) return;
    const tr = S.tracks.find((x) => x.unit_id === S.tour.unitId);
    if (!tr || !tr.points.length) return;
    let minLon = 999; let minLat = 999; let maxLon = -999; let maxLat = -999;
    for (const p of tr.points) {
      minLon = Math.min(minLon, p.lon);
      minLat = Math.min(minLat, p.lat);
      maxLon = Math.max(maxLon, p.lon);
      maxLat = Math.max(maxLat, p.lat);
    }
    engine.fitBbox([minLon - 1.2, minLat - 1.0, maxLon + 1.2, maxLat + 1.0]);
    scheduleRender();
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
        if (!S.tour) {
          S.highlightUnitId = u.id;
          scheduleRender();
        }
      });
      chip.addEventListener('mouseleave', () => {
        if (!S.tour && S.highlightUnitId === u.id) {
          S.highlightUnitId = null;
          scheduleRender();
        }
      });
      chip.addEventListener('click', () => {
        focusLonLat(lp.current.lon, lp.current.lat, Math.max(engine.view.zoom, 7.2));
        openTraceCard({ type: 'point', unit: u, data: lp.current });
      });
      frag.appendChild(chip);
    }
    el.legendUnits.appendChild(frag);

    if (el.legendVideoRef) {
      if (!S.showVideoRef || !S.videoRefs.length) {
        el.legendVideoRef.classList.add('hidden');
        el.legendVideoRef.replaceChildren();
      } else {
        const matched = matchVideoRefs(camp, '');
        const plUrl = S.videoRefMeta?.playlist_url || 'https://www.youtube.com/@WarfareontheSandbox';
        const chName = S.videoRefMeta?.channel || '沙盘上的战争';
        el.legendVideoRef.innerHTML = `
          <div class="vref-head"><span>外部参考 · ${esc(chName)}</span><a href="${esc(plUrl)}" target="_blank" rel="noopener noreferrer">全系列 ↗</a></div>
          ${matched.map((v) => `<a class="vref-link" href="${esc(v.url)}" target="_blank" rel="noopener noreferrer">▶ ${esc(v.title)} ↗</a>`).join('')}`;
        el.legendVideoRef.classList.remove('hidden');
      }
    }
  }

  function renderChronicleStream(currentDate, camp) {
    if (!el.chronicleList) return;
    const list = S.chronicleScope === 'stage' && camp
      ? S.chronicleItems.filter((it) => it.date >= camp.from_date && it.date <= camp.to_date)
      : S.chronicleItems;

    // Pick the most recent event on or before currentDate to highlight
    let activeKey = null;
    for (const it of list) {
      if (it.date <= currentDate) activeKey = it.key;
    }
    if (!activeKey && list.length) activeKey = list[0].key;

    el.chronicleList.replaceChildren();
    const frag = document.createDocumentFragment();
    for (const it of list) {
      const li = document.createElement('li');
      li.className = `chronicle-item${it.key === activeKey ? ' is-active' : ''}`;
      li.innerHTML = `<span class="chr-date">${esc(it.date)}</span><div><span class="chr-place">${esc(it.place)}</span><span class="chr-unit">${esc(it.unitShort)} · ${esc(it.actLabel)}</span></div>`;
      li.addEventListener('click', () => {
        setDayOffset(dateToOffset(it.date));
        focusLonLat(it.point.lon, it.point.lat, Math.max(engine.view.zoom, 7.4));
        openTraceCard({ type: 'point', unit: it.unit, data: it.point });
      });
      frag.appendChild(li);
    }
    el.chronicleList.appendChild(frag);
  }

  function updateTimelineUI(currentDate, camp) {
    const pct = Math.max(0, Math.min(100, (S.dayOffset / Math.max(1, TOTAL_DAYS)) * 100));
    if (el.railHandle) el.railHandle.style.left = `${pct}%`;
    if (el.timelineRail) el.timelineRail.setAttribute('aria-valuenow', String(S.dayOffset));
    if (el.railBubble) {
      el.railBubble.textContent = camp ? `${currentDate} · ${camp.name}` : currentDate;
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
    renderChronicleStream(currentDate, camp);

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

    const hqTrackForKm = S.tracks.find((t) => t.unit_id === 'red-1-hq');
    let cumKm = 0;
    if (hqTrackForKm && redMain) {
      const pts = hqTrackForKm.points.filter((p) => p.date <= currentDate);
      for (let i = 1; i < pts.length; i += 1) {
        cumKm += window.LM.haversineKm(pts[i - 1].lon, pts[i - 1].lat, pts[i].lon, pts[i].lat);
      }
      if (pts.length && redMain.current.interpolated) {
        const last = pts[pts.length - 1];
        cumKm += window.LM.haversineKm(last.lon, last.lat, redMain.current.lon, redMain.current.lat);
      }
    }
    const elevText = redMain && redMain.current.elev_m != null ? `${redMain.current.elev_m} m` : '待采样';
    const posText = redMain ? redMain.current.place : '未出发';
    el.sitMetrics.innerHTML = `
      <dt>红军主力</dt><dd>${esc(posText)}</dd>
      <dt>参考海拔</dt><dd>${esc(elevText)}</dd>
      <dt>累计里程</dt><dd>直线约 ${Math.round(cumKm).toLocaleString()} km（折合山地约 ${Math.round(cumKm * 1.65).toLocaleString()} km）</dd>
      <dt>最近追堵</dt><dd>${esc(nearestEnemy)}</dd>`;

    if (!activeBarriers.length) {
      el.sitBarriers.innerHTML = '<li class="empty">当日无激活封锁线</li>';
    } else {
      el.sitBarriers.innerHTML = '';
      for (const b of activeBarriers) {
        const li = document.createElement('li');
        if (b.breached) li.classList.add('breached');
        li.innerHTML = `${esc(b.name)}<span class="badge${b.breached ? ' breached' : ''}">${b.breached ? '已突破' : '封锁中'}</span>`;
        li.addEventListener('click', () => openTraceCard({ type: 'barrier', data: b }));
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
    window.LM.Tactical.renderHydroLabels(el.gHydro, engine, S.rivers, S.showTerrain, openTraceCard);
    const activeBarriers = window.LM.Tactical.renderBarriers(
      el.gBarriers, engine, S.barriers, currentDate, S.showBarriers, openTraceCard,
    );
    window.LM.Tactical.renderManeuvers(el.gManeuvers, engine, S.campaigns, currentDate, S.showManeuvers);
    if (S.showDeepOverlay) ensureOverlaysLoaded();
    window.LM.Tactical.renderDeepOverlays(el.gOverlays, engine, S.overlays, currentDate, S.showDeepOverlay, openTraceCard);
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
      openTraceCard,
    );
    const tourTrack = S.tour ? S.tracks.find((t) => t.unit_id === S.tour.unitId) : null;
    window.LM.Tactical.renderTourOverlay(
      el.gTour, engine, tourTrack, S.tour ? S.tour.index : -1,
      (idx) => {
        if (S.tour) {
          S.tour.index = idx;
          syncTourStop(true);
        }
      },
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
    const jumpCb = (dateStr) => setDayOffset(dateToOffset(dateStr));
    if (S.chartMode === 'strength') {
      window.LM.Tactical.renderStrengthProfile(el.elevChart, hqTrack, START_DATE, END_DATE, currentDate, jumpCb);
    } else {
      window.LM.Tactical.renderElevationProfile(el.elevChart, hqTrack, START_DATE, END_DATE, currentDate, jumpCb);
    }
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
    if (S.tour) p.set('tour', S.tour.unitId);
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
    setTimeout(() => {
      const r = el.mapBox.getBoundingClientRect();
      engine.resize(r.width, r.height);
      scheduleRender();
    }, 200);
  }

  function stepMajorEvent(dir) {
    if (S.tour) {
      S.tour.index += dir;
      syncTourStop(true);
      return;
    }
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
          if (['red-1-hq', 'red-1-corps1', 'red-2', 'red-4', 'red-25'].includes(unit.id)) {
            startTour(unit.id, 0);
            return;
          }
          const first = tr.points[0];
          if (!first) return;
          S.highlightUnitId = unit.id;
          setDayOffset(dateToOffset(first.date));
          focusLonLat(first.lon, first.lat, 6.8);
          openTraceCard({ type: 'point', unit, data: first });
          setTimeout(() => { if (!S.tour) { S.highlightUnitId = null; scheduleRender(); } }, 2500);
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
            openTraceCard({ type: 'point', unit, data: pt });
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
          openTraceCard({ type: 'barrier', data: { ...b, breached: !!b.breach_date } });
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
          openTraceCard({ type: 'river', data: r });
        },
      });
    }
    S.searchIndex = idx;
  }

  function buildChronicleAndTimeline() {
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
        if (widthPct >= 6.5) {
          band.textContent = c.name.replace(/（.*?）/g, '').slice(0, 6);
        }
        el.stageBands.appendChild(band);
      });
    }

    const seenDates = new Set();
    const events = [];
    const chronicles = [];
    const primaryIds = new Set(['red-1-hq', 'red-2', 'red-4', 'red-25']);

    for (const tr of S.tracks) {
      if (!primaryIds.has(tr.unit_id)) continue;
      const unit = S.unitsById.get(tr.unit_id);
      if (!unit) continue;
      for (const pt of tr.points) {
        if (!MAJOR_ACTIVITIES.has(pt.activity) && pt.activity !== 'forced_march') continue;
        chronicles.push({
          key: `${tr.unit_id}:${pt.date}:${pt.place}`,
          date: pt.date,
          place: pt.place,
          unit,
          unitShort: unit.short_name || unit.name,
          actLabel: ACT_LABELS[pt.activity] || pt.activity,
          point: pt,
        });
        if (!seenDates.has(pt.date)) {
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
    }
    chronicles.sort((a, b) => a.date.localeCompare(b.date));
    events.sort((a, b) => a.offset - b.offset);
    S.chronicleItems = chronicles;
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
        currentHits = S.searchIndex.filter((it) =>
          ['湘江战役（第四道封锁线）', '四渡赤水', '贵州遵义（遵义会议）', '四川泸定（飞夺泸定桥）', '四川宝兴—小金（翻越夹金山）', '宁夏西吉将台堡（红军三大主力大会师）'].includes(it.title),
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

    if (el.tourToggle) {
      el.tourToggle.addEventListener('click', (e) => {
        e.stopPropagation();
        setMenuOpen(el.tourMenu, el.tourToggle, el.tourMenu.classList.contains('hidden'));
      });
    }
    if (el.tourMenu) {
      for (const btn of el.tourMenu.querySelectorAll('button[data-tour]')) {
        btn.addEventListener('click', () => startTour(btn.dataset.tour, 0));
      }
    }
    if (el.layersToggle) {
      el.layersToggle.addEventListener('click', (e) => {
        e.stopPropagation();
        setMenuOpen(el.layersPopover, el.layersToggle, el.layersPopover.classList.contains('hidden'));
      });
    }
    if (el.campaignToggle) {
      el.campaignToggle.addEventListener('click', (e) => {
        e.stopPropagation();
        setMenuOpen(el.campaignMenu, el.campaignToggle, el.campaignMenu.classList.contains('hidden'));
      });
    }
    document.addEventListener('click', (e) => {
      if (!e.target.closest('#campaignWidget, #layersWidget, #tourWidget')) closeAllTopMenus();
    });

    if (el.traceCloseBtn) el.traceCloseBtn.addEventListener('click', closeTraceCard);
    if (el.tourExitBtn) el.tourExitBtn.addEventListener('click', exitTour);
    if (el.tourOverviewBtn) el.tourOverviewBtn.addEventListener('click', fitTourOverview);
    if (el.tourPrevBtn) el.tourPrevBtn.addEventListener('click', () => { if (S.tour) { S.tour.index -= 1; syncTourStop(true); } });
    if (el.tourNextBtn) el.tourNextBtn.addEventListener('click', () => { if (S.tour) { S.tour.index += 1; syncTourStop(true); } });

    if (el.chartTabElev && el.chartTabStrength) {
      el.chartTabElev.addEventListener('click', () => {
        S.chartMode = 'elev';
        el.chartTabElev.classList.add('active');
        el.chartTabStrength.classList.remove('active');
        scheduleRender();
      });
      el.chartTabStrength.addEventListener('click', () => {
        S.chartMode = 'strength';
        el.chartTabStrength.classList.add('active');
        el.chartTabElev.classList.remove('active');
        scheduleRender();
      });
    }
    if (el.chrScopeStage && el.chrScopeAll) {
      el.chrScopeStage.addEventListener('click', () => {
        S.chronicleScope = 'stage';
        el.chrScopeStage.classList.add('active');
        el.chrScopeAll.classList.remove('active');
        scheduleRender();
      });
      el.chrScopeAll.addEventListener('click', () => {
        S.chronicleScope = 'all';
        el.chrScopeAll.classList.add('active');
        el.chrScopeStage.classList.remove('active');
        scheduleRender();
      });
    }

    el.mapBox.addEventListener('pointerdown', (e) => {
      if (e.target.closest('.map-search-box, .map-legend, .map-br-dock, .toggle-side-btn, .trace-card, .tour-card, .edit-bar, .edit-popover, #gEditor')) return;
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
      if (e.target.closest('.map-search-box, .map-legend, .trace-card, .tour-card, .edit-bar, .edit-popover')) return;
      e.preventDefault();
      const r = el.mapBox.getBoundingClientRect();
      engine.zoomAt(e.clientX - r.left, e.clientY - r.top, -e.deltaY * 0.0022);
      scheduleRender();
    }, { passive: false });

    el.mapBox.addEventListener('dblclick', (e) => {
      if (e.target.closest('.map-search-box, .map-legend, .map-br-dock, .toggle-side-btn, .trace-card, .tour-card, .edit-bar, .edit-popover, #gEditor')) return;
      const r = el.mapBox.getBoundingClientRect();
      engine.zoomAt(e.clientX - r.left, e.clientY - r.top, 0.85);
      scheduleRender();
    });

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
        else if (k === 'deepOverlay') { S.showDeepOverlay = cb.checked; if (cb.checked) ensureOverlaysLoaded(); }
        else if (k === 'videoRef') S.showVideoRef = cb.checked;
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
        closeAllTopMenus();
        closeTraceCard();
        exitTour();
        return;
      }
      if ((e.key === '/' && !inInput) || ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k')) {
        e.preventDefault();
        el.mapSearchInput.focus();
        return;
      }
      if (inInput) return;
      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        if (S.tour) stepMajorEvent(-1);
        else setDayOffset(S.dayOffset - (e.shiftKey ? 7 : 1));
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        if (S.tour) stepMajorEvent(1);
        else setDayOffset(S.dayOffset + (e.shiftKey ? 7 : 1));
      } else if (e.code === 'Space') {
        e.preventDefault();
        setPlaying(!S.playing);
      }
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
        closeAllTopMenus();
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
      'data/tracks/kmt-huzongnan.json',
    ];
    const [unitsDoc, barriersDoc, hydroDoc, campaignsDoc, provincesDoc, refDoc, ...tracks] = await Promise.all([
      fetch('data/units.json').then((r) => r.json()),
      fetch('data/barriers.json').then((r) => r.json()),
      fetch('data/hydro.json').then((r) => r.json()),
      fetch('data/campaigns.json').then((r) => r.json()),
      fetch('data/admin/provinces.json').then((r) => (r.ok ? r.json() : null)).catch(() => null),
      fetch('data/references.json').then((r) => (r.ok ? r.json() : null)).catch(() => null),
      ...trackFiles.map((f) => fetch(f).then((r) => r.json())),
    ]);
    for (const u of unitsDoc.units || []) S.unitsById.set(u.id, u);
    S.barriers = barriersDoc.barriers || [];
    S.rivers = hydroDoc.rivers || [];
    S.campaigns = campaignsDoc.campaigns || [];
    S.admin.provinces = provincesDoc && Array.isArray(provincesDoc.items) ? provincesDoc.items : [];
    S.videoRefMeta = refDoc || null;
    S.videoRefs = refDoc && Array.isArray(refDoc.videos) ? refDoc.videos : [];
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
    el.gOverlays = $('gOverlays');
    el.gTracks = $('gTracks');
    el.gUnits = $('gUnits');
    el.gTour = $('gTour');
    el.gLabels = $('gLabels');
    el.gEditor = $('gEditor');
    el.tourWidget = $('tourWidget');
    el.tourToggle = $('tourToggle');
    el.tourMenu = $('tourMenu');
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
    el.traceCard = $('traceCard');
    el.traceKicker = $('traceKicker');
    el.traceCloseBtn = $('traceCloseBtn');
    el.traceBody = $('traceBody');
    el.tourCard = $('tourCard');
    el.tourTitle = $('tourTitle');
    el.tourStepBadge = $('tourStepBadge');
    el.tourOverviewBtn = $('tourOverviewBtn');
    el.tourExitBtn = $('tourExitBtn');
    el.tourStopBody = $('tourStopBody');
    el.tourPrevBtn = $('tourPrevBtn');
    el.tourNextBtn = $('tourNextBtn');
    el.legendStageKicker = $('legendStageKicker');
    el.legendStageDates = $('legendStageDates');
    el.legendSummary = $('legendSummary');
    el.legendUnits = $('legendUnits');
    el.legendVideoRef = $('legendVideoRef');
    el.toggleSideBtn = $('toggleSideBtn');
    el.trailGroup = $('trailGroup');
    el.scaleLabel = $('scaleLabel');
    el.scaleLine = $('scaleLine');
    el.tileStatus = $('tileStatus');
    el.sitDate = $('sitDate');
    el.sitCampaign = $('sitCampaign');
    el.sitMetrics = $('sitMetrics');
    el.chartTabElev = $('chartTabElev');
    el.chartTabStrength = $('chartTabStrength');
    el.elevChart = $('elevChart');
    el.sitBarriers = $('sitBarriers');
    el.chrScopeStage = $('chrScopeStage');
    el.chrScopeAll = $('chrScopeAll');
    el.chronicleList = $('chronicleList');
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
      el.chronicleList.innerHTML = `<li class="chronicle-item">数据加载失败：${esc(err.message)}</li>`;
      return;
    }

    buildCampaignMenu();
    buildChronicleAndTimeline();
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
    const tourId = params.get('tour');
    if (tourId) {
      startTour(tourId, 0);
      return;
    }

    renderAll();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
