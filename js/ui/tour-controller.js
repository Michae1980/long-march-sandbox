/* Long March Sandbox — Route Tour, Figure Perspective & Dynamic Playback Camera Controller (MIT) */
import { dateToOffset, expandBboxForTheater, MAIN_ROUTES, TOTAL_DAYS } from '../core/geo.js';
import { t } from '../core/i18n.js';
import { interpolateAtDate } from '../map/tactical-layer.js';

function getPrimaryRouteForDate(state, currentDate, camp) {
  if (state.highlightUnitId && MAIN_ROUTES.has(state.highlightUnitId)) return state.highlightUnitId;
  if (camp && camp.id === 'red2-red4-west') return 'red-2';
  if (currentDate > '1935-10-22' && currentDate < '1936-07-01') return 'red-2';
  return 'red-1-hq';
}

export function computeLocalTheaterBbox(state, currentDate, camp) {
  const primaryId = getPrimaryRouteForDate(state, currentDate, camp);
  const primaryTrack = state.tracksByUnitId.get(primaryId) || state.tracksByUnitId.get('red-1-hq');
  const primaryPos = primaryTrack ? interpolateAtDate(primaryTrack.points, currentDate) : null;

  let minLon = 999;
  let minLat = 999;
  let maxLon = -999;
  let maxLat = -999;
  let count = 0;

  const includePt = (lon, lat) => {
    minLon = Math.min(minLon, lon);
    minLat = Math.min(minLat, lat);
    maxLon = Math.max(maxLon, lon);
    maxLat = Math.max(maxLat, lat);
    count += 1;
  };

  if (primaryPos) {
    includePt(primaryPos.lon, primaryPos.lat);
    // Include recent 12-day advancing tail of primary route so direction of march stays in frame
    if (primaryTrack) {
      for (const pt of primaryTrack.points) {
        if (pt.date <= currentDate && Math.abs(pt.lon - primaryPos.lon) <= 3.2 && Math.abs(pt.lat - primaryPos.lat) <= 2.4) {
          if (dateToOffset(currentDate) - dateToOffset(pt.date) <= 14) {
            includePt(pt.lon, pt.lat);
          }
        }
      }
    }
    // Include nearby active corps & KMT pursuers around the active spearhead (~3.5° lon / ~2.5° lat)
    for (const tr of state.tracks) {
      const u = state.unitsById.get(tr.unit_id);
      if (!u || u.id === primaryId) continue;
      if (u.faction === 'red' && (!state.layers.red || state.visibleUnits[u.id] === false)) continue;
      if (u.faction === 'kmt' && !state.layers.kmt) continue;
      const pos = interpolateAtDate(tr.points, currentDate);
      if (!pos) continue;
      if (Math.abs(pos.lon - primaryPos.lon) <= 3.6 && Math.abs(pos.lat - primaryPos.lat) <= 2.6) {
        includePt(pos.lon, pos.lat);
      }
    }
  }

  // Blend in compact campaign theater bbox (if stage bbox isn't nationwide)
  if (camp && Array.isArray(camp.bbox) && (camp.bbox[2] - camp.bbox[0]) <= 6.5) {
    includePt(camp.bbox[0], camp.bbox[1]);
    includePt(camp.bbox[2], camp.bbox[3]);
  }

  if (!count && camp && Array.isArray(camp.bbox)) {
    return expandBboxForTheater(camp.bbox);
  }
  if (!count) return [102.0, 24.5, 114.0, 34.0];
  return expandBboxForTheater([minLon, minLat, maxLon, maxLat]);
}

function isOutsideInnerViewport(engine, lon, lat, marginRatio = 0.19) {
  const [sx, sy] = engine.lonLatToScreen(lon, lat);
  const mx = engine.width * marginRatio;
  const my = engine.height * marginRatio;
  return sx < mx || sx > engine.width - mx || sy < my || sy > engine.height - my;
}

export function createTourController(state, engine, actions) {
  let playTimer = null;

  function startTour(unitId, startIndex = 0) {
    const tr = state.tracksByUnitId.get(unitId);
    const unit = state.unitsById.get(unitId);
    if (!tr || !unit || !tr.points.length) return;
    stopPlayback();
    state.figureView = null;
    state.selectedItem = null;
    state.tour = { unitId, index: Math.max(0, Math.min(tr.points.length - 1, startIndex)) };
    state.highlightUnitId = unitId;
    state.trailDays = 0;
    state.activeTab = 'detail';
    actions.openDetailTabIfNeeded();
    syncTourStop(true);
  }

  function exitTour(silent = false) {
    if (!state.tour) return;
    state.tour = null;
    if (!state.figureView) state.highlightUnitId = null;
    if (!silent) {
      actions.markDirty('viewport', 'time', 'ui');
      actions.updateUrl();
    }
  }

  function syncTourStop(panToStop = true) {
    if (!state.tour) return;
    const tr = state.tracksByUnitId.get(state.tour.unitId);
    const unit = state.unitsById.get(state.tour.unitId);
    if (!tr || !unit) { exitTour(); return; }
    const idx = Math.max(0, Math.min(tr.points.length - 1, state.tour.index));
    state.tour.index = idx;
    const pt = tr.points[idx];
    state.dayOffset = dateToOffset(pt.date);
    if (panToStop) {
      engine.flyTo(pt.lon, pt.lat, Math.max(engine.view.zoom, 7.2));
    }
    actions.markDirty('viewport', 'time', 'ui');
    actions.updateUrl();
  }

  function fitTourOverview() {
    if (!state.tour) return;
    const tr = state.tracksByUnitId.get(state.tour.unitId);
    if (!tr || !tr.points.length) return;
    let minLon = 999; let minLat = 999; let maxLon = -999; let maxLat = -999;
    for (const p of tr.points) {
      minLon = Math.min(minLon, p.lon);
      minLat = Math.min(minLat, p.lat);
      maxLon = Math.max(maxLon, p.lon);
      maxLat = Math.max(maxLat, p.lat);
    }
    engine.fitBboxAnimated([minLon - 1.2, minLat - 1.0, maxLon + 1.2, maxLat + 1.0]);
  }

  function startFigureView(figureId, startIndex = 0) {
    const fig = state.figuresById.get(figureId);
    if (!fig || !fig.milestones || !fig.milestones.length) return;
    stopPlayback();
    state.tour = null;
    state.selectedItem = null;
    state.figureView = { figureId, index: Math.max(0, Math.min(fig.milestones.length - 1, startIndex)) };
    state.highlightUnitId = fig.route_id && state.unitsById.has(fig.route_id) ? fig.route_id : null;
    state.trailDays = 0;
    state.activeTab = 'detail';
    actions.openDetailTabIfNeeded();
    syncFigureMilestone(true);
  }

  function exitFigureView(silent = false) {
    if (!state.figureView) return;
    state.figureView = null;
    if (!state.tour) state.highlightUnitId = null;
    if (!silent) {
      actions.markDirty('viewport', 'time', 'ui');
      actions.updateUrl();
    }
  }

  function syncFigureMilestone(panToStop = true) {
    if (!state.figureView) return;
    const fig = state.figuresById.get(state.figureView.figureId);
    if (!fig || !fig.milestones.length) { exitFigureView(); return; }
    const idx = Math.max(0, Math.min(fig.milestones.length - 1, state.figureView.index));
    state.figureView.index = idx;
    const m = fig.milestones[idx];
    state.dayOffset = dateToOffset(m.date);
    if (panToStop) {
      engine.flyTo(m.lon, m.lat, Math.max(engine.view.zoom, 7.0));
    }
    actions.markDirty('viewport', 'time', 'ui');
    actions.updateUrl();
  }

  function fitFigureOverview() {
    if (!state.figureView) return;
    const fig = state.figuresById.get(state.figureView.figureId);
    if (!fig || !fig.milestones.length) return;
    let minLon = 999; let minLat = 999; let maxLon = -999; let maxLat = -999;
    for (const m of fig.milestones) {
      minLon = Math.min(minLon, m.lon);
      minLat = Math.min(minLat, m.lat);
      maxLon = Math.max(maxLon, m.lon);
      maxLat = Math.max(maxLat, m.lat);
    }
    engine.fitBboxAnimated([minLon - 1.5, minLat - 1.2, maxLon + 1.5, maxLat + 1.2]);
  }

  function stepMajorEvent(dir) {
    if (state.tour) {
      state.tour.index += dir;
      syncTourStop(true);
      return;
    }
    if (state.figureView) {
      state.figureView.index += dir;
      syncFigureMilestone(true);
      return;
    }
    if (!state.majorEvents.length) {
      actions.setDayOffset(state.dayOffset + dir * 7);
      return;
    }
    if (dir > 0) {
      const next = state.majorEvents.find((ev) => ev.offset > state.dayOffset);
      if (next) actions.setDayOffset(next.offset);
    } else {
      for (let i = state.majorEvents.length - 1; i >= 0; i -= 1) {
        if (state.majorEvents[i].offset < state.dayOffset) {
          actions.setDayOffset(state.majorEvents[i].offset);
          return;
        }
      }
    }
  }

  function followBattlefieldCamera(forceMove = false) {
    const curDate = actions.getCurrentDate();
    const camp = actions.findCampaign(curDate);
    const campChanged = !!(camp && camp.id !== state.lastCameraCampId);

    // Pause automatic camera briefly if the user just dragged/zoomed manually (unless stage changed or play just started)
    if (!forceMove && !campChanged && Date.now() < state.manualCameraUntil) return;

    const primaryId = getPrimaryRouteForDate(state, curDate, camp);
    const primaryTrack = state.tracksByUnitId.get(primaryId) || state.tracksByUnitId.get('red-1-hq');
    const primaryPos = primaryTrack ? interpolateAtDate(primaryTrack.points, curDate) : null;
    const outOfInner = primaryPos ? isOutsideInnerViewport(engine, primaryPos.lon, primaryPos.lat, 0.19) : false;
    const duePeriodic = Math.abs(state.dayOffset - state.lastCameraOffset) >= 12;

    if (forceMove || campChanged || outOfInner || duePeriodic) {
      const bbox = computeLocalTheaterBbox(state, curDate, camp);
      engine.fitBboxAnimated(bbox, 56, campChanged || forceMove ? 680 : 540);
      state.lastCameraCampId = camp ? camp.id : null;
      state.lastCameraOffset = state.dayOffset;
    }
  }

  function setPlaying(on, isAutoTour = false) {
    state.playing = !!on;
    state.autoTour = !!(on && isAutoTour);
    if (!on) {
      state.autoTourPauseUntil = 0;
      actions.setToast(null);
    }
    if (playTimer) clearInterval(playTimer);
    playTimer = null;
    actions.syncPlaybackUI();
    if (!on) return;

    // Immediately frame the active local battlefield when playback begins
    state.manualCameraUntil = 0;
    state.lastCameraCampId = null;
    state.lastCameraOffset = -999;
    followBattlefieldCamera(true);

    if (state.autoTour) {
      const initCamp = actions.findCampaign(actions.getCurrentDate());
      if (initCamp) actions.setToast(t('autoTourStageToast', { name: initCamp.name }));
    }

    const tickMs = Math.round(1000 / state.speedDaysPerSec);
    playTimer = setInterval(() => {
      const now = Date.now();
      if (state.autoTour && state.autoTourPauseUntil > now) return;

      if (state.dayOffset >= TOTAL_DAYS) {
        if (state.autoTour) {
          state.autoTourVisitedEvents.clear();
          state.autoTourLastCampId = null;
        }
        state.lastCameraCampId = null;
        state.lastCameraOffset = -999;
        actions.setDayOffset(0);
      } else {
        actions.setDayOffset(state.dayOffset + 1);
      }

      const curDate = actions.getCurrentDate();
      const camp = actions.findCampaign(curDate);

      if (state.autoTour) {
        if (camp && camp.id !== state.autoTourLastCampId) {
          state.autoTourLastCampId = camp.id;
          actions.setToast(t('autoTourStageToast', { name: camp.name }));
        }
        const hitEv = state.keyEvents.find((ev) => ev.date === curDate && !state.autoTourVisitedEvents.has(ev.id));
        if (hitEv) {
          state.autoTourVisitedEvents.add(hitEv.id);
          state.autoTourPauseUntil = now + 3500;
          engine.flyTo(hitEv.lon, hitEv.lat, Math.max(engine.view.zoom, 7.2), 550);
          actions.setToast(`${hitEv.date} · ${hitEv.title}`);
          return;
        }
        if (state.autoTourPauseUntil > 0 && now >= state.autoTourPauseUntil) {
          state.autoTourPauseUntil = 0;
          actions.setToast(camp ? t('autoTourStageToast', { name: camp.name }) : null);
        }
      }

      followBattlefieldCamera(false);
    }, tickMs);
  }

  function stopPlayback() {
    if (state.playing) setPlaying(false, false);
  }

  return {
    startTour,
    exitTour,
    syncTourStop,
    fitTourOverview,
    startFigureView,
    exitFigureView,
    syncFigureMilestone,
    fitFigureOverview,
    stepMajorEvent,
    setPlaying,
    stopPlayback,
  };
}
