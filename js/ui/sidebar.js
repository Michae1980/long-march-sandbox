/* Long March Sandbox — 4-Tab Right Command Console (Situation / Deploy / Chronicle / Detail) (MIT) */
import { esc } from '../core/dom.js';
import { dateToOffset, haversineKm, MAIN_ROUTES } from '../core/geo.js';
import { actLabel, fmtCount, t } from '../core/i18n.js';
import {
  findCampaign,
  findQuote,
  getActiveMainRouteId,
  getCurrentDate,
  matchVideoRefs,
  resolveCommander,
} from '../core/store.js';
import { locateModernAdmin } from '../data/admin-index.js';
import { ensureCountiesLoaded } from '../data/loader.js';
import { renderCompareProfile, renderElevationProfile, renderStrengthProfile } from './charts.js';

function videoRefHtml(state, videos) {
  if (!state.layers.videoRef || !videos.length) return '';
  const links = videos.map((v) =>
    `<a class="vref-link" href="${esc(v.url)}" target="_blank" rel="noopener noreferrer">${esc(t('vrefPrefix'))}${esc(v.title)} ↗</a>`,
  ).join('');
  return `<div>${links}</div>`;
}

function fmtStrengthRange(arr) {
  if (!Array.isArray(arr) || arr.length !== 2) return t('strengthTbd');
  return t('strengthRange', { lo: fmtCount(arr[0]), hi: fmtCount(arr[1]) });
}

export function switchSidebarTab(el, state, tabName) {
  state.activeTab = tabName;
  for (const btn of document.querySelectorAll('.side-tab[data-tab]')) {
    const active = btn.dataset.tab === tabName;
    btn.classList.toggle('active', active);
    btn.setAttribute('aria-selected', active ? 'true' : 'false');
  }
  for (const pane of document.querySelectorAll('.side-pane[data-pane]')) {
    pane.classList.toggle('active', pane.dataset.pane === tabName);
  }
}

export function renderSidebar(el, state, actions) {
  const currentDate = getCurrentDate();
  const camp = findCampaign(currentDate);
  const livePositions = state.lastLivePositions || [];
  const activeBarriers = state.lastActiveBarriers || [];

  switchSidebarTab(el, state, state.activeTab);

  // --- 1. Situation Tab ---
  if (el.sitDate) el.sitDate.textContent = currentDate;
  if (el.sitCampaign) el.sitCampaign.textContent = camp ? camp.name : t('defaultStageName');
  if (el.sitSummary) el.sitSummary.textContent = camp ? camp.summary : t('sitFallbackSummary');

  const activeMainId = getActiveMainRouteId();
  const activeMainPos = livePositions.find((x) => x.unit.id === activeMainId)
    || livePositions.find((x) => MAIN_ROUTES.has(x.unit.id))
    || livePositions.find((x) => x.unit.faction === 'red');
  const activeMainUnit = activeMainPos ? activeMainPos.unit : state.unitsById.get(activeMainId);
  const kmtUnits = livePositions.filter((x) => x.unit.faction === 'kmt');

  let nearestEnemy = t('nearestEnemyNone');
  if (activeMainPos && kmtUnits.length) {
    let best = null;
    for (const k of kmtUnits) {
      const km = haversineKm(activeMainPos.current.lon, activeMainPos.current.lat, k.current.lon, k.current.lat);
      if (!best || km < best.km) best = { k, km };
    }
    if (best) {
      nearestEnemy = t('nearestEnemyFmt', {
        name: best.k.unit.short_name || best.k.unit.name,
        km: Math.round(best.km),
      });
    }
  }

  const activeTrack = activeMainUnit ? state.tracksByUnitId.get(activeMainUnit.id) : null;
  let cumKm = 0;
  if (activeTrack && activeMainPos) {
    const pts = activeTrack.points.filter((p) => p.date <= currentDate);
    for (let i = 1; i < pts.length; i += 1) {
      cumKm += haversineKm(pts[i - 1].lon, pts[i - 1].lat, pts[i].lon, pts[i].lat);
    }
    if (pts.length && activeMainPos.current.interpolated) {
      const last = pts[pts.length - 1];
      cumKm += haversineKm(last.lon, last.lat, activeMainPos.current.lon, activeMainPos.current.lat);
    }
  }
  const elevText = activeMainPos && activeMainPos.current.elev_m != null ? `${activeMainPos.current.elev_m} m` : t('elevTbd');
  const posText = activeMainPos ? activeMainPos.current.place : t('posInactive');

  if (el.sitMetrics) {
    const labelName = activeMainUnit ? (activeMainUnit.short_name || activeMainUnit.name) : t('redMainFallback');
    const distVal = t('metricDistVal', {
      direct: Math.round(cumKm).toLocaleString(),
      mountain: Math.round(cumKm * 1.65).toLocaleString(),
    });
    el.sitMetrics.innerHTML = `
      <dt>${esc(labelName)}</dt><dd>${esc(posText)}</dd>
      <dt>${esc(t('metricElev'))}</dt><dd>${esc(elevText)}</dd>
      <dt>${esc(t('metricDist'))}</dt><dd>${esc(distVal)}</dd>
      <dt>${esc(t('metricNearest'))}</dt><dd>${esc(nearestEnemy)}</dd>`;
  }

  if (el.elevChart) {
    const jumpCb = (dateStr) => actions.setDayOffset(dateToOffset(dateStr));
    if (state.chartMode === 'compare') {
      renderCompareProfile(el.elevChart, el.chartLegend, state, currentDate, jumpCb);
    } else if (state.chartMode === 'strength') {
      renderStrengthProfile(el.elevChart, el.chartLegend, activeTrack, activeMainUnit, currentDate, jumpCb);
    } else {
      renderElevationProfile(el.elevChart, el.chartLegend, activeTrack, currentDate, jumpCb);
    }
  }

  if (el.sitBarriers) {
    if (!activeBarriers.length) {
      el.sitBarriers.innerHTML = `<li class="empty">${esc(t('barriersEmpty'))}</li>`;
    } else {
      el.sitBarriers.innerHTML = '';
      for (const b of activeBarriers) {
        const li = document.createElement('li');
        if (b.breached) li.classList.add('breached');
        li.innerHTML = `${esc(b.name)}<span class="badge${b.breached ? ' breached' : ''}">${esc(b.breached ? t('barrierBreached') : t('barrierActive'))}</span>`;
        li.addEventListener('click', () => actions.openTraceDetail({ type: 'barrier', data: b }));
        el.sitBarriers.appendChild(li);
      }
    }
  }

  if (el.battleComparisonSec) {
    const cmp = camp && camp.battle_comparison;
    if (!cmp) {
      el.battleComparisonSec.classList.add('hidden');
      el.battleComparisonSec.innerHTML = '';
    } else {
      el.battleComparisonSec.classList.remove('hidden');
      el.battleComparisonSec.innerHTML = `
        <div class="sec-kicker">${esc(t('battleCmpKicker'))}</div>
        <div class="cmp-card">
          <h4 class="cmp-title">${esc(cmp.title || camp.name)}</h4>
          <div class="cmp-grid">
            <div class="cmp-side is-red">
              <div class="cmp-side-label">${esc(t('battleCmpRed'))}</div>
              <p>${esc(cmp.red_strength)}</p>
            </div>
            <div class="cmp-side is-kmt">
              <div class="cmp-side-label">${esc(t('battleCmpKmt'))}</div>
              <p>${esc(cmp.kmt_strength)}</p>
            </div>
          </div>
          <p class="cmp-note"><strong>${esc(t('battleCmpTerrain'))}</strong>${esc(cmp.terrain_note)}</p>
          <p class="cmp-note"><strong>${esc(t('battleCmpOutcome'))}</strong>${esc(cmp.key_outcome)}</p>
          <div class="trace-src">${esc(t('sourcePrefix'))}${esc(cmp.source)}</div>
        </div>`;
    }
  }

  // --- 2. Deploy Tab ---
  if (el.corpsDeployList) {
    const stageMap = (camp && camp.corps_deployments) || {};
    const redLive = livePositions.filter((lp) => lp.unit.faction === 'red');
    const kmtLive = livePositions.filter((lp) => lp.unit.faction === 'kmt');
    if (el.deployTabBadge) el.deployTabBadge.textContent = String(livePositions.length);
    if (el.corpsDeployCount) {
      el.corpsDeployCount.textContent = t('deployCountFmt', { red: redLive.length, kmt: kmtLive.length });
    }
    const shown = state.deployFaction === 'red' ? redLive : (state.deployFaction === 'kmt' ? kmtLive : [...redLive, ...kmtLive]);
    el.corpsDeployList.replaceChildren();
    if (!shown.length) {
      el.corpsDeployList.innerHTML = `<li class="sit-list empty">${esc(t('deployEmpty'))}</li>`;
    } else {
      const frag = document.createDocumentFragment();
      for (const lp of shown) {
        const u = lp.unit;
        const isKmt = u.faction === 'kmt';
        const tr = state.tracksByUnitId.get(u.id);
        const stagePts = (tr && camp) ? tr.points.filter((p) => p.date >= camp.from_date && p.date <= currentDate) : [];
        let stageKm = 0;
        for (let i = 1; i < stagePts.length; i += 1) {
          stageKm += haversineKm(stagePts[i - 1].lon, stagePts[i - 1].lat, stagePts[i].lon, stagePts[i].lat);
        }
        if (stagePts.length && lp.current.interpolated) {
          const last = stagePts[stagePts.length - 1];
          stageKm += haversineKm(last.lon, last.lat, lp.current.lon, lp.current.lat);
        }
        const info = stageMap[u.id] || {};
        const strengthText = info.strength
          || (Array.isArray(lp.current.strength_est)
            ? fmtStrengthRange(lp.current.strength_est)
            : fmtStrengthRange(u.initial_strength));
        const deployText = info.deploy || lp.current.summary || t('deployFallback');
        const routeTag = isKmt ? t('routeTagKmt') : (u.parent_id ? t('routeTagCentral') : t('routeTagMain'));
        const kmText = stageKm > 0 ? t('stageKmFmt', { km: Math.round(stageKm) }) : t('stageKmStart');
        const li = document.createElement('li');
        li.className = `deploy-item${isKmt ? ' is-kmt' : ''}`;
        li.style.borderLeftColor = u.color;
        const activeCmd = resolveCommander(u, currentDate);
        li.innerHTML = `
          <div class="deploy-item-head">
            <span class="deploy-name">${esc(u.short_name || u.name)} <small style="font-weight:400;color:var(--ink-3);">· ${esc(routeTag)}</small></span>
            <span class="deploy-strength">${esc(strengthText)}</span>
          </div>
          ${activeCmd ? `<div class="deploy-cmd"><span>${esc(t('cmdAtTime'))}</span>${esc(activeCmd)}</div>` : ''}
          <p class="deploy-role">${esc(deployText)}</p>
          <div class="deploy-march">${esc(t('currentPlace'))}${esc(lp.current.place)} · ${esc(kmText)}</div>`;
        li.addEventListener('click', () => {
          state.highlightUnitId = u.id;
          actions.flyTo(lp.current.lon, lp.current.lat, Math.max(actions.getZoom(), 7.2));
          actions.openTraceDetail({ type: 'point', unit: u, data: lp.current });
        });
        frag.appendChild(li);
      }
      el.corpsDeployList.appendChild(frag);
    }
  }

  // --- 3. Chronicle Tab ---
  if (el.chronicleList) {
    const list = state.chronicleScope === 'stage' && camp
      ? state.chronicleItems.filter((it) => it.date >= camp.from_date && it.date <= camp.to_date)
      : state.chronicleItems;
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
        actions.setDayOffset(dateToOffset(it.date));
        actions.flyTo(it.point.lon, it.point.lat, Math.max(actions.getZoom(), 7.4));
        actions.openTraceDetail({ type: 'point', unit: it.unit, data: it.point });
      });
      frag.appendChild(li);
    }
    el.chronicleList.appendChild(frag);
  }

  // --- 4. Detail Tab (Tour / Figure / Selected Trace / Key Event Dossier) ---
  renderDetailTab(el, state, currentDate, camp, actions);
}

function renderDetailTab(el, state, currentDate, camp, actions) {
  if (!el.detailContainer) return;
  const blocks = [];

  if (state.tour) {
    const tr = state.tracksByUnitId.get(state.tour.unitId);
    const unit = state.unitsById.get(state.tour.unitId);
    if (tr && unit && tr.points.length) {
      const idx = state.tour.index;
      const pt = tr.points[idx];
      const activeCmd = resolveCommander(unit, pt.date);
      const modern = locateModernAdmin(state.admin, pt.lon, pt.lat);
      const quote = findQuote(pt.place);
      const actText = actLabel(pt.activity);
      const elevVal = pt.elev_m != null ? `${pt.elev_m} m` : '—';
      blocks.push(`
        <div class="detail-box is-dossier">
          <div class="detail-head">
            <span class="detail-kicker">${esc(t('tourKicker', { name: unit.short_name || unit.name, idx: idx + 1, total: tr.points.length }))}</span>
            <div>
              <button type="button" class="tour-mini-btn" data-act="tour-overview">${esc(t('tourOverview'))}</button>
              <button type="button" class="tour-mini-btn" data-act="tour-exit">${esc(t('exitBtn'))}</button>
            </div>
          </div>
          <h3>${idx + 1}. ${esc(pt.place)}</h3>
          <div class="trace-meta">${esc(pt.date)} · ${esc(actText)} · ${esc(t('elevInline', { val: elevVal }))}${activeCmd ? `<br>${esc(t('cmdInline', { cmd: activeCmd }))}` : ''}${unit.route_note ? `<br>${esc(unit.route_note)}` : ''}</div>
          ${modern ? `<div class="trace-modern">${esc(t('modernAdminPrefix'))}${esc(modern)}</div>` : ''}
          <p>${esc(pt.summary)}</p>
          ${quote ? `<blockquote class="trace-quote">${esc(quote.text)}<cite>—— ${esc(quote.cite)}</cite></blockquote>` : ''}
          ${videoRefHtml(state, matchVideoRefs(camp, pt.place))}
          <div class="trace-src">${esc(t('confSourceFmt', { conf: pt.confidence, src: pt.source }))}</div>
          <div class="tour-nav">
            <button type="button" class="tour-nav-btn" data-act="tour-prev"${idx <= 0 ? ' disabled' : ''}>${esc(t('prevStop'))}</button>
            <button type="button" class="tour-nav-btn primary" data-act="tour-next"${idx >= tr.points.length - 1 ? ' disabled' : ''}>${esc(t('nextStop'))}</button>
          </div>
        </div>`);
    }
  }

  if (state.figureView) {
    const fig = state.figuresById.get(state.figureView.figureId);
    if (fig && fig.milestones.length) {
      const idx = state.figureView.index;
      const m = fig.milestones[idx];
      const modern = locateModernAdmin(state.admin, m.lon, m.lat);
      const isKmt = fig.faction === 'kmt';
      const sideText = isKmt ? t('figSideKmt') : t('figSideRed');
      blocks.push(`
        <div class="detail-box is-figure${isKmt ? ' is-kmt' : ''}">
          <div class="detail-head">
            <span class="detail-kicker">${esc(t('figKicker', { name: fig.name, side: sideText, idx: idx + 1, total: fig.milestones.length }))}</span>
            <div>
              <button type="button" class="tour-mini-btn" data-act="fig-overview">${esc(t('figOverview'))}</button>
              <button type="button" class="tour-mini-btn" data-act="fig-exit">${esc(t('exitBtn'))}</button>
            </div>
          </div>
          <div class="trace-meta">${esc(fig.role)} · ${esc(fig.corps_label)} (${esc(fig.span)})</div>
          <p>${esc(fig.bio)}</p>
          <h4>${idx + 1}. ${esc(m.title)}</h4>
          <div class="trace-meta">${esc(m.date)} · ${esc(m.place)}</div>
          ${modern ? `<div class="trace-modern">${esc(t('modernAdminPrefix'))}${esc(modern)}</div>` : ''}
          <p>${esc(m.action)}</p>
          ${m.decision_or_role ? `<div class="figure-decision"><strong>${esc(t('figDecision'))}</strong>${esc(m.decision_or_role)}</div>` : ''}
          <div class="trace-src">${esc(t('sourcePrefix'))}${esc(m.source)}</div>
          <div class="tour-nav">
            <button type="button" class="tour-nav-btn" data-act="fig-prev"${idx <= 0 ? ' disabled' : ''}>${esc(t('prevStop'))}</button>
            <button type="button" class="tour-nav-btn primary" data-act="fig-next"${idx >= fig.milestones.length - 1 ? ' disabled' : ''}>${esc(t('nextStop'))}</button>
          </div>
        </div>`);
    }
  }

  if (state.selectedItem) {
    const item = state.selectedItem;
    if (item.type === 'river') {
      const r = item.data;
      blocks.push(`
        <div class="detail-box">
          <div class="detail-head"><span class="detail-kicker">${esc(t('riverKicker'))}</span><button type="button" class="tour-mini-btn" data-act="clear-detail">${esc(t('clearBtn'))}</button></div>
          <h3>${esc(r.name)}</h3>
          <div class="trace-meta">${esc(t('confPrefix'))}${esc(r.confidence)}</div>
          <p>${esc(r.note || '')}</p>
          <div class="trace-src">${esc(t('sourcePrefix'))}${esc(r.source)}</div>
        </div>`);
    } else if (item.type === 'barrier') {
      const b = item.data;
      const statusText = b.breached ? t('barrierBreachedDate', { date: b.breach_date }) : t('barrierGuarding');
      const modern = b.breach_point ? locateModernAdmin(state.admin, b.breach_point[0], b.breach_point[1]) : null;
      blocks.push(`
        <div class="detail-box is-dossier">
          <div class="detail-head"><span class="detail-kicker">${esc(t('barrierKicker'))}</span><button type="button" class="tour-mini-btn" data-act="clear-detail">${esc(t('clearBtn'))}</button></div>
          <h3>${esc(b.name)}</h3>
          <div class="trace-meta">${esc(statusText)} · ${esc(t('barrierDefender'))}${esc(b.defender)}<br>${esc(t('barrierActiveWindow', { from: b.from_date, to: b.to_date }))}</div>
          ${modern ? `<div class="trace-modern">${esc(t('modernAdminPrefix'))}${esc(modern)}</div>` : ''}
          <p>${esc(b.summary)}</p>
          <div class="trace-src">${esc(t('confSourceFmt', { conf: b.confidence, src: b.source }))}</div>
        </div>`);
    } else if (item.type === 'point') {
      const p = item.data;
      const unit = item.unit;
      const actText = actLabel(p.activity || 'march');
      const elev = p.elev_m != null ? `${p.elev_m} m` : t('elevTbd');
      const strength = Array.isArray(p.strength_est) ? fmtStrengthRange(p.strength_est) : null;
      const modern = locateModernAdmin(state.admin, p.lon, p.lat);
      const quote = findQuote(p.place);
      const isMainRoute = MAIN_ROUTES.has(unit.id);
      const isCorps = unit.faction === 'red' && !isMainRoute;
      const rolePrefix = isMainRoute ? t('roleMain') : (isCorps ? t('roleCorps') : t('roleEnemy'));
      const activeCmd = resolveCommander(unit, p.date);
      blocks.push(`
        <div class="detail-box">
          <div class="detail-head"><span class="detail-kicker">${esc(t('pointKicker', { act: actText }))}</span><button type="button" class="tour-mini-btn" data-act="clear-detail">${esc(t('clearBtn'))}</button></div>
          <h3>${esc(p.place)}</h3>
          <div class="trace-meta">${esc(rolePrefix)}: ${esc(unit.name)} · ${esc(p.date)}${p.interpolated ? esc(t('interpNote')) : ''}${activeCmd ? `<br>${esc(t('cmdMajorInline', { cmd: activeCmd }))}` : ''}${unit.route_note ? `<br>${esc(unit.route_note)}` : ''}<br>${esc(t('metricElev'))}: ${esc(elev)}${strength ? esc(t('strengthEstInline', { val: strength })) : ''}</div>
          ${modern ? `<div class="trace-modern">${esc(t('modernAdminPrefix'))}${esc(modern)}</div>` : ''}
          <p>${esc(p.summary)}</p>
          ${quote ? `<blockquote class="trace-quote">${esc(quote.text)}<cite>—— ${esc(quote.cite)}</cite></blockquote>` : ''}
          ${videoRefHtml(state, matchVideoRefs(findCampaign(p.date), p.place))}
          <div class="trace-src">${esc(t('confSourceFmt', { conf: p.confidence, src: p.source }))}</div>
          ${isMainRoute ? `<div class="trace-actions"><button type="button" class="trace-act-btn" data-act="start-tour" data-unit="${esc(unit.id)}" data-date="${esc(p.date)}">${esc(t('startTourBtn', { name: unit.short_name || unit.name }))}</button></div>` : ''}
        </div>`);
    }
  }

  // Always show matched Key Node Dossier below or as primary detail
  const matches = state.keyEvents.filter((ev) => currentDate >= ev.from_date && currentDate <= ev.to_date);
  let chosen = matches[0] || null;
  if (matches.length > 1) {
    const pref = state.tour?.unitId || (state.figureView ? state.figuresById.get(state.figureView.figureId)?.route_id : null);
    if (pref) chosen = matches.find((ev) => ev.route_id === pref) || matches[0];
  }
  if (chosen) {
    const figs = (chosen.figure_ids || []).map((fid) => state.figuresById.get(fid)).filter(Boolean);
    blocks.push(`
      <div class="detail-box is-dossier">
        <div class="detail-head"><span class="detail-kicker">${esc(t('dossierKicker', { tag: chosen.tag }))}</span></div>
        <h4>${esc(chosen.title)}</h4>
        <div class="trace-meta">${esc(chosen.date)} · ${esc(chosen.place)}<br>${esc(t('dossierRouteLine', { route: chosen.route_label, corps: chosen.corps_involved }))}</div>
        <p><strong>${esc(t('dossierBg'))}</strong>${esc(chosen.background)}</p>
        <p><strong>${esc(t('dossierDecision'))}</strong>${esc(chosen.decision_or_mission)}</p>
        <p><strong>${esc(t('dossierOutcome'))}</strong>${esc(chosen.outcome)}</p>
        ${figs.length ? `<div class="kd-figures"><span>${esc(t('dossierFigures'))}</span>${figs.map((f) => `<button type="button" class="kd-fig-chip${f.faction === 'kmt' ? ' is-kmt' : ''}" data-open-figure="${esc(f.id)}">${esc(f.name)}</button>`).join('')}</div>` : ''}
        <div class="trace-src">${esc(t('confSourceFmt', { conf: chosen.confidence, src: chosen.source }))}</div>
      </div>`);
  }

  if (!blocks.length) {
    blocks.push(`<div class="detail-box"><div class="detail-head"><span class="detail-kicker">${esc(t('detailEmptyKicker'))}</span></div><p>${esc(t('detailEmptyText'))}</p></div>`);
  }

  el.detailContainer.innerHTML = blocks.join('');

  el.detailContainer.querySelectorAll('[data-open-figure]').forEach((btn) => {
    btn.addEventListener('click', () => actions.startFigureView(btn.dataset.openFigure, 0));
  });
  el.detailContainer.querySelectorAll('[data-act]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const act = btn.dataset.act;
      if (act === 'tour-prev' && state.tour) { state.tour.index -= 1; actions.syncTourStop(true); }
      else if (act === 'tour-next' && state.tour) { state.tour.index += 1; actions.syncTourStop(true); }
      else if (act === 'tour-overview') actions.fitTourOverview();
      else if (act === 'tour-exit') actions.exitTour();
      else if (act === 'fig-prev' && state.figureView) { state.figureView.index -= 1; actions.syncFigureMilestone(true); }
      else if (act === 'fig-next' && state.figureView) { state.figureView.index += 1; actions.syncFigureMilestone(true); }
      else if (act === 'fig-overview') actions.fitFigureOverview();
      else if (act === 'fig-exit') actions.exitFigureView();
      else if (act === 'clear-detail') { state.selectedItem = null; actions.markDirty('ui'); }
      else if (act === 'start-tour') {
        const uid = btn.dataset.unit;
        const d = btn.dataset.date;
        const tr = state.tracksByUnitId.get(uid);
        const idx = tr ? Math.max(0, tr.points.findIndex((pt) => pt.date === d)) : 0;
        actions.startTour(uid, idx);
      }
    });
  });

  if (state.selectedItem || state.tour || state.figureView) {
    ensureCountiesLoaded(state, () => actions.markDirty('viewport', 'ui'));
  }
}
