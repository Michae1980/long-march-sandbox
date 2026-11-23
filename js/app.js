/* Long March Sandbox — Application Controller (MIT) */
(function () {
  'use strict';

  const START_DATE = '1934-10-10';
  const END_DATE = '1935-10-19';
  const START_MS = new Date(`${START_DATE}T00:00:00Z`).getTime();
  const TOTAL_DAYS = Math.round((new Date(`${END_DATE}T00:00:00Z`).getTime() - START_MS) / 86400000);
  const DEFAULT_BBOX = [101.2, 24.4, 116.4, 37.6];

  const S = {
    dayOffset: 0,
    trailDays: 15,
    showRed: true,
    showKmt: true,
    showBarriers: true,
    showManeuvers: true,
    showHydro: true,
    showGrid: true,
    playing: false,
    speedDaysPerSec: 3,
    unitsById: new Map(),
    tracks: [],
    barriers: [],
    rivers: [],
    campaigns: [],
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

  function scheduleRender() {
    if (rafId) return;
    rafId = requestAnimationFrame(() => {
      rafId = null;
      renderAll();
    });
  }

  function findCampaign(dateStr) {
    return S.campaigns.find((c) => dateStr >= c.from_date && dateStr <= c.to_date) || null;
  }

  function renderDetail(item) {
    if (!item) return;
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

  function renderSituation(currentDate, livePositions, activeBarriers) {
    el.sitDate.textContent = currentDate;
    el.dateLabel.textContent = currentDate;
    const camp = findCampaign(currentDate);
    el.sitCampaign.textContent = camp ? camp.name : '长征机动阶段';

    for (const btn of el.campaignBar.querySelectorAll('button')) {
      btn.classList.toggle('active', camp && btn.dataset.id === camp.id);
    }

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
    engine.render();
    window.LM.Tactical.renderGrid(el.gGrid, engine, S.showGrid);
    window.LM.Tactical.renderHydro(el.gHydro, engine, S.rivers, S.showHydro, renderDetail);
    const activeBarriers = window.LM.Tactical.renderBarriers(
      el.gBarriers, engine, S.barriers, currentDate, S.showBarriers, renderDetail,
    );
    window.LM.Tactical.renderManeuvers(el.gManeuvers, engine, S.campaigns, currentDate, S.showManeuvers);
    const livePositions = window.LM.Tactical.renderTracksAndUnits(
      { gTracks: el.gTracks, gUnits: el.gUnits, gLabels: el.gLabels },
      engine, S.unitsById, S.tracks, currentDate,
      { showRed: S.showRed, showKmt: S.showKmt, trailDays: S.trailDays },
      renderDetail,
    );
    if (editor) {
      editor.render({
        currentDate,
        tracks: S.tracks,
        barriers: S.barriers,
        unitsById: S.unitsById,
        opts: { showRed: S.showRed, showKmt: S.showKmt, showBarriers: S.showBarriers },
      });
    }
    window.LM.Tactical.updateScaleBar(el.scaleLabel, el.scaleLine, engine);
    renderSituation(currentDate, livePositions, activeBarriers);

    if (engine.loadedCount === 0 && engine.missingCount > 0) {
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
    el.dateSlider.value = String(S.dayOffset);
    scheduleRender();
    if (!silent) updateUrl();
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

  function wireInteractions() {
    let dragging = false;
    let lastX = 0;
    let lastY = 0;

    el.mapBox.addEventListener('pointerdown', (e) => {
      if (e.target.closest('.control-box, .edit-bar, #gEditor')) return;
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
      if (e.target.closest('.control-box, .edit-bar')) return;
      e.preventDefault();
      const r = el.mapBox.getBoundingClientRect();
      engine.zoomAt(e.clientX - r.left, e.clientY - r.top, -e.deltaY * 0.0022);
      scheduleRender();
    }, { passive: false });

    el.mapBox.addEventListener('dblclick', (e) => {
      if (e.target.closest('.control-box, .edit-bar, #gEditor')) return;
      const r = el.mapBox.getBoundingClientRect();
      engine.zoomAt(e.clientX - r.left, e.clientY - r.top, 0.85);
      scheduleRender();
    });

    el.dateSlider.addEventListener('input', () => setDayOffset(Number(el.dateSlider.value)));
    el.playBtn.addEventListener('click', () => setPlaying(!S.playing));
    el.speedBtn.addEventListener('click', () => {
      S.speedDaysPerSec = S.speedDaysPerSec === 1 ? 3 : S.speedDaysPerSec === 3 ? 7 : 1;
      el.speedBtn.textContent = `${S.speedDaysPerSec}天/秒`;
      if (S.playing) setPlaying(true);
    });
    el.resetViewBtn.addEventListener('click', () => {
      S.activeCampaignId = null;
      engine.fitBbox(DEFAULT_BBOX);
      scheduleRender();
      updateUrl();
    });
    if (el.editModeBtn) {
      el.editModeBtn.addEventListener('click', () => {
        S.editMode = !S.editMode;
        if (editor) editor.setEnabled(S.editMode);
        scheduleRender();
        updateUrl();
      });
    }

    for (const cb of document.querySelectorAll('.control-box input[data-layer]')) {
      cb.addEventListener('change', () => {
        const k = cb.dataset.layer;
        if (k === 'red') S.showRed = cb.checked;
        else if (k === 'kmt') S.showKmt = cb.checked;
        else if (k === 'barriers') S.showBarriers = cb.checked;
        else if (k === 'maneuvers') S.showManeuvers = cb.checked;
        else if (k === 'hydro') S.showHydro = cb.checked;
        else if (k === 'grid') S.showGrid = cb.checked;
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
      if (tag === 'input' || tag === 'textarea') return;
      if (e.key === 'ArrowLeft') { e.preventDefault(); setDayOffset(S.dayOffset - (e.shiftKey ? 7 : 1)); }
      else if (e.key === 'ArrowRight') { e.preventDefault(); setDayOffset(S.dayOffset + (e.shiftKey ? 7 : 1)); }
      else if (e.code === 'Space') { e.preventDefault(); setPlaying(!S.playing); }
    });

    window.addEventListener('resize', () => {
      const r = el.mapBox.getBoundingClientRect();
      engine.resize(r.width, r.height);
      scheduleRender();
    });
  }

  function buildCampaignBar() {
    el.campaignBar.innerHTML = '';
    for (const c of S.campaigns) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.dataset.id = c.id;
      btn.textContent = c.name;
      btn.addEventListener('click', () => {
        S.activeCampaignId = c.id;
        if (c.trail_days) {
          S.trailDays = c.trail_days;
          for (const b of el.trailGroup.querySelectorAll('button')) {
            b.classList.toggle('active', Number(b.dataset.trail) === S.trailDays);
          }
        }
        engine.fitBbox(c.bbox);
        setDayOffset(dateToOffset(c.from_date));
      });
      el.campaignBar.appendChild(btn);
    }
  }

  async function loadData() {
    const trackFiles = [
      'data/tracks/red-1-hq.json',
      'data/tracks/red-1-corps1.json',
      'data/tracks/red-1-corps3.json',
      'data/tracks/kmt-xueyue.json',
      'data/tracks/kmt-xiang.json',
      'data/tracks/kmt-chuan.json',
    ];
    const [unitsDoc, barriersDoc, hydroDoc, campaignsDoc, ...tracks] = await Promise.all([
      fetch('data/units.json').then((r) => r.json()),
      fetch('data/barriers.json').then((r) => r.json()),
      fetch('data/hydro.json').then((r) => r.json()),
      fetch('data/campaigns.json').then((r) => r.json()),
      ...trackFiles.map((f) => fetch(f).then((r) => r.json())),
    ]);
    for (const u of unitsDoc.units || []) S.unitsById.set(u.id, u);
    S.barriers = barriersDoc.barriers || [];
    S.rivers = hydroDoc.rivers || [];
    S.campaigns = campaignsDoc.campaigns || [];
    S.tracks = tracks;
  }

  async function init() {
    el.mapBox = $('mapBox');
    el.canvas = $('terrainCanvas');
    el.gGrid = $('gGrid');
    el.gHydro = $('gHydro');
    el.gBarriers = $('gBarriers');
    el.gManeuvers = $('gManeuvers');
    el.gTracks = $('gTracks');
    el.gUnits = $('gUnits');
    el.gLabels = $('gLabels');
    el.gEditor = $('gEditor');
    el.campaignBar = $('campaignBar');
    el.trailGroup = $('trailGroup');
    el.scaleLabel = $('scaleLabel');
    el.scaleLine = $('scaleLine');
    el.tileStatus = $('tileStatus');
    el.sitDate = $('sitDate');
    el.sitCampaign = $('sitCampaign');
    el.sitMetrics = $('sitMetrics');
    el.sitBarriers = $('sitBarriers');
    el.detailBody = $('detailBody');
    el.playBtn = $('playBtn');
    el.speedBtn = $('speedBtn');
    el.dateLabel = $('dateLabel');
    el.dateSlider = $('dateSlider');
    el.editModeBtn = $('editModeBtn');
    el.resetViewBtn = $('resetViewBtn');

    el.dateSlider.min = '0';
    el.dateSlider.max = String(TOTAL_DAYS);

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

    buildCampaignBar();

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
        engine.fitBbox(hit.bbox);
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

    el.dateSlider.value = String(S.dayOffset);
    renderAll();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
