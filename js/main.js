/* Long March Sandbox — Application Coordinator (ES Modules, MIT) */
import { $, esc, isOverlayDrawerViewport, isPhoneViewport } from './core/dom.js';
import { dateToOffset, DEFAULT_BBOX, expandBboxForContext } from './core/geo.js';
import { applyStaticI18n, initLangFromUrl, isEn, setLang, t } from './core/i18n.js';
import { findCampaign, getCurrentDate, markDirty, setFlushHandler, state } from './core/store.js';
import { locateModernAdminDetail } from './data/admin-index.js';
import { ensureCountiesLoaded, ensureOverlaysLoaded, loadCoreData } from './data/loader.js';
import { buildSearchIndex } from './data/search-index.js';
import { renderAdminCanvas } from './map/admin-layer.js';
import {
  createLabelPlacer,
  renderBarriers,
  renderDeepOverlays,
  renderFigureOverlay,
  renderGrid,
  renderHydroLabels,
  renderManeuvers,
  renderTourOverlay,
  renderTracksAndUnits,
  updateScaleBar,
} from './map/tactical-layer.js';
import { TileEngine } from './map/tile-engine.js';
import { buildFilterDrawerContent, syncFilterDrawerUI, wireFilterDrawer } from './ui/filter-drawer.js';
import { renderLegend } from './ui/legend.js';
import { createSearchModal } from './ui/search-modal.js';
import { renderSidebar, switchSidebarTab } from './ui/sidebar.js';
import { buildChronicleAndTimeline, updateTimelineUI, wireTimeline } from './ui/timeline.js';
import { createTourController } from './ui/tour-controller.js';

const el = {};
let engine = null;
let editor = null;
let editorLoading = null;
let tourCtrl = null;
let searchModal = null;

function applyTheme(theme) {
  state.theme = theme === 'dark' ? 'dark' : 'light';
  if (state.theme === 'dark') document.documentElement.setAttribute('data-theme', 'dark');
  else document.documentElement.removeAttribute('data-theme');
  try { localStorage.setItem('lm-theme', state.theme); } catch { /* ignore */ }
  if (el.themeToggleBtn) {
    el.themeToggleBtn.textContent = state.theme === 'dark' ? t('themeLightBtn') : t('themeDarkBtn');
    el.themeToggleBtn.title = state.theme === 'dark' ? t('themeToLightTitle') : t('themeToDarkTitle');
  }
}

function applyViewMode(mode) {
  state.viewMode = mode;
  document.body.classList.toggle('mode-minimal', mode === 'minimal');
  document.querySelectorAll('.mode-btn[data-mode]').forEach((b) => {
    b.classList.toggle('active', b.dataset.mode === mode);
  });
  if (mode === 'minimal') {
    if (!state.sideCollapsed) setSideCollapsed(true);
    if (tourCtrl && state.autoTour) tourCtrl.stopPlayback();
  } else if (mode === 'command') {
    if (tourCtrl && state.autoTour) tourCtrl.stopPlayback();
    if (!isOverlayDrawerViewport() && state.sideCollapsed) setSideCollapsed(false);
  } else if (mode === 'autoTour') {
    if (tourCtrl) tourCtrl.setPlaying(true, true);
  }
}

function closeAllTopMenus() {
  for (const [menu, toggle] of [
    [el.campaignMenu, el.campaignToggle],
    [el.filterPopover, el.filterToggle],
  ]) {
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

function syncDrawerBackdrop() {
  if (!el.drawerBackdrop) return;
  el.drawerBackdrop.classList.toggle('hidden', state.sideCollapsed || !isOverlayDrawerViewport());
}

function setSideCollapsed(collapsed) {
  state.sideCollapsed = !!collapsed;
  document.body.classList.toggle('side-collapsed', state.sideCollapsed);
  if (!state.sideCollapsed && isOverlayDrawerViewport()) closeAllTopMenus();
  if (el.toggleSideBtn) {
    el.toggleSideBtn.setAttribute('aria-expanded', state.sideCollapsed ? 'false' : 'true');
    el.toggleSideBtn.querySelector('.ts-arrow').textContent = state.sideCollapsed ? '‹' : '›';
    el.toggleSideBtn.querySelector('.ts-label').textContent = state.sideCollapsed ? t('sideSituation') : t('sideFullMap');
  }
  if (el.mobileSideBtn) {
    el.mobileSideBtn.setAttribute('aria-expanded', state.sideCollapsed ? 'false' : 'true');
    el.mobileSideBtn.classList.toggle('is-open', !state.sideCollapsed);
  }
  syncDrawerBackdrop();
  setTimeout(() => {
    if (!el.mapBox || !engine) return;
    const r = el.mapBox.getBoundingClientRect();
    engine.resize(r.width, r.height);
    markDirty('viewport');
  }, 200);
}

function updateUrl() {
  if (location.protocol === 'file:') return;
  const p = new URLSearchParams();
  if (isEn()) p.set('lang', 'en');
  p.set('date', getCurrentDate());
  p.set('trail', String(state.trailDays));
  if (state.activeCampaignId) p.set('campaign', state.activeCampaignId);
  if (state.tour) p.set('tour', state.tour.unitId);
  if (state.figureView) p.set('figure', state.figureView.figureId);
  if (state.editMode) p.set('edit', '1');
  try {
    history.replaceState(null, '', `${location.pathname}?${p.toString()}`);
  } catch { /* ignore */ }
}

function setDayOffset(offset, silent = false) {
  const next = Math.max(0, Math.min(dateToOffset('1936-10-22'), Math.round(offset)));
  if (next === state.dayOffset) return;
  state.dayOffset = next;
  markDirty('viewport', 'time', 'ui');
  if (!silent) updateUrl();
}

function renderKeyRibbon(currentDate) {
  if (!el.keyRibbon) return;
  const matches = state.keyEvents.filter((ev) => currentDate >= ev.from_date && currentDate <= ev.to_date);
  if (!matches.length) {
    state.dismissedKeyEventId = null;
    el.keyRibbon.classList.add('hidden');
    return;
  }
  let chosen = matches[0];
  if (matches.length > 1) {
    const pref = state.tour?.unitId || (state.figureView ? state.figuresById.get(state.figureView.figureId)?.route_id : null);
    if (pref) chosen = matches.find((ev) => ev.route_id === pref) || matches[0];
  }
  if (state.dismissedKeyEventId === chosen.id) {
    el.keyRibbon.classList.add('hidden');
    return;
  }
  el.keyRibbon.dataset.eventId = chosen.id;
  if (el.krTag) el.krTag.textContent = chosen.tag;
  if (el.krBtn) el.krBtn.textContent = `${chosen.date} · ${chosen.title}`;
  el.keyRibbon.classList.remove('hidden');
}

function renderCampaignHeader(currentDate, camp) {
  if (el.campaignCurrentName) el.campaignCurrentName.textContent = camp ? camp.name : t('defaultStageName');
  if (el.campaignCurrentDates) el.campaignCurrentDates.textContent = camp ? `${camp.from_date} — ${camp.to_date}` : currentDate;
  if (el.campaignMenu) {
    el.campaignMenu.querySelectorAll('button').forEach((btn) => {
      btn.classList.toggle('active', !!(camp && btn.dataset.id === camp.id));
    });
  }
}

function renderViewport() {
  const currentDate = getCurrentDate();

  if (state.layers.admin && engine.view.zoom >= 6.2) {
    ensureCountiesLoaded(state, () => markDirty('viewport'));
  }

  engine.render(state.layers.terrain, state.theme);
  renderAdminCanvas(el.adminCanvas, engine, state.admin, state.layers.admin, state.theme);
  renderGrid(el.gGrid, engine, state.layers.grid);

  const placer = createLabelPlacer(engine);
  const openDetail = (item) => {
    state.selectedItem = item;
    state.activeTab = 'detail';
    if (state.sideCollapsed) setSideCollapsed(false);
    markDirty('ui');
  };

  renderHydroLabels(el.gHydro, engine, state.rivers, state.layers.terrain, openDetail, placer);
  state.lastActiveBarriers = renderBarriers(el.gBarriers, engine, state.barriers, currentDate, state.layers.barriers, openDetail, placer);
  renderManeuvers(el.gManeuvers, engine, state.campaigns, currentDate, state.layers.maneuvers, placer);

  if (state.layers.deepOverlay) ensureOverlaysLoaded(state, () => markDirty('viewport'));
  renderDeepOverlays(el.gOverlays, engine, state.overlays, currentDate, state.layers.deepOverlay, openDetail, placer);

  state.lastLivePositions = renderTracksAndUnits(
    { gTracks: el.gTracks, gUnits: el.gUnits },
    engine, state.unitsById, state.tracks, currentDate,
    {
      showRed: state.layers.red,
      showKmt: state.layers.kmt,
      trailDays: state.trailDays,
      visibleUnits: state.visibleUnits,
      highlightUnitId: state.highlightUnitId,
      theme: state.theme,
    },
    openDetail,
    placer,
  );

  placer.renderInto(el.gLabels);

  const tourTrack = state.tour ? state.tracksByUnitId.get(state.tour.unitId) : null;
  renderTourOverlay(el.gTour, engine, tourTrack, state.tour ? state.tour.index : -1, (idx) => {
    if (state.tour) {
      state.tour.index = idx;
      tourCtrl.syncTourStop(true);
    }
  });

  const activeFigure = state.figureView ? state.figuresById.get(state.figureView.figureId) : null;
  renderFigureOverlay(el.gFigure, engine, activeFigure, state.figureView ? state.figureView.index : -1, (idx) => {
    if (state.figureView) {
      state.figureView.index = idx;
      tourCtrl.syncFigureMilestone(true);
    }
  });

  if (editor) {
    editor.render({
      currentDate,
      tracks: state.tracks,
      barriers: state.barriers,
      unitsById: state.unitsById,
      opts: {
        showRed: state.layers.red,
        showKmt: state.layers.kmt,
        showBarriers: state.layers.barriers,
        visibleUnits: state.visibleUnits,
        stageFromDate: null,
      },
    });
  }

  updateScaleBar(el.scaleLabel, el.scaleLine, engine);
  if (el.tileStatus && engine.loadedCount === 0 && engine.missingCount > 0 && state.layers.terrain) {
    el.tileStatus.textContent = t('tileStatusVector');
  }
}

function flushRender(flags) {
  const currentDate = getCurrentDate();
  const camp = findCampaign(currentDate);

  // Viewport-only pan/zoom updates NEVER touch sidebar, timeline, legend, or charts
  if (flags.has('viewport') || flags.has('time') || flags.has('theme')) {
    renderViewport();
  }
  if (flags.has('time')) {
    updateTimelineUI(el, state, currentDate, camp);
    renderCampaignHeader(currentDate, camp);
  }
  if (flags.has('ui') || flags.has('time')) {
    renderKeyRibbon(currentDate);
    renderLegend(el, state, camp, state.lastLivePositions, (unitId) => {
      state.highlightUnitId = state.highlightUnitId === unitId ? null : unitId;
      markDirty('viewport', 'ui');
    });
    renderSidebar(el, state, appActions);
    syncFilterDrawerUI(el, state);
  }
}

async function toggleEditMode(enable) {
  state.editMode = !!enable;
  if (state.editMode && !editor && !editorLoading) {
    editorLoading = import('./editor/sandbox-editor.js')
      .then(({ SandboxEditor }) => {
        editor = new SandboxEditor({
          gEditor: el.gEditor,
          mapBox: el.mapBox,
          engine,
          onMutate: () => markDirty('viewport', 'ui'),
          onExit: () => {
            state.editMode = false;
            editor.setEnabled(false);
            markDirty('viewport');
            updateUrl();
          },
        });
        editor.setEnabled(state.editMode);
        markDirty('viewport');
      })
      .finally(() => { editorLoading = null; });
  } else if (editor) {
    editor.setEnabled(state.editMode);
    markDirty('viewport');
  }
  updateUrl();
}

const appActions = {
  markDirty,
  updateUrl,
  setDayOffset,
  getCurrentDate,
  findCampaign,
  getZoom: () => engine.view.zoom,
  flyTo: (lon, lat, zoom) => engine.flyTo(lon, lat, zoom),
  flyToBbox: (bbox) => engine.fitBboxAnimated(bbox),
  closeMenus: closeAllTopMenus,
  openDetailTabIfNeeded: () => {
    state.activeTab = 'detail';
    if (state.sideCollapsed) setSideCollapsed(false);
    else switchSidebarTab(el, state, 'detail');
  },
  openTraceDetail: (item) => {
    state.selectedItem = item;
    state.activeTab = 'detail';
    if (state.sideCollapsed) setSideCollapsed(false);
    markDirty('ui');
  },
  openKeyEventDossier: (ev) => {
    state.selectedItem = null;
    state.activeTab = 'detail';
    if (state.sideCollapsed) setSideCollapsed(false);
    markDirty('ui');
  },
  startTour: (id, idx) => tourCtrl.startTour(id, idx),
  exitTour: () => tourCtrl.exitTour(),
  syncTourStop: (pan) => tourCtrl.syncTourStop(pan),
  fitTourOverview: () => tourCtrl.fitTourOverview(),
  startFigureView: (id, idx) => tourCtrl.startFigureView(id, idx),
  exitFigureView: () => tourCtrl.exitFigureView(),
  syncFigureMilestone: (pan) => tourCtrl.syncFigureMilestone(pan),
  fitFigureOverview: () => tourCtrl.fitFigureOverview(),
  setToast: (msg) => {
    if (!el.autoTourToast) return;
    if (!msg) el.autoTourToast.classList.add('hidden');
    else {
      el.autoTourToast.textContent = msg;
      el.autoTourToast.classList.remove('hidden');
    }
  },
  syncPlaybackUI: () => {
    if (el.playBtn) {
      el.playBtn.classList.toggle('playing', state.playing);
      el.playBtn.textContent = state.playing ? '❚❚' : '▶';
      el.playBtn.setAttribute('aria-label', state.playing ? t('pauseAria') : t('playAria'));
    }
    document.querySelectorAll('.mode-btn[data-mode]').forEach((b) => {
      const target = state.autoTour ? 'autoTour' : (state.viewMode === 'minimal' ? 'minimal' : 'command');
      b.classList.toggle('active', b.dataset.mode === target);
    });
  },
};

function buildCampaignMenu() {
  if (!el.campaignMenu) return;
  el.campaignMenu.innerHTML = '';
  for (const c of state.campaigns) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.role = 'option';
    btn.dataset.id = c.id;
    btn.innerHTML = `<span>${esc(c.name)}</span><span class="cm-dates">${esc(c.from_date)} — ${esc(c.to_date)}</span>`;
    btn.addEventListener('click', () => {
      if (state.tour) tourCtrl.exitTour(true);
      if (state.figureView) tourCtrl.exitFigureView(true);
      state.activeCampaignId = c.id;
      state.trailDays = c.trail_days || 15;
      engine.fitBboxAnimated(expandBboxForContext(c.bbox));
      setDayOffset(dateToOffset(c.from_date));
      closeAllTopMenus();
    });
    el.campaignMenu.appendChild(btn);
  }
}

let langSwitching = false;
async function switchLanguage(nextLang) {
  if (langSwitching || nextLang === state.lang) return;
  langSwitching = true;
  try {
    setLang(nextLang);
    applyStaticI18n();
    state.selectedItem = null;
    await loadCoreData(state, false, state.lang);
    buildCampaignMenu();
    buildFilterDrawerContent(el, state, appActions);
    buildChronicleAndTimeline(el, state);
    buildSearchIndex(state, appActions);
    updateUrl();
    markDirty('viewport', 'time', 'ui');
  } finally {
    langSwitching = false;
  }
}

function wireInteractions() {
  if (el.campaignToggle) {
    el.campaignToggle.addEventListener('click', (e) => {
      e.stopPropagation();
      setMenuOpen(el.campaignMenu, el.campaignToggle, el.campaignMenu.classList.contains('hidden'));
    });
  }
  if (el.filterToggle) {
    el.filterToggle.addEventListener('click', (e) => {
      e.stopPropagation();
      setMenuOpen(el.filterPopover, el.filterToggle, el.filterPopover.classList.contains('hidden'));
    });
  }
  document.addEventListener('click', (e) => {
    if (!e.target.closest('#campaignWidget, #filterWidget')) closeAllTopMenus();
  });

  if (el.langToggleBtn) {
    el.langToggleBtn.addEventListener('click', () => {
      switchLanguage(isEn() ? 'zh' : 'en');
    });
  }

  if (el.themeToggleBtn) {
    el.themeToggleBtn.addEventListener('click', () => {
      applyTheme(state.theme === 'dark' ? 'light' : 'dark');
      markDirty('theme', 'viewport');
    });
  }

  document.querySelectorAll('.mode-btn[data-mode]').forEach((btn) => {
    btn.addEventListener('click', () => applyViewMode(btn.dataset.mode));
  });

  // Sidebar tabs
  document.querySelectorAll('.side-tab[data-tab]').forEach((btn) => {
    btn.addEventListener('click', () => switchSidebarTab(el, state, btn.dataset.tab));
  });

  // Key ribbon actions
  if (el.krBtn) {
    el.krBtn.addEventListener('click', () => appActions.openKeyEventDossier());
  }
  if (el.krHint) {
    el.krHint.addEventListener('click', () => appActions.openKeyEventDossier());
  }
  if (el.krClose) {
    el.krClose.addEventListener('click', () => {
      state.dismissedKeyEventId = el.keyRibbon.dataset.eventId || null;
      el.keyRibbon.classList.add('hidden');
    });
  }

  // Chart mode tabs
  document.querySelectorAll('[data-chartmode]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.chartMode = btn.dataset.chartmode;
      document.querySelectorAll('[data-chartmode]').forEach((b) => b.classList.toggle('active', b === btn));
      markDirty('ui');
    });
  });

  // Deploy faction tabs
  document.querySelectorAll('[data-deployfaction]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.deployFaction = btn.dataset.deployfaction;
      document.querySelectorAll('[data-deployfaction]').forEach((b) => b.classList.toggle('active', b === btn));
      markDirty('ui');
    });
  });

  // Chronicle scope tabs
  document.querySelectorAll('[data-chrscope]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.chronicleScope = btn.dataset.chrscope;
      document.querySelectorAll('[data-chrscope]').forEach((b) => b.classList.toggle('active', b === btn));
      markDirty('ui');
    });
  });

  // Map pan / pinch / wheel / hover admin
  let dragging = false;
  let lastX = 0;
  let lastY = 0;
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

  let hoverRaf = null;
  let hoverEvt = null;
  const clearHoverAdmin = () => {
    if (state.admin.hoverCounty || state.admin.hoverProvince) {
      state.admin.hoverCounty = null;
      state.admin.hoverProvince = null;
      renderAdminCanvas(el.adminCanvas, engine, state.admin, state.layers.admin, state.theme);
    }
    if (el.hoverAdminHud) el.hoverAdminHud.classList.add('hidden');
  };
  const processHoverAdmin = () => {
    hoverRaf = null;
    if (!hoverEvt || dragging || activePointers.size > 0 || hoverEvt.pointerType === 'touch' || !state.layers.admin) {
      clearHoverAdmin();
      return;
    }
    if (hoverEvt.target && hoverEvt.target.closest('.map-legend, .map-br-dock, .toggle-side-btn, .key-ribbon, .map-compass, .edit-bar, .edit-popover')) {
      clearHoverAdmin();
      return;
    }
    ensureCountiesLoaded(state, () => markDirty('viewport'));
    const rect = el.mapBox.getBoundingClientRect();
    const [lon, lat] = engine.screenToLonLat(hoverEvt.clientX - rect.left, hoverEvt.clientY - rect.top);
    const hit = locateModernAdminDetail(state.admin, lon, lat);
    const changed = state.admin.hoverCounty !== hit.county || state.admin.hoverProvince !== hit.province;
    state.admin.hoverCounty = hit.county;
    state.admin.hoverProvince = hit.province;
    if (changed) {
      renderAdminCanvas(el.adminCanvas, engine, state.admin, state.layers.admin, state.theme);
    }
    if (el.hoverAdminHud) {
      if (hit.label) {
        const lmBadge = hit.county && hit.county._lm ? `<span class="ha-tag">${esc(t('hoverLmBadge'))}</span>` : '';
        el.hoverAdminHud.innerHTML = `<span>${esc(t('hoverAdminPrefix'))}${esc(hit.label)}</span>${lmBadge}<span class="ha-coord">${lon.toFixed(2)}°E, ${lat.toFixed(2)}°N</span>`;
        el.hoverAdminHud.classList.remove('hidden');
      } else {
        el.hoverAdminHud.classList.add('hidden');
      }
    }
  };

  el.mapBox.addEventListener('pointerdown', (e) => {
    if (e.target.closest('.map-legend, .map-br-dock, .toggle-side-btn, .key-ribbon, .map-compass, .edit-bar, .edit-popover, #gEditor')) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    if (state.playing) state.manualCameraUntil = Date.now() + 6000;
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
          markDirty('viewport');
        }
        return;
      }
      if (dragging) {
        engine.panBy(e.clientX - lastX, e.clientY - lastY);
        lastX = e.clientX;
        lastY = e.clientY;
        clearHoverAdmin();
        markDirty('viewport');
        return;
      }
    }
    if (e.pointerType !== 'touch') {
      hoverEvt = e;
      if (!hoverRaf) hoverRaf = requestAnimationFrame(processHoverAdmin);
    }
  });

  el.mapBox.addEventListener('pointerleave', () => { hoverEvt = null; clearHoverAdmin(); });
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
    if (e.target.closest('.map-legend, .edit-bar, .edit-popover')) return;
    e.preventDefault();
    if (state.playing) state.manualCameraUntil = Date.now() + 6000;
    const r = el.mapBox.getBoundingClientRect();
    engine.zoomAt(e.clientX - r.left, e.clientY - r.top, -e.deltaY * 0.0022);
    markDirty('viewport');
  }, { passive: false });

  el.mapBox.addEventListener('dblclick', (e) => {
    if (e.target.closest('.map-legend, .map-br-dock, .toggle-side-btn, .key-ribbon, .edit-bar, .edit-popover, #gEditor')) return;
    const r = el.mapBox.getBoundingClientRect();
    engine.zoomAt(e.clientX - r.left, e.clientY - r.top, 0.85);
    markDirty('viewport');
  });

  wireTimeline(el, state, (off) => setDayOffset(off));

  el.playBtn.addEventListener('click', () => tourCtrl.setPlaying(!state.playing, false));
  el.speedBtn.addEventListener('click', () => {
    state.speedDaysPerSec = state.speedDaysPerSec === 1 ? 3 : state.speedDaysPerSec === 3 ? 7 : 1;
    el.speedBtn.textContent = t('speedFmt', { n: state.speedDaysPerSec });
    if (state.playing) tourCtrl.setPlaying(true, state.autoTour);
  });
  el.prevEventBtn.addEventListener('click', () => tourCtrl.stepMajorEvent(-1));
  el.nextEventBtn.addEventListener('click', () => tourCtrl.stepMajorEvent(1));

  if (el.zoomInBtn) {
    el.zoomInBtn.addEventListener('click', () => {
      if (state.playing) state.manualCameraUntil = Date.now() + 6000;
      engine.zoomAt(engine.width / 2, engine.height / 2, 0.75);
      markDirty('viewport');
    });
  }
  if (el.zoomOutBtn) {
    el.zoomOutBtn.addEventListener('click', () => {
      if (state.playing) state.manualCameraUntil = Date.now() + 6000;
      engine.zoomAt(engine.width / 2, engine.height / 2, -0.75);
      markDirty('viewport');
    });
  }
  el.resetViewBtn.addEventListener('click', () => {
    state.activeCampaignId = null;
    if (state.playing) state.manualCameraUntil = Date.now() + 6000;
    engine.fitBboxAnimated(DEFAULT_BBOX);
    updateUrl();
  });

  if (el.toggleSideBtn) el.toggleSideBtn.addEventListener('click', () => setSideCollapsed(!state.sideCollapsed));
  if (el.mobileSideBtn) el.mobileSideBtn.addEventListener('click', () => setSideCollapsed(!state.sideCollapsed));
  if (el.sideSheetCloseBtn) el.sideSheetCloseBtn.addEventListener('click', () => setSideCollapsed(true));
  if (el.drawerBackdrop) el.drawerBackdrop.addEventListener('click', () => setSideCollapsed(true));

  if (el.legendCollapseBtn && el.mapLegend) {
    el.legendCollapseBtn.addEventListener('click', () => {
      const collapsed = el.mapLegend.classList.toggle('is-collapsed');
      el.legendCollapseBtn.textContent = collapsed ? t('legendExpand') : t('legendCollapse');
      el.legendCollapseBtn.setAttribute('aria-expanded', collapsed ? 'false' : 'true');
    });
  }

  if (el.editModeBtn) {
    el.editModeBtn.addEventListener('click', () => toggleEditMode(!state.editMode));
  }

  wireFilterDrawer(el, state, appActions);

  document.addEventListener('keydown', (e) => {
    const tag = (e.target.tagName || '').toLowerCase();
    const inInput = tag === 'input' || tag === 'textarea' || tag === 'select';
    if (e.key === 'Escape') {
      if (searchModal && searchModal.isOpen()) { searchModal.close(); return; }
      closeAllTopMenus();
      tourCtrl.exitTour();
      tourCtrl.exitFigureView();
      if (state.highlightUnitId) { state.highlightUnitId = null; markDirty('viewport', 'ui'); }
      return;
    }
    if ((e.key === '/' && !inInput) || ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k')) {
      e.preventDefault();
      if (searchModal) searchModal.open();
      return;
    }
    if (inInput || (searchModal && searchModal.isOpen())) return;
    if (e.key === 'ArrowLeft') {
      e.preventDefault();
      if (state.tour || state.figureView) tourCtrl.stepMajorEvent(-1);
      else setDayOffset(state.dayOffset - (e.shiftKey ? 7 : 1));
    } else if (e.key === 'ArrowRight') {
      e.preventDefault();
      if (state.tour || state.figureView) tourCtrl.stepMajorEvent(1);
      else setDayOffset(state.dayOffset + (e.shiftKey ? 7 : 1));
    } else if (e.code === 'Space') {
      e.preventDefault();
      tourCtrl.setPlaying(!state.playing, false);
    }
  });

  const handleViewportResize = () => {
    syncDrawerBackdrop();
    const r = el.mapBox.getBoundingClientRect();
    engine.resize(r.width, r.height);
    markDirty('viewport');
  };
  window.addEventListener('resize', handleViewportResize);
  window.addEventListener('orientationchange', () => setTimeout(handleViewportResize, 220));
}

async function init() {
  const ids = [
    'mapBox', 'terrainCanvas', 'adminCanvas', 'gGrid', 'gHydro', 'gBarriers', 'gManeuvers',
    'gOverlays', 'gTracks', 'gUnits', 'gTour', 'gFigure', 'gLabels', 'gEditor',
    'campaignWidget', 'campaignToggle', 'campaignCurrentName', 'campaignCurrentDates', 'campaignMenu',
    'filterWidget', 'filterToggle', 'filterPopover', 'tourMenuList', 'figuresMenuList', 'corpsList',
    'corpsAllBtn', 'corpsCentralBtn', 'trailGroup', 'searchTriggerBtn', 'langToggleBtn', 'themeToggleBtn',
    'searchBackdrop', 'cmdSearchInput', 'cmdSearchResults', 'searchCloseBtn',
    'keyRibbon', 'krTag', 'krBtn', 'krHint', 'krClose', 'autoTourToast',
    'mapLegend', 'legendCollapseBtn', 'legendStageKicker', 'legendUnits',
    'zoomInBtn', 'zoomOutBtn', 'resetViewBtn', 'scaleLabel', 'scaleLine',
    'toggleSideBtn', 'drawerBackdrop', 'sideSheetCloseBtn', 'mobileSideBtn',
    'tileStatus', 'hoverAdminHud',
    'sitDate', 'sitCampaign', 'sitSummary', 'sitMetrics', 'elevChart', 'chartLegend',
    'sitBarriers', 'battleComparisonSec', 'deployTabBadge', 'corpsDeployCount', 'corpsDeployList',
    'chronicleList', 'detailContainer',
    'playBtn', 'speedBtn', 'timelineRail', 'railHoverTip', 'stageBands', 'eventDots',
    'railHandle', 'railBubble', 'railTicks', 'prevEventBtn', 'nextEventBtn', 'dateLabel', 'editModeBtn',
  ];
  for (const id of ids) el[id] = $(id);

  el.timelineRail.setAttribute('aria-valuemax', String(dateToOffset('1936-10-22')));

  initLangFromUrl();

  let savedTheme = 'light';
  try { savedTheme = localStorage.getItem('lm-theme') || 'light'; } catch { /* ignore */ }
  applyTheme(savedTheme);
  applyStaticI18n();

  setFlushHandler(flushRender);

  engine = new TileEngine(el.terrainCanvas, {
    onTileUpdate: () => markDirty('viewport'),
    onCameraMove: () => markDirty('viewport'),
  });
  tourCtrl = createTourController(state, engine, appActions);
  searchModal = createSearchModal(el, state);

  wireInteractions();
  if (isOverlayDrawerViewport()) setSideCollapsed(true);
  if (isPhoneViewport() && el.mapLegend && el.legendCollapseBtn) {
    el.mapLegend.classList.add('is-collapsed');
    el.legendCollapseBtn.textContent = t('legendExpand');
    el.legendCollapseBtn.setAttribute('aria-expanded', 'false');
  }

  const rect = el.mapBox.getBoundingClientRect();
  engine.resize(rect.width, rect.height);
  engine.fitBbox(DEFAULT_BBOX);

  const params = new URLSearchParams(location.search);
  const preferFresh = params.get('edit') === '1';

  try {
    await loadCoreData(state, preferFresh, state.lang);
  } catch (err) {
    if (el.sitSummary) el.sitSummary.textContent = t('loadError', { msg: err.message });
    return;
  }

  buildCampaignMenu();
  buildFilterDrawerContent(el, state, appActions);
  buildChronicleAndTimeline(el, state);
  buildSearchIndex(state, appActions);

  const trail = parseInt(params.get('trail') || '', 10);
  if ([0, 7, 15, 30].includes(trail)) state.trailDays = trail;

  const campId = params.get('campaign');
  if (campId) {
    const hit = state.campaigns.find((c) => c.id === campId);
    if (hit) {
      state.activeCampaignId = hit.id;
      engine.fitBbox(expandBboxForContext(hit.bbox));
      state.dayOffset = dateToOffset(hit.from_date);
    }
  }
  if (params.get('date')) state.dayOffset = dateToOffset(params.get('date'));
  if (params.get('edit') === '1') await toggleEditMode(true);

  const figId = params.get('figure');
  if (figId && state.figuresById.has(figId)) {
    tourCtrl.startFigureView(figId, 0);
    return;
  }
  const rawTourId = params.get('tour');
  if (rawTourId) {
    tourCtrl.startTour(rawTourId, 0);
    return;
  }

  markDirty('viewport', 'time', 'ui');
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
else init();
