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

  const MAIN_ROUTES = new Set(['red-1-hq', 'red-4', 'red-2', 'red-25']);
  const ROUTE_CORPS_NOTES = {
    'red-1-hq': '红一方面军主力 · 含红一、红三、红五、红八、红九军团',
    'red-4': '含红四、红九、红三十、红三十一、红三十三军',
    'red-2': '含红二军团、红六军团、红三十二军',
    'red-25': '独立成军 · 先达陕北后合编为红十五军团',
  };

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
    visibleUnits: {
      'red-1-hq': true,
      'red-1-corps1': true,
      'red-1-corps3': true,
      'red-1-corps5': true,
      'red-1-corps9': true,
      'red-4': true,
      'red-2': true,
      'red-25': true,
    },
    panels: {
      search: true,
      keyDossier: true,
      corpsDeploy: true,
      legend: true,
      side: true,
      profile: true,
      barriersPanel: true,
      chronicle: true,
      scaleDock: true,
      statusBar: true,
    },
    highlightUnitId: null,
    sideCollapsed: false,
    deployFaction: 'all',    // 'all' | 'red' | 'kmt'
    chronicleScope: 'stage', // 'stage' | 'all'
    chartMode: 'elev',       // 'elev' | 'strength'
    tour: null,              // { unitId, index } | null
    figureView: null,        // { figureId, index } | null
    dismissedKeyEventId: null,
    playing: false,
    speedDaysPerSec: 3,
    unitsById: new Map(),
    tracks: [],
    barriers: [],
    rivers: [],
    campaigns: [],
    keyEvents: [],
    figures: [],
    figuresById: new Map(),
    overlays: null,
    overlaysLoading: false,
    videoRefMeta: null,
    videoRefs: [],
    majorEvents: [],
    chronicleItems: [],
    searchIndex: [],
    admin: { provinces: [], counties: null, relatedCounties: [], hoverCounty: null, hoverProvince: null, countiesLoading: false },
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

  const PROV_NAME_FIX = {
    'Ningxia Ningxia Hui Autonomous Region': '宁夏回族自治区',
    'Guangzhou Province': '广东省',
  };

  function locateModernAdminDetail(lon, lat) {
    if (!Number.isFinite(lon) || !Number.isFinite(lat)) return { province: null, county: null, label: null };
    let prov = null;
    for (const p of S.admin.provinces || []) {
      const b = p.b;
      if (lon < b[0] || lon > b[2] || lat < b[1] || lat > b[3]) continue;
      if (p.r.some((ring) => pointInRing(lon, lat, ring))) {
        prov = PROV_NAME_FIX[p.n] || p.n;
        break;
      }
    }
    let county = null;
    for (const c of S.admin.counties || []) {
      const b = c.b;
      if (lon < b[0] || lon > b[2] || lat < b[1] || lat > b[3]) continue;
      if (c.r.some((ring) => pointInRing(lon, lat, ring))) {
        county = c;
        break;
      }
    }
    const label = [prov, county ? county.n : null].filter(Boolean).join(' · ') || null;
    return { province: prov, county, label };
  }

  function locateModernAdmin(lon, lat) {
    return locateModernAdminDetail(lon, lat).label;
  }

  function computeRelatedCounties() {
    if (!S.admin.counties || !S.admin.counties.length || !S.tracks.length) return;
    const coords = [];
    for (const tr of S.tracks) {
      const u = S.unitsById.get(tr.unit_id);
      if (u && u.faction !== 'red') continue;
      for (const pt of tr.points || []) coords.push([pt.lon, pt.lat]);
    }
    for (const ev of S.keyEvents || []) coords.push([ev.lon, ev.lat]);
    for (const fig of S.figures || []) {
      for (const m of fig.milestones || []) coords.push([m.lon, m.lat]);
    }
    const related = [];
    for (const c of S.admin.counties) {
      const b = c.b;
      let hit = false;
      for (let i = 0; i < coords.length; i += 1) {
        const lon = coords[i][0];
        const lat = coords[i][1];
        if (lon < b[0] || lon > b[2] || lat < b[1] || lat > b[3]) continue;
        if (c.r.some((ring) => pointInRing(lon, lat, ring))) {
          hit = true;
          break;
        }
      }
      c._lm = hit;
      if (hit) related.push(c);
    }
    S.admin.relatedCounties = related;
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
        computeRelatedCounties();
        scheduleRender();
      })
      .catch(() => {
        S.admin.counties = [];
        S.admin.relatedCounties = [];
        S.admin.countiesLoading = false;
      });
  }

  function findCampaign(dateStr) {
    return S.campaigns.find((c) => dateStr >= c.from_date && dateStr <= c.to_date) || null;
  }

  function closeAllTopMenus() {
    const pairs = [
      [el.campaignMenu, el.campaignToggle],
      [el.layersPopover, el.layersToggle],
      [el.corpsPopover, el.corpsToggle],
      [el.panelsPopover, el.panelsToggle],
      [el.tourMenu, el.tourToggle],
      [el.figuresMenu, el.figuresToggle],
    ];
    for (const [menu, toggle] of pairs) {
      if (menu && toggle) {
        menu.classList.add('hidden');
        toggle.setAttribute('aria-expanded', 'false');
      }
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

  function resolveCommander(unit, dateStr) {
    if (!unit) return '';
    if (Array.isArray(unit.command_periods) && unit.command_periods.length && dateStr) {
      const hit = unit.command_periods.find((cp) => dateStr >= cp.from_date && dateStr <= cp.to_date);
      if (hit && hit.commander) return hit.commander;
      if (dateStr < unit.command_periods[0].from_date) return unit.command_periods[0].commander || unit.commander || '';
      const last = unit.command_periods[unit.command_periods.length - 1];
      if (dateStr > last.to_date) return last.commander || unit.commander || '';
    }
    return unit.commander || '';
  }

  function isOverlayDrawerViewport() {
    return window.innerWidth <= 960;
  }

  function isPhoneViewport() {
    return window.innerWidth <= 768;
  }

  function openTraceCard(item) {
    if (!item || !el.traceCard || !el.traceBody) return;
    ensureCountiesLoaded();
    if (S.tour) exitTour();
    if (S.figureView) exitFigureView();
    if (isOverlayDrawerViewport() && !S.sideCollapsed) setSideCollapsed(true);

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
    const isMainRoute = MAIN_ROUTES.has(unit.id);
    const isCorps = unit.faction === 'red' && !isMainRoute;
    const routeNote = ROUTE_CORPS_NOTES[unit.id] || '';
    const rolePrefix = isMainRoute ? '主线' : (isCorps ? '军团（属中央纵队主线）' : '追堵敌军');

    const activeCmd = resolveCommander(unit, p.date);
    el.traceKicker.textContent = `节点溯源 · ${actText}`;
    el.traceBody.innerHTML = `
      <h3>${esc(p.place)}</h3>
      <div class="trace-meta">${esc(rolePrefix)}：${esc(unit.name)} · ${esc(p.date)}${p.interpolated ? '（日间推算）' : ''}${activeCmd ? `<br>当时主要将领：${esc(activeCmd)}` : ''}${routeNote ? `<br>${esc(routeNote)}` : ''}<br>参考海拔：${esc(elev)}${strength ? ` · 兵力估计：${esc(strength)}` : ''}</div>
      ${modern ? `<div class="trace-modern">现代政区对照：${esc(modern)}</div>` : ''}
      <p>${esc(p.summary)}</p>
      ${quote ? `<blockquote class="trace-quote">${esc(quote.text)}<cite>—— ${esc(quote.cite)}</cite></blockquote>` : ''}
      ${videoRefHtml(matchVideoRefs(findCampaign(p.date), p.place))}
      <div class="trace-src">可信度：${esc(p.confidence)} · 来源：${esc(p.source)}</div>
      ${isMainRoute ? `<div class="trace-actions"><button type="button" class="trace-act-btn" id="traceStartTourBtn">逐节点推演 ${esc(unit.short_name || unit.name)} 行军 ›</button></div>` : ''}`;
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
    if (S.figureView) exitFigureView();
    if (isOverlayDrawerViewport() && !S.sideCollapsed) setSideCollapsed(true);
    closeAllTopMenus();
    S.tour = { unitId, index: Math.max(0, Math.min(tr.points.length - 1, startIndex)) };
    S.highlightUnitId = unitId;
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
    updateUrl();
  }

  function startFigureView(figureId, startIndex = 0) {
    const fig = S.figuresById.get(figureId);
    if (!fig || !fig.milestones || !fig.milestones.length) return;
    closeTraceCard();
    if (S.tour) exitTour();
    if (isOverlayDrawerViewport() && !S.sideCollapsed) setSideCollapsed(true);
    closeAllTopMenus();
    S.figureView = { figureId, index: Math.max(0, Math.min(fig.milestones.length - 1, startIndex)) };
    S.highlightUnitId = fig.route_id || null;
    S.trailDays = 0;
    for (const b of el.trailGroup.querySelectorAll('button')) {
      b.classList.toggle('active', Number(b.dataset.trail) === 0);
    }
    syncFigureMilestone(true);
  }

  function exitFigureView() {
    if (!S.figureView) return;
    S.figureView = null;
    S.highlightUnitId = null;
    if (el.figureCard) el.figureCard.classList.add('hidden');
    if (el.figuresMenu) {
      for (const btn of el.figuresMenu.querySelectorAll('button')) btn.classList.remove('active');
    }
    scheduleRender();
    updateUrl();
  }

  function syncFigureMilestone(panToStop = true) {
    if (!S.figureView) return;
    const fig = S.figuresById.get(S.figureView.figureId);
    if (!fig || !fig.milestones.length) { exitFigureView(); return; }
    const idx = Math.max(0, Math.min(fig.milestones.length - 1, S.figureView.index));
    S.figureView.index = idx;
    const m = fig.milestones[idx];

    if (el.figuresMenu) {
      for (const btn of el.figuresMenu.querySelectorAll('button')) {
        btn.classList.toggle('active', btn.dataset.figure === S.figureView.figureId);
      }
    }
    el.figureTitle.textContent = `${fig.name} · 人物视角`;
    el.figureStepBadge.textContent = `${idx + 1} / ${fig.milestones.length}`;
    el.figureMeta.textContent = `${fig.role} · 主线：${fig.route_label} · 部队：${fig.corps_label}（${fig.span}）`;
    el.figureBio.textContent = fig.bio;
    const modern = locateModernAdmin(m.lon, m.lat);
    el.figureStopBody.innerHTML = `
      <h4>${idx + 1}. ${esc(m.title)}</h4>
      <div class="trace-meta">${esc(m.date)} · ${esc(m.place)}</div>
      ${modern ? `<div class="trace-modern">今属：${esc(modern)}</div>` : ''}
      <p>${esc(m.action)}</p>
      ${m.decision_or_role ? `<div class="figure-decision"><strong>关键抉择 / 职责：</strong>${esc(m.decision_or_role)}</div>` : ''}
      <div class="trace-src">来源：${esc(m.source)}</div>`;
    el.figurePrevBtn.disabled = idx <= 0;
    el.figureNextBtn.disabled = idx >= fig.milestones.length - 1;
    el.figureCard.classList.remove('hidden');

    S.dayOffset = dateToOffset(m.date);
    if (panToStop) {
      focusLonLat(m.lon, m.lat, Math.max(engine.view.zoom, 7.0));
    } else {
      scheduleRender();
    }
    updateUrl();
  }

  function fitFigureOverview() {
    if (!S.figureView) return;
    const fig = S.figuresById.get(S.figureView.figureId);
    if (!fig || !fig.milestones.length) return;
    let minLon = 999; let minLat = 999; let maxLon = -999; let maxLat = -999;
    for (const m of fig.milestones) {
      minLon = Math.min(minLon, m.lon);
      minLat = Math.min(minLat, m.lat);
      maxLon = Math.max(maxLon, m.lon);
      maxLat = Math.max(maxLat, m.lat);
    }
    engine.fitBbox([minLon - 1.5, minLat - 1.2, maxLon + 1.5, maxLat + 1.2]);
    scheduleRender();
  }

  function setKeyDossierCollapsed(collapsed) {
    if (!el.keyDossierCard) return;
    el.keyDossierCard.classList.toggle('is-collapsed', !!collapsed);
    if (el.kdToggleBtn) {
      el.kdToggleBtn.textContent = collapsed ? '展开' : '收起';
      el.kdToggleBtn.setAttribute('aria-expanded', collapsed ? 'false' : 'true');
    }
  }

  function renderKeyDossier(currentDate) {
    if (!el.keyDossierCard || !el.kdBody) return;
    if (!S.panels.keyDossier || !S.keyEvents.length) {
      el.keyDossierCard.classList.add('hidden');
      return;
    }
    const matches = S.keyEvents.filter((ev) => currentDate >= ev.from_date && currentDate <= ev.to_date);
    if (!matches.length) {
      S.dismissedKeyEventId = null;
      el.keyDossierCard.classList.add('hidden');
      return;
    }
    let chosen = matches[0];
    if (matches.length > 1) {
      const preferredRoute = S.tour?.unitId || (S.figureView ? S.figuresById.get(S.figureView.figureId)?.route_id : null);
      if (preferredRoute) {
        const hit = matches.find((ev) => ev.route_id === preferredRoute);
        if (hit) chosen = hit;
      }
    }
    if (S.dismissedKeyEventId === chosen.id) {
      el.keyDossierCard.classList.add('hidden');
      return;
    }
    const isNewEvent = el.keyDossierCard.dataset.eventId !== chosen.id;
    el.keyDossierCard.dataset.eventId = chosen.id;
    if (el.kdTag) el.kdTag.textContent = chosen.tag;
    if (el.kdMiniTitle) el.kdMiniTitle.textContent = chosen.title;
    if (isPhoneViewport() && isNewEvent) {
      setKeyDossierCollapsed(true);
    }
    const figs = (chosen.figure_ids || []).map((fid) => S.figuresById.get(fid)).filter(Boolean);
    el.kdBody.innerHTML = `
      <h4>${esc(chosen.title)}</h4>
      <div class="kd-meta">${esc(chosen.date)} · ${esc(chosen.place)}<br>主线：${esc(chosen.route_label)} · 参战/关联：${esc(chosen.corps_involved)}</div>
      <p class="kd-block"><strong>危局背景：</strong>${esc(chosen.background)}</p>
      <p class="kd-block"><strong>关键任务与决策：</strong>${esc(chosen.decision_or_mission)}</p>
      <p class="kd-block"><strong>结果与影响：</strong>${esc(chosen.outcome)}</p>
      ${figs.length ? `<div class="kd-figures"><span>关联人物：</span>${figs.map((f) => `<button type="button" class="kd-fig-chip" data-open-figure="${esc(f.id)}">${esc(f.name)}</button>`).join('')}</div>` : ''}
      <div class="trace-src">可信度：${esc(chosen.confidence)} · 来源：${esc(chosen.source)}</div>`;
    for (const btn of el.kdBody.querySelectorAll('button[data-open-figure]')) {
      btn.addEventListener('click', () => startFigureView(btn.dataset.openFigure, 0));
    }
    el.keyDossierCard.classList.remove('hidden');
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

    el.tourTitle.textContent = `${unit.short_name || unit.name} · 逐程行军`;
    el.tourStepBadge.textContent = `${idx + 1} / ${tr.points.length}`;
    if (el.tourRouteNote) {
      const activeCmd = resolveCommander(unit, pt.date);
      const parts = [ROUTE_CORPS_NOTES[unit.id], activeCmd ? `当时指挥：${activeCmd}` : ''].filter(Boolean);
      const note = parts.join(' · ');
      el.tourRouteNote.textContent = note;
      el.tourRouteNote.classList.toggle('hidden', !note);
    }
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
    const groups = [
      { label: '主线', items: livePositions.filter((lp) => MAIN_ROUTES.has(lp.unit.id)) },
      { label: '军团', items: livePositions.filter((lp) => lp.unit.faction === 'red' && !MAIN_ROUTES.has(lp.unit.id)) },
      { label: '敌军', items: livePositions.filter((lp) => lp.unit.faction === 'kmt') },
    ];
    const frag = document.createDocumentFragment();
    for (const grp of groups) {
      if (!grp.items.length) continue;
      const row = document.createElement('div');
      row.className = 'legend-group';
      const tag = document.createElement('span');
      tag.className = 'legend-group-tag';
      tag.textContent = grp.label;
      const chipsWrap = document.createElement('div');
      chipsWrap.className = 'legend-group-chips';

      for (const lp of grp.items) {
        const u = lp.unit;
        const note = ROUTE_CORPS_NOTES[u.id] ? `（${ROUTE_CORPS_NOTES[u.id]}）` : '';
        const isSelected = S.highlightUnitId === u.id;
        const chip = document.createElement('button');
        chip.type = 'button';
        chip.className = `legend-chip${isSelected ? ' is-hl' : ''}`;
        chip.setAttribute('aria-pressed', isSelected ? 'true' : 'false');
        const curCmd = resolveCommander(u, offsetToDate(S.dayOffset));
        const cmdNote = curCmd ? ` · 当时将领：${curCmd}` : '';
        chip.title = isSelected
          ? `已选中（再次单击取消）· ${u.name}${cmdNote}${note}`
          : `单击选中并开启动态箭头 · ${u.name}${cmdNote}${note}`;
        const swatch = document.createElement('span');
        swatch.className = `legend-swatch${u.faction === 'kmt' ? ' is-dashed' : ''}`;
        swatch.style.backgroundColor = u.color;
        swatch.style.color = u.color;
        chip.appendChild(swatch);
        chip.appendChild(document.createTextNode(u.short_name || u.name));

        chip.addEventListener('click', () => {
          if (S.highlightUnitId === u.id) {
            S.highlightUnitId = null;
          } else {
            S.highlightUnitId = u.id;
          }
          scheduleRender();
        });
        chipsWrap.appendChild(chip);
      }
      row.appendChild(tag);
      row.appendChild(chipsWrap);
      frag.appendChild(row);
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
    renderKeyDossier(currentDate);
    renderCorpsDeployment(camp, currentDate, livePositions);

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
    const currentCamp = findCampaign(currentDate);
    const stageFromDate = (S.trailDays > 0 && !S.tour && !S.figureView && currentCamp) ? currentCamp.from_date : null;
    if (S.showAdmin) {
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
        stageFromDate,
        visibleUnits: S.visibleUnits,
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
    const activeFigure = S.figureView ? S.figuresById.get(S.figureView.figureId) : null;
    window.LM.Tactical.renderFigureOverlay(
      el.gFigure, engine, activeFigure, S.figureView ? S.figureView.index : -1,
      (idx) => {
        if (S.figureView) {
          S.figureView.index = idx;
          syncFigureMilestone(true);
        }
      },
    );
    if (editor) {
      editor.render({
        currentDate,
        tracks: S.tracks,
        barriers: S.barriers,
        unitsById: S.unitsById,
        opts: { showRed: S.showRed, showKmt: S.showKmt, showBarriers: S.showBarriers, visibleUnits: S.visibleUnits, stageFromDate },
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
    if (S.figureView) p.set('figure', S.figureView.figureId);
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

  const STAGE_CORPS_DEPLOY = {
    'breakout-lines': {
      'red-1-hq': { strength: '军委纵队约 3.2 万（全军 8.6 万）', deploy: '居中随行，统筹突破前三道封锁线' },
      'red-1-corps1': { strength: '约 1.98 万人', deploy: '左翼开路前锋，连破安远、桂东、宜章封锁线' },
      'red-1-corps3': { strength: '约 1.78 万人', deploy: '右翼前锋，掩护主力穿插湘南' },
      'red-1-corps5': { strength: '约 1.2 万人', deploy: '全军后卫，阻击粤赣尾追之敌' },
      'red-1-corps9': { strength: '约 1.15 万人', deploy: '左翼侧翼掩护，配合一军团前出' },
      'red-25': { strength: '约 2,900 人', deploy: '11 月中旬自罗山何家冲西征突围' },
    },
    xiangjiang: {
      'red-1-hq': { strength: '渡江后全军锐减至约 3 万人', deploy: '由界首渡口居中强渡湘江' },
      'red-1-corps1': { strength: '约 1.4 万人', deploy: '北翼觉山铺血战阻击湘军南犯' },
      'red-1-corps3': { strength: '约 1.1 万人', deploy: '南翼光华铺、新圩死守阻击桂军' },
      'red-1-corps5': { strength: '伤亡过半（红 34 师几乎全牺牲）', deploy: '东翼绝命后卫，为主力抢渡赢得时间' },
      'red-1-corps9': { strength: '约 5,000 人', deploy: '侧翼掩护并抢渡湘江' },
      'red-25': { strength: '约 2,900 人', deploy: '豫西独树镇绝境反击，挺进秦岭' },
    },
    zunyi: {
      'red-1-hq': { strength: '全军约 3.7 万人', deploy: '通道转兵、黎平会议后进占遵义召开遵义会议' },
      'red-1-corps1': { strength: '约 1.3 万人', deploy: '强渡乌江回龙场、江界河，前出桐梓警戒川军' },
      'red-1-corps3': { strength: '约 1.0 万人', deploy: '强渡乌江茶山关，掩护遵义西南方向' },
      'red-1-corps5': { strength: '约 5,000 人', deploy: '后卫阻击尾追薛岳、周浑元部' },
      'red-1-corps9': { strength: '约 4,500 人', deploy: '黔北翼侧游击牵制敌军' },
      'red-25': { strength: '约 3,000 人', deploy: '庾家河突围，开辟鄂豫陕游击根据地' },
    },
    chishui: {
      'red-1-hq': { strength: '全军约 3.5 万（扎西整编缩编）', deploy: '新三人团指挥四渡赤水，高度机动穿插调敌' },
      'red-1-corps1': { strength: '约 1.2 万人', deploy: '前锋穿插，协同遵义大捷并准备佯攻贵阳' },
      'red-1-corps3': { strength: '约 9,000 人', deploy: '二渡赤水主攻娄山关、再克遵义歼敌两师八团' },
      'red-1-corps5': { strength: '约 4,500 人', deploy: '殿后阻击川军与中央军合围' },
      'red-1-corps9': { strength: '约 4,000 人', deploy: '留在乌江北岸独立佯动，牵制敌主力' },
      'red-4': { strength: '约 8 万人', deploy: '3 月底强渡嘉陵江，开启西进长征' },
      'red-25': { strength: '约 3,400 人', deploy: '巩固鄂豫陕边，反击国民党“围剿”' },
    },
    'jinsha-river': {
      'red-1-hq': { strength: '全军约 3 万人', deploy: '佯攻贵阳威逼昆明，皎平渡七船九昼夜巧渡金沙江' },
      'red-1-corps1': { strength: '约 1.1 万人', deploy: '东逼贵阳调动滇军，随即西进抢渡龙街/皎平渡' },
      'red-1-corps3': { strength: '约 8,500 人', deploy: '经禄劝北进，紧随主力渡金沙江进逼会理' },
      'red-1-corps5': { strength: '约 4,000 人', deploy: '石板河阻击追敌九昼夜，掩护全军渡江' },
      'red-1-corps9': { strength: '约 4,000 人', deploy: '孤军转战滇东北，由树桔渡口独立渡江归建' },
      'red-4': { strength: '约 8 万人', deploy: '连克江油、北川、茂县，向岷江以西推进' },
      'red-25': { strength: '约 3,700 人', deploy: '鄂豫陕边开展游击战扩大武装' },
    },
    'dadu-luding': {
      'red-1-hq': { strength: '全军约 2.5 万人', deploy: '果断决策夹河而上夺取泸定桥，打开北上通道' },
      'red-1-corps1': { strength: '约 1.0 万人', deploy: '彝海结盟，红一团强渡安顺场，红四团急行 240 里飞夺泸定桥' },
      'red-1-corps3': { strength: '约 7,500 人', deploy: '沿大渡河东岸急进策应，掩护主力过桥' },
      'red-1-corps5': { strength: '约 3,500 人', deploy: '担任全军后卫，阻击川军尾追' },
      'red-1-corps9': { strength: '约 3,500 人', deploy: '侧翼警戒，随主力北进雅安外围' },
      'red-4': { strength: '约 8 万人', deploy: '进占理县、懋功一线，准备迎接中央红军' },
    },
    'snow-mountains': {
      'red-1-hq': { strength: '约 2 万人（与红四方面军会师）', deploy: '翻越夹金山、懋功会师、两河口会议确立北上方针' },
      'red-1-corps1': { strength: '约 8,500 人', deploy: '率先翻越夹金山，在达维与红四方面军先头部队会师' },
      'red-1-corps3': { strength: '约 6,500 人', deploy: '翻越夹金山、梦笔山进抵毛儿盖' },
      'red-1-corps5': { strength: '约 3,000 人', deploy: '会师后编入左路军，担任掩护' },
      'red-1-corps9': { strength: '约 3,000 人', deploy: '会师后编入左路军，进驻松岗一带' },
      'red-4': { strength: '约 8 万人', deploy: '懋功会师后分编左、右路军准备北出草地' },
      'red-25': { strength: '约 3,700 人', deploy: '7 月西进陕甘，主动牵制胡宗南及东北军' },
    },
    grassland: {
      'red-1-hq': { strength: '右路军红一、三军团约 1.2 万人', deploy: '自毛儿盖北出松潘草地，巴西紧急会议坚持北上' },
      'red-1-corps1': { strength: '约 6,000 人', deploy: '右路军开路前锋，冒雨绝粮穿越松潘草地抵班佑' },
      'red-1-corps3': { strength: '约 5,000 人', deploy: '紧随中央穿越草地，掩护巴西党中央安全' },
      'red-4': { strength: '约 7 万人', deploy: '红四、三十军打赢包座战役；左路军阿坝滞留南返' },
      'red-25': { strength: '约 3,400 人', deploy: '泾川四坡村激战（吴焕先牺牲），全速奔赴陕北' },
    },
    'lazikou-wuqi': {
      'red-1-hq': { strength: '陕甘支队约 7,000—8,000 人', deploy: '整编为陕甘支队，哈达铺定策直奔陕北吴起镇会师' },
      'red-1-corps1': { strength: '缩编为第一纵队约 3,800 人', deploy: '红四团夜袭攻克天险腊子口，翻越六盘山直抵吴起镇' },
      'red-1-corps3': { strength: '缩编为第二纵队约 3,200 人', deploy: '彭德怀率部发起吴起镇“切尾巴”战斗击溃追骑' },
      'red-25': { strength: '约 3,400 人', deploy: '9 月 16 日率先抵达延川永坪镇，合编为红十五军团' },
      'red-4': { strength: '约 6 万人', deploy: '南下川康发动绥崇丹懋战役' },
    },
    'red2-red4-west': {
      'red-1-hq': { strength: '东征/西征休整扩军至约 1.5 万', deploy: '巩固陕北根据地，准备西征接应二、四方面军' },
      'red-2': { strength: '约 1.7—1.8 万人', deploy: '桑植突围、乌蒙山大回旋、石鼓抢渡金沙江北上川康' },
      'red-4': { strength: '百丈关后约 4 万人', deploy: '百丈关受挫后退守道孚、炉霍、甘孜休整待命' },
    },
    'huining-jiangtaibao': {
      'red-1-hq': { strength: '约 2 万人（含红十五军团）', deploy: '西征宁夏甘肃，接应红二、四方面军完成大会师' },
      'red-4': { strength: '约 3.3 万人', deploy: '甘孜会师后再度过草地北上，10 月 9 日会宁会师' },
      'red-2': { strength: '约 1.3 万人', deploy: '甘孜正式组编红二方面军，10 月 22 日将台堡会师' },
    },
  };

  function renderCorpsDeployment(camp, currentDate, livePositions) {
    if (!el.corpsDeployList) return;
    if (!S.panels.corpsDeploy || !camp) {
      el.corpsDeployList.replaceChildren();
      if (el.corpsDeployCount) el.corpsDeployCount.textContent = '';
      return;
    }
    const stageMap = STAGE_CORPS_DEPLOY[camp.id] || {};
    const redLive = livePositions.filter((lp) => lp.unit.faction === 'red');
    const kmtLive = livePositions.filter((lp) => lp.unit.faction === 'kmt');
    if (el.corpsDeployCount) {
      el.corpsDeployCount.textContent = `当日活跃：红军 ${redLive.length} 支 · 国军追堵 ${kmtLive.length} 支（单击卡片定位溯源）`;
    }
    const shown = S.deployFaction === 'red' ? redLive : (S.deployFaction === 'kmt' ? kmtLive : [...redLive, ...kmtLive]);
    el.corpsDeployList.replaceChildren();
    if (!shown.length) {
      el.corpsDeployList.innerHTML = '<li class="sit-list empty">当前筛选下无活跃部队</li>';
      return;
    }
    const frag = document.createDocumentFragment();
    for (const lp of shown) {
      const u = lp.unit;
      const isKmt = u.faction === 'kmt';
      const tr = S.tracks.find((x) => x.unit_id === u.id);
      const stagePts = tr ? tr.points.filter((p) => p.date >= camp.from_date && p.date <= currentDate) : [];
      let stageKm = 0;
      for (let i = 1; i < stagePts.length; i += 1) {
        stageKm += window.LM.haversineKm(stagePts[i - 1].lon, stagePts[i - 1].lat, stagePts[i].lon, stagePts[i].lat);
      }
      if (stagePts.length && lp.current.interpolated) {
        const last = stagePts[stagePts.length - 1];
        stageKm += window.LM.haversineKm(last.lon, last.lat, lp.current.lon, lp.current.lat);
      }
      const info = stageMap[u.id] || {};
      const fmtRange = (arr) => {
        const lo = arr[0] >= 10000 ? `${(arr[0] / 10000).toFixed(arr[0] % 10000 === 0 ? 0 : 1)}万` : arr[0].toLocaleString();
        const hi = arr[1] >= 10000 ? `${(arr[1] / 10000).toFixed(arr[1] % 10000 === 0 ? 0 : 1)}万` : arr[1].toLocaleString();
        return `约 ${lo}—${hi} 人`;
      };
      const strengthText = info.strength
        || (Array.isArray(lp.current.strength_est)
          ? fmtRange(lp.current.strength_est)
          : (Array.isArray(u.initial_strength) ? fmtRange(u.initial_strength) : '兵力待补'));
      const deployText = info.deploy || lp.current.summary || '按本阶段战局机动部署';
      const routeTag = isKmt ? '国军追堵' : (u.parent_id ? '属中央纵队' : '红军主线');
      const kmText = stageKm > 0 ? `本阶段已行约 ${Math.round(stageKm)} km` : '本阶段布防/起始位置';
      const li = document.createElement('li');
      li.className = `deploy-item${isKmt ? ' is-kmt' : ''}`;
      li.style.borderLeftColor = u.color;
      const activeCmd = resolveCommander(u, currentDate);
      li.innerHTML = `
        <div class="deploy-item-head">
          <span class="deploy-name">${esc(u.short_name || u.name)} <small style="font-weight:400;color:var(--ink-3);">· ${routeTag}</small></span>
          <span class="deploy-strength">${esc(strengthText)}</span>
        </div>
        ${activeCmd ? `<div class="deploy-cmd"><span>当时将领：</span>${esc(activeCmd)}</div>` : ''}
        <p class="deploy-role">${esc(deployText)}</p>
        <div class="deploy-march">当前：${esc(lp.current.place)} · ${esc(kmText)}</div>`;
      li.addEventListener('click', () => {
        S.highlightUnitId = u.id;
        focusLonLat(lp.current.lon, lp.current.lat, Math.max(engine.view.zoom, 7.2));
        openTraceCard({ type: 'point', unit: u, data: lp.current });
      });
      frag.appendChild(li);
    }
    el.corpsDeployList.appendChild(frag);
  }

  function applyPanelVisibility() {
    if (el.mapSearchBox) el.mapSearchBox.classList.toggle('hidden', !S.panels.search);
    if (el.mapLegend) el.mapLegend.classList.toggle('hidden', !S.panels.legend);
    if (el.panelCorpsDeploySec) el.panelCorpsDeploySec.classList.toggle('hidden', !S.panels.corpsDeploy);
    if (el.panelProfileSec) el.panelProfileSec.classList.toggle('hidden', !S.panels.profile);
    if (el.panelBarriersSec) el.panelBarriersSec.classList.toggle('hidden', !S.panels.barriersPanel);
    if (el.panelChronicleSec) el.panelChronicleSec.classList.toggle('hidden', !S.panels.chronicle);
    if (el.mapBrDock) el.mapBrDock.classList.toggle('hidden', !S.panels.scaleDock);
    if (el.tileStatus) el.tileStatus.classList.toggle('hidden', !S.panels.statusBar);
    if (S.panels.keyDossier) S.dismissedKeyEventId = null;
    renderKeyDossier(offsetToDate(S.dayOffset));
    for (const cb of document.querySelectorAll('#panelsPopover input[data-panel]')) {
      const key = cb.dataset.panel;
      if (key in S.panels) cb.checked = !!S.panels[key];
    }
  }

  function syncDrawerBackdrop() {
    if (!el.drawerBackdrop) return;
    const show = !S.sideCollapsed && isOverlayDrawerViewport();
    el.drawerBackdrop.classList.toggle('hidden', !show);
  }

  function setSideCollapsed(collapsed) {
    S.sideCollapsed = !!collapsed;
    S.panels.side = !S.sideCollapsed;
    document.body.classList.toggle('side-collapsed', S.sideCollapsed);
    if (!S.sideCollapsed && isOverlayDrawerViewport()) {
      closeAllTopMenus();
    }
    if (el.toggleSideBtn) {
      el.toggleSideBtn.setAttribute('aria-expanded', S.sideCollapsed ? 'false' : 'true');
      el.toggleSideBtn.querySelector('.ts-arrow').textContent = S.sideCollapsed ? '‹' : '›';
      el.toggleSideBtn.querySelector('.ts-label').textContent = S.sideCollapsed ? '态势' : '全图';
    }
    if (el.mobileSideBtn) {
      el.mobileSideBtn.setAttribute('aria-expanded', S.sideCollapsed ? 'false' : 'true');
      el.mobileSideBtn.classList.toggle('is-open', !S.sideCollapsed);
    }
    syncDrawerBackdrop();
    const sideCb = document.querySelector('#panelsPopover input[data-panel="side"]');
    if (sideCb) sideCb.checked = S.panels.side;
    setTimeout(() => {
      const r = el.mapBox.getBoundingClientRect();
      engine.resize(r.width, r.height);
      scheduleRender();
    }, 220);
  }

  function stepMajorEvent(dir) {
    if (S.tour) {
      S.tour.index += dir;
      syncTourStop(true);
      return;
    }
    if (S.figureView) {
      S.figureView.index += dir;
      syncFigureMilestone(true);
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
      const isMainRoute = MAIN_ROUTES.has(unit.id);
      const unitKind = isMainRoute ? '主线' : (unit.faction === 'red' ? '军团' : '敌军');
      idx.push({
        kind: unitKind,
        title: unit.name,
        meta: unit.short_name || '',
        keywords: `${unit.name} ${unit.short_name || ''} ${unit.commander || ''} ${(unit.command_periods || []).map((cp) => cp.commander).join(' ')} ${ROUTE_CORPS_NOTES[unit.id] || ''}`.toLowerCase(),
        action: () => {
          if (isMainRoute) {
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
    for (const fig of S.figures) {
      idx.push({
        kind: '人物',
        title: fig.name,
        meta: fig.corps_label,
        keywords: `${fig.name} ${fig.role} ${fig.route_label} ${fig.corps_label} ${fig.bio}`.toLowerCase(),
        action: () => startFigureView(fig.id, 0),
      });
    }
    for (const ev of S.keyEvents) {
      idx.push({
        kind: '关键节点',
        title: ev.title,
        meta: ev.date,
        keywords: `${ev.title} ${ev.tag} ${ev.place} ${ev.corps_involved} ${ev.decision_or_mission}`.toLowerCase(),
        action: () => {
          S.panels.keyDossier = true;
          S.dismissedKeyEventId = null;
          setDayOffset(dateToOffset(ev.date));
          focusLonLat(ev.lon, ev.lat, 7.6);
          applyPanelVisibility();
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
    if (el.figuresToggle) {
      el.figuresToggle.addEventListener('click', (e) => {
        e.stopPropagation();
        setMenuOpen(el.figuresMenu, el.figuresToggle, el.figuresMenu.classList.contains('hidden'));
      });
    }
    if (el.layersToggle) {
      el.layersToggle.addEventListener('click', (e) => {
        e.stopPropagation();
        setMenuOpen(el.layersPopover, el.layersToggle, el.layersPopover.classList.contains('hidden'));
      });
    }
    if (el.corpsToggle) {
      el.corpsToggle.addEventListener('click', (e) => {
        e.stopPropagation();
        setMenuOpen(el.corpsPopover, el.corpsToggle, el.corpsPopover.classList.contains('hidden'));
      });
    }
    if (el.panelsToggle) {
      el.panelsToggle.addEventListener('click', (e) => {
        e.stopPropagation();
        setMenuOpen(el.panelsPopover, el.panelsToggle, el.panelsPopover.classList.contains('hidden'));
      });
    }
    if (el.campaignToggle) {
      el.campaignToggle.addEventListener('click', (e) => {
        e.stopPropagation();
        setMenuOpen(el.campaignMenu, el.campaignToggle, el.campaignMenu.classList.contains('hidden'));
      });
    }
    document.addEventListener('click', (e) => {
      if (!e.target.closest('#campaignWidget, #layersWidget, #corpsWidget, #panelsWidget, #tourWidget, #figuresWidget')) closeAllTopMenus();
    });

    if (el.traceCloseBtn) el.traceCloseBtn.addEventListener('click', closeTraceCard);
    if (el.tourExitBtn) el.tourExitBtn.addEventListener('click', exitTour);
    if (el.tourOverviewBtn) el.tourOverviewBtn.addEventListener('click', fitTourOverview);
    if (el.tourPrevBtn) el.tourPrevBtn.addEventListener('click', () => { if (S.tour) { S.tour.index -= 1; syncTourStop(true); } });
    if (el.tourNextBtn) el.tourNextBtn.addEventListener('click', () => { if (S.tour) { S.tour.index += 1; syncTourStop(true); } });
    if (el.figureExitBtn) el.figureExitBtn.addEventListener('click', exitFigureView);
    if (el.figureOverviewBtn) el.figureOverviewBtn.addEventListener('click', fitFigureOverview);
    if (el.figurePrevBtn) el.figurePrevBtn.addEventListener('click', () => { if (S.figureView) { S.figureView.index -= 1; syncFigureMilestone(true); } });
    if (el.figureNextBtn) el.figureNextBtn.addEventListener('click', () => { if (S.figureView) { S.figureView.index += 1; syncFigureMilestone(true); } });
    if (el.kdToggleBtn) {
      el.kdToggleBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        const next = !el.keyDossierCard.classList.contains('is-collapsed');
        setKeyDossierCollapsed(next);
      });
    }
    if (el.keyDossierCard) {
      const kdHead = el.keyDossierCard.querySelector('.kd-head');
      if (kdHead) {
        kdHead.addEventListener('click', (e) => {
          if (!isPhoneViewport() || e.target.closest('button')) return;
          if (el.keyDossierCard.classList.contains('is-collapsed')) {
            setKeyDossierCollapsed(false);
          }
        });
      }
    }
    if (el.kdCloseBtn) {
      el.kdCloseBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        S.dismissedKeyEventId = el.keyDossierCard.dataset.eventId || null;
        el.keyDossierCard.classList.add('hidden');
      });
    }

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
    const syncDeployTabs = (mode) => {
      S.deployFaction = mode;
      if (el.deployTabAll) el.deployTabAll.classList.toggle('active', mode === 'all');
      if (el.deployTabRed) el.deployTabRed.classList.toggle('active', mode === 'red');
      if (el.deployTabKmt) el.deployTabKmt.classList.toggle('active', mode === 'kmt');
      scheduleRender();
    };
    if (el.deployTabAll) el.deployTabAll.addEventListener('click', () => syncDeployTabs('all'));
    if (el.deployTabRed) el.deployTabRed.addEventListener('click', () => syncDeployTabs('red'));
    if (el.deployTabKmt) el.deployTabKmt.addEventListener('click', () => syncDeployTabs('kmt'));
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

    const activePointers = new Map();
    let pinchPrevDist = 0;
    let pinchPrevMid = null;

    const computePinch = () => {
      const pts = Array.from(activePointers.values());
      if (pts.length < 2) return null;
      const [a, b] = pts;
      return {
        dist: Math.max(10, Math.hypot(b.x - a.x, b.y - a.y)),
        mid: [(a.x + b.x) / 2, (a.y + b.y) / 2],
      };
    };

    el.mapBox.addEventListener('pointerdown', (e) => {
      if (e.target.closest('.map-search-box, .map-legend, .map-br-dock, .toggle-side-btn, .trace-card, .tour-card, .figure-card, .key-dossier, .edit-bar, .edit-popover, #gEditor')) return;
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (activePointers.size === 1) {
        dragging = true;
        lastX = e.clientX;
        lastY = e.clientY;
        pinchPrevDist = 0;
        pinchPrevMid = null;
        el.mapBox.classList.add('dragging');
      } else if (activePointers.size === 2) {
        dragging = false;
        const p = computePinch();
        pinchPrevDist = p.dist;
        pinchPrevMid = p.mid;
      }
      try { el.mapBox.setPointerCapture(e.pointerId); } catch { /* ignore */ }
    });
    let hoverRaf = null;
    let hoverEvt = null;
    const clearHoverAdmin = () => {
      if (S.admin.hoverCounty || S.admin.hoverProvince) {
        S.admin.hoverCounty = null;
        S.admin.hoverProvince = null;
        window.LM.Tactical.renderAdminCanvas(el.adminCanvas, engine, S.admin, S.showAdmin);
      }
      if (el.hoverAdminHud) el.hoverAdminHud.classList.add('hidden');
    };
    const processHoverAdmin = () => {
      hoverRaf = null;
      if (!hoverEvt || dragging || activePointers.size > 0 || hoverEvt.pointerType === 'touch' || !S.showAdmin) {
        clearHoverAdmin();
        return;
      }
      if (hoverEvt.target && hoverEvt.target.closest('.map-search-box, .map-legend, .map-br-dock, .toggle-side-btn, .trace-card, .tour-card, .figure-card, .key-dossier, .edit-bar, .edit-popover')) {
        clearHoverAdmin();
        return;
      }
      ensureCountiesLoaded();
      const rect = el.mapBox.getBoundingClientRect();
      const [lon, lat] = engine.screenToLonLat(hoverEvt.clientX - rect.left, hoverEvt.clientY - rect.top);
      const hit = locateModernAdminDetail(lon, lat);
      const changed = S.admin.hoverCounty !== hit.county || S.admin.hoverProvince !== hit.province;
      S.admin.hoverCounty = hit.county;
      S.admin.hoverProvince = hit.province;
      if (changed) {
        window.LM.Tactical.renderAdminCanvas(el.adminCanvas, engine, S.admin, S.showAdmin);
      }
      if (el.hoverAdminHud) {
        if (hit.label) {
          const lmBadge = hit.county && hit.county._lm ? '<span class="ha-tag">长征相关</span>' : '';
          el.hoverAdminHud.innerHTML = `<span>今属：${esc(hit.label)}</span>${lmBadge}<span class="ha-coord">${lon.toFixed(2)}°E, ${lat.toFixed(2)}°N</span>`;
          el.hoverAdminHud.classList.remove('hidden');
        } else {
          el.hoverAdminHud.classList.add('hidden');
        }
      }
    };
    el.mapBox.addEventListener('pointermove', (e) => {
      if (activePointers.has(e.pointerId)) {
        activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
        if (activePointers.size >= 2) {
          const p = computePinch();
          if (p && pinchPrevDist > 0 && pinchPrevMid) {
            engine.panBy(p.mid[0] - pinchPrevMid[0], p.mid[1] - pinchPrevMid[1]);
            const deltaZoom = Math.log2(p.dist / pinchPrevDist);
            if (Math.abs(deltaZoom) > 0.002) {
              const r = el.mapBox.getBoundingClientRect();
              engine.zoomAt(p.mid[0] - r.left, p.mid[1] - r.top, deltaZoom);
            }
            pinchPrevDist = p.dist;
            pinchPrevMid = p.mid;
            clearHoverAdmin();
            scheduleRender();
          }
          return;
        }
        if (dragging) {
          engine.panBy(e.clientX - lastX, e.clientY - lastY);
          lastX = e.clientX;
          lastY = e.clientY;
          clearHoverAdmin();
          scheduleRender();
          return;
        }
      }
      if (e.pointerType !== 'touch') {
        hoverEvt = e;
        if (!hoverRaf) hoverRaf = requestAnimationFrame(processHoverAdmin);
      }
    });
    el.mapBox.addEventListener('pointerleave', () => {
      hoverEvt = null;
      clearHoverAdmin();
    });
    const endDrag = (e) => {
      if (e && e.pointerId != null) activePointers.delete(e.pointerId);
      if (activePointers.size === 1) {
        const rem = activePointers.values().next().value;
        dragging = true;
        lastX = rem.x;
        lastY = rem.y;
        pinchPrevDist = 0;
        pinchPrevMid = null;
      } else if (activePointers.size === 0) {
        dragging = false;
        pinchPrevDist = 0;
        pinchPrevMid = null;
        el.mapBox.classList.remove('dragging');
      }
    };
    el.mapBox.addEventListener('pointerup', endDrag);
    el.mapBox.addEventListener('pointercancel', endDrag);

    el.mapBox.addEventListener('wheel', (e) => {
      if (e.target.closest('.map-search-box, .map-legend, .trace-card, .tour-card, .figure-card, .key-dossier, .edit-bar, .edit-popover')) return;
      e.preventDefault();
      const r = el.mapBox.getBoundingClientRect();
      engine.zoomAt(e.clientX - r.left, e.clientY - r.top, -e.deltaY * 0.0022);
      scheduleRender();
    }, { passive: false });

    el.mapBox.addEventListener('dblclick', (e) => {
      if (e.target.closest('.map-search-box, .map-legend, .map-br-dock, .toggle-side-btn, .trace-card, .tour-card, .figure-card, .key-dossier, .edit-bar, .edit-popover, #gEditor')) return;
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
    if (el.zoomInBtn) {
      el.zoomInBtn.addEventListener('click', () => {
        engine.zoomAt(engine.width / 2, engine.height / 2, 0.75);
        scheduleRender();
      });
    }
    if (el.zoomOutBtn) {
      el.zoomOutBtn.addEventListener('click', () => {
        engine.zoomAt(engine.width / 2, engine.height / 2, -0.75);
        scheduleRender();
      });
    }
    el.resetViewBtn.addEventListener('click', () => {
      S.activeCampaignId = null;
      engine.fitBbox(DEFAULT_BBOX);
      scheduleRender();
      updateUrl();
    });
    if (el.toggleSideBtn) {
      el.toggleSideBtn.addEventListener('click', () => setSideCollapsed(!S.sideCollapsed));
    }
    if (el.mobileSideBtn) {
      el.mobileSideBtn.addEventListener('click', () => setSideCollapsed(!S.sideCollapsed));
    }
    if (el.sideSheetCloseBtn) {
      el.sideSheetCloseBtn.addEventListener('click', () => setSideCollapsed(true));
    }
    if (el.drawerBackdrop) {
      el.drawerBackdrop.addEventListener('click', () => setSideCollapsed(true));
    }
    if (el.legendCollapseBtn && el.mapLegend) {
      el.legendCollapseBtn.addEventListener('click', () => {
        const collapsed = el.mapLegend.classList.toggle('is-collapsed');
        el.legendCollapseBtn.textContent = collapsed ? '展开' : '收起';
        el.legendCollapseBtn.setAttribute('aria-expanded', collapsed ? 'false' : 'true');
      });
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

    const syncUnitCheckboxes = () => {
      for (const cb of document.querySelectorAll('#corpsPopover input[data-unit]')) {
        cb.checked = S.visibleUnits[cb.dataset.unit] !== false;
      }
    };
    for (const cb of document.querySelectorAll('#corpsPopover input[data-unit]')) {
      cb.addEventListener('change', () => {
        S.visibleUnits[cb.dataset.unit] = cb.checked;
        scheduleRender();
      });
    }
    if (el.corpsAllBtn) {
      el.corpsAllBtn.addEventListener('click', () => {
        for (const k of Object.keys(S.visibleUnits)) S.visibleUnits[k] = true;
        syncUnitCheckboxes();
        scheduleRender();
      });
    }
    if (el.corpsCentralBtn) {
      el.corpsCentralBtn.addEventListener('click', () => {
        for (const k of Object.keys(S.visibleUnits)) S.visibleUnits[k] = k.startsWith('red-1');
        syncUnitCheckboxes();
        scheduleRender();
      });
    }

    for (const cb of document.querySelectorAll('#panelsPopover input[data-panel]')) {
      cb.addEventListener('change', () => {
        const key = cb.dataset.panel;
        S.panels[key] = cb.checked;
        if (key === 'side') {
          setSideCollapsed(!cb.checked);
        } else {
          applyPanelVisibility();
        }
      });
    }

    if (el.panelsShowAllBtn) {
      el.panelsShowAllBtn.addEventListener('click', () => {
        for (const k of Object.keys(S.panels)) S.panels[k] = true;
        S.dismissedKeyEventId = null;
        setSideCollapsed(false);
        applyPanelVisibility();
      });
    }
    if (el.panelsMinimalBtn) {
      el.panelsMinimalBtn.addEventListener('click', () => {
        S.panels.search = false;
        S.panels.keyDossier = false;
        S.panels.legend = false;
        S.panels.side = false;
        S.panels.scaleDock = true;
        S.panels.statusBar = false;
        setSideCollapsed(true);
        applyPanelVisibility();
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
        exitFigureView();
        if (S.highlightUnitId) {
          S.highlightUnitId = null;
          scheduleRender();
        }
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
        if (S.tour || S.figureView) stepMajorEvent(-1);
        else setDayOffset(S.dayOffset - (e.shiftKey ? 7 : 1));
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        if (S.tour || S.figureView) stepMajorEvent(1);
        else setDayOffset(S.dayOffset + (e.shiftKey ? 7 : 1));
      } else if (e.code === 'Space') {
        e.preventDefault();
        setPlaying(!S.playing);
      }
    });

    const handleViewportResize = () => {
      syncDrawerBackdrop();
      const r = el.mapBox.getBoundingClientRect();
      engine.resize(r.width, r.height);
      scheduleRender();
    };
    window.addEventListener('resize', handleViewportResize);
    window.addEventListener('orientationchange', () => setTimeout(handleViewportResize, 220));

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
        if (S.tour) exitTour();
        if (S.figureView) exitFigureView();
        S.activeCampaignId = c.id;
        S.trailDays = c.trail_days || 15;
        for (const b of el.trailGroup.querySelectorAll('button')) {
          b.classList.toggle('active', Number(b.dataset.trail) === S.trailDays);
        }
        engine.fitBbox(expandBboxForContext(c.bbox));
        setDayOffset(dateToOffset(c.from_date));
        closeAllTopMenus();
      });
      el.campaignMenu.appendChild(btn);
    }
  }

  function buildFiguresMenu() {
    if (!el.figuresMenu) return;
    el.figuresMenu.innerHTML = '';
    for (const fig of S.figures) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.role = 'option';
      btn.dataset.figure = fig.id;
      btn.innerHTML = `
        <span class="tm-main">
          <span class="tm-title">${esc(fig.name)}</span>
          <span class="tm-sub">${esc(fig.corps_label)} · ${esc(fig.route_label)}</span>
        </span>
        <span class="cm-dates">${esc(fig.span)}</span>`;
      btn.addEventListener('click', () => startFigureView(fig.id, 0));
      el.figuresMenu.appendChild(btn);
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
      'data/tracks/kmt-wuqiwei.json',
      'data/tracks/kmt-zhouhunyuan.json',
      'data/tracks/kmt-yue.json',
      'data/tracks/kmt-xiang.json',
      'data/tracks/kmt-gui.json',
      'data/tracks/kmt-qian.json',
      'data/tracks/kmt-chuan.json',
      'data/tracks/kmt-chuan-pan.json',
      'data/tracks/kmt-dian.json',
      'data/tracks/kmt-liuwenhui.json',
      'data/tracks/kmt-dengxihou.json',
      'data/tracks/kmt-huzongnan.json',
      'data/tracks/kmt-ludachang.json',
      'data/tracks/kmt-dongbei.json',
      'data/tracks/kmt-majiajun.json',
      'data/tracks/kmt-fansongfu.json',
    ];
    const [unitsDoc, barriersDoc, hydroDoc, campaignsDoc, provincesDoc, refDoc, keyEventsDoc, figuresDoc, ...tracks] = await Promise.all([
      fetch('data/units.json').then((r) => r.json()),
      fetch('data/barriers.json').then((r) => r.json()),
      fetch('data/hydro.json').then((r) => r.json()),
      fetch('data/campaigns.json').then((r) => r.json()),
      fetch('data/admin/provinces.json').then((r) => (r.ok ? r.json() : null)).catch(() => null),
      fetch('data/references.json').then((r) => (r.ok ? r.json() : null)).catch(() => null),
      fetch('data/key-events.json').then((r) => (r.ok ? r.json() : null)).catch(() => null),
      fetch('data/figures.json').then((r) => (r.ok ? r.json() : null)).catch(() => null),
      ...trackFiles.map((f) => fetch(f).then((r) => r.json())),
    ]);
    for (const u of unitsDoc.units || []) S.unitsById.set(u.id, u);
    S.barriers = barriersDoc.barriers || [];
    S.rivers = hydroDoc.rivers || [];
    S.campaigns = campaignsDoc.campaigns || [];
    S.admin.provinces = provincesDoc && Array.isArray(provincesDoc.items) ? provincesDoc.items : [];
    S.videoRefMeta = refDoc || null;
    S.videoRefs = refDoc && Array.isArray(refDoc.videos) ? refDoc.videos : [];
    S.keyEvents = keyEventsDoc && Array.isArray(keyEventsDoc.events) ? keyEventsDoc.events : [];
    S.figures = figuresDoc && Array.isArray(figuresDoc.figures) ? figuresDoc.figures : [];
    S.figuresById = new Map(S.figures.map((f) => [f.id, f]));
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
    el.gFigure = $('gFigure');
    el.gLabels = $('gLabels');
    el.gEditor = $('gEditor');
    el.tourWidget = $('tourWidget');
    el.tourToggle = $('tourToggle');
    el.tourMenu = $('tourMenu');
    el.figuresWidget = $('figuresWidget');
    el.figuresToggle = $('figuresToggle');
    el.figuresMenu = $('figuresMenu');
    el.layersWidget = $('layersWidget');
    el.layersToggle = $('layersToggle');
    el.layersPopover = $('layersPopover');
    el.corpsWidget = $('corpsWidget');
    el.corpsToggle = $('corpsToggle');
    el.corpsPopover = $('corpsPopover');
    el.corpsAllBtn = $('corpsAllBtn');
    el.corpsCentralBtn = $('corpsCentralBtn');
    el.panelsWidget = $('panelsWidget');
    el.panelsToggle = $('panelsToggle');
    el.panelsPopover = $('panelsPopover');
    el.campaignWidget = $('campaignWidget');
    el.campaignToggle = $('campaignToggle');
    el.campaignCurrentName = $('campaignCurrentName');
    el.campaignCurrentDates = $('campaignCurrentDates');
    el.campaignMenu = $('campaignMenu');
    el.mapSearchBox = $('mapSearchBox');
    el.mapSearchInput = $('mapSearchInput');
    el.mapSearchResults = $('mapSearchResults');
    el.traceCard = $('traceCard');
    el.traceKicker = $('traceKicker');
    el.traceCloseBtn = $('traceCloseBtn');
    el.traceBody = $('traceBody');
    el.tourCard = $('tourCard');
    el.tourTitle = $('tourTitle');
    el.tourRouteNote = $('tourRouteNote');
    el.tourStepBadge = $('tourStepBadge');
    el.tourOverviewBtn = $('tourOverviewBtn');
    el.tourExitBtn = $('tourExitBtn');
    el.tourStopBody = $('tourStopBody');
    el.tourPrevBtn = $('tourPrevBtn');
    el.tourNextBtn = $('tourNextBtn');
    el.figureCard = $('figureCard');
    el.figureTitle = $('figureTitle');
    el.figureStepBadge = $('figureStepBadge');
    el.figureOverviewBtn = $('figureOverviewBtn');
    el.figureExitBtn = $('figureExitBtn');
    el.figureMeta = $('figureMeta');
    el.figureBio = $('figureBio');
    el.figureStopBody = $('figureStopBody');
    el.figurePrevBtn = $('figurePrevBtn');
    el.figureNextBtn = $('figureNextBtn');
    el.keyDossierCard = $('keyDossierCard');
    el.kdTag = $('kdTag');
    el.kdMiniTitle = $('kdMiniTitle');
    el.kdToggleBtn = $('kdToggleBtn');
    el.kdCloseBtn = $('kdCloseBtn');
    el.kdBody = $('kdBody');
    el.mapLegend = $('mapLegend');
    el.legendCollapseBtn = $('legendCollapseBtn');
    el.legendStageKicker = $('legendStageKicker');
    el.legendStageDates = $('legendStageDates');
    el.legendSummary = $('legendSummary');
    el.legendUnits = $('legendUnits');
    el.legendVideoRef = $('legendVideoRef');
    el.mapBrDock = $('mapBrDock');
    el.zoomInBtn = $('zoomInBtn');
    el.zoomOutBtn = $('zoomOutBtn');
    el.toggleSideBtn = $('toggleSideBtn');
    el.drawerBackdrop = $('drawerBackdrop');
    el.sideSheetCloseBtn = $('sideSheetCloseBtn');
    el.mobileSideBtn = $('mobileSideBtn');
    el.trailGroup = $('trailGroup');
    el.scaleLabel = $('scaleLabel');
    el.scaleLine = $('scaleLine');
    el.tileStatus = $('tileStatus');
    el.hoverAdminHud = $('hoverAdminHud');
    el.panelCorpsDeploySec = $('panelCorpsDeploySec');
    el.deployTabAll = $('deployTabAll');
    el.deployTabRed = $('deployTabRed');
    el.deployTabKmt = $('deployTabKmt');
    el.corpsDeployCount = $('corpsDeployCount');
    el.corpsDeployList = $('corpsDeployList');
    el.panelProfileSec = $('panelProfileSec');
    el.panelBarriersSec = $('panelBarriersSec');
    el.panelChronicleSec = $('panelChronicleSec');
    el.panelsShowAllBtn = $('panelsShowAllBtn');
    el.panelsMinimalBtn = $('panelsMinimalBtn');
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
    wireInteractions();
    if (isOverlayDrawerViewport()) {
      setSideCollapsed(true);
    }
    if (isPhoneViewport() && el.mapLegend && el.legendCollapseBtn) {
      el.mapLegend.classList.add('is-collapsed');
      el.legendCollapseBtn.textContent = '展开';
      el.legendCollapseBtn.setAttribute('aria-expanded', 'false');
    }
    const rect = el.mapBox.getBoundingClientRect();
    engine.resize(rect.width, rect.height);
    engine.fitBbox(DEFAULT_BBOX);
    applyPanelVisibility();

    try {
      await loadData();
    } catch (err) {
      el.chronicleList.innerHTML = `<li class="chronicle-item">数据加载失败：${esc(err.message)}</li>`;
      return;
    }

    buildCampaignMenu();
    buildFiguresMenu();
    buildChronicleAndTimeline();
    buildSearchIndex();
    computeRelatedCounties();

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
    const figId = params.get('figure');
    if (figId && S.figuresById.has(figId)) {
      startFigureView(figId, 0);
      return;
    }
    const rawTourId = params.get('tour');
    if (rawTourId) {
      const resolvedTourId = MAIN_ROUTES.has(rawTourId) ? rawTourId : (rawTourId.startsWith('red-1') ? 'red-1-hq' : rawTourId);
      startTour(resolvedTourId, 0);
      return;
    }

    renderAll();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
