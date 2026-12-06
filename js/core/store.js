/* Long March Sandbox — Centralized State & Dirty-Flag Scheduler (MIT) */
import { MAIN_ROUTES, offsetToDate } from './geo.js';

export const state = {
  lang: 'zh',              // 'zh' | 'en'
  dayOffset: 0,
  trailDays: 15,
  theme: 'light',          // 'light' | 'dark'
  viewMode: 'command',     // 'command' | 'minimal' | 'autoTour'
  activeTab: 'situation',  // 'situation' | 'deploy' | 'chronicle' | 'detail'
  layers: {
    red: true,
    kmt: true,
    barriers: true,
    maneuvers: true,
    terrain: true,
    admin: true,
    grid: true,
    deepOverlay: false,
    videoRef: false,
  },
  visibleUnits: {},        // Populated dynamically from data/units.json
  highlightUnitId: null,
  sideCollapsed: false,
  deployFaction: 'all',    // 'all' | 'red' | 'kmt'
  chronicleScope: 'stage', // 'stage' | 'all'
  chartMode: 'elev',       // 'elev' | 'strength' | 'compare'
  tour: null,              // { unitId, index } | null
  figureView: null,        // { figureId, index } | null
  selectedItem: null,      // { type, unit?, data } | null
  dismissedKeyEventId: null,
  playing: false,
  autoTour: false,
  autoTourPauseUntil: 0,
  autoTourVisitedEvents: new Set(),
  autoTourLastCampId: null,
  manualCameraUntil: 0,
  lastCameraCampId: null,
  lastCameraOffset: -999,
  speedDaysPerSec: 3,

  // Loaded datasets
  units: [],
  unitsById: new Map(),
  tracks: [],
  tracksByUnitId: new Map(),
  barriers: [],
  rivers: [],
  campaigns: [],
  keyEvents: [],
  figures: [],
  figuresById: new Map(),
  quotes: [],
  overlays: null,
  overlaysLoading: false,
  videoRefMeta: null,
  videoRefs: [],
  majorEvents: [],
  chronicleItems: [],
  searchIndex: [],
  admin: {
    provinces: [],
    counties: null,
    countyGrid: null,
    relatedCounties: [],
    hoverCounty: null,
    hoverProvince: null,
    countiesLoading: false,
  },
  activeCampaignId: null,
  editMode: false,
  lastLivePositions: [],
  lastActiveBarriers: [],
};

// Dirty-flag scheduler prevents map pan/zoom from rebuilding sidebar/timeline DOM
const dirty = new Set();
let rafId = null;
let flushCallback = null;

export function setFlushHandler(fn) {
  flushCallback = fn;
}

export function markDirty(...flags) {
  for (const f of flags) dirty.add(f);
  if (rafId || !flushCallback) return;
  rafId = requestAnimationFrame(() => {
    rafId = null;
    const snapshot = new Set(dirty);
    dirty.clear();
    flushCallback(snapshot);
  });
}

export function getCurrentDate() {
  return offsetToDate(state.dayOffset);
}

export function findCampaign(dateStr) {
  return state.campaigns.find((c) => dateStr >= c.from_date && dateStr <= c.to_date) || null;
}

export function resolveCommander(unit, dateStr) {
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

export function findQuote(place) {
  if (!place || !state.quotes.length) return null;
  return state.quotes.find((q) => place.includes(q.key)) || null;
}

export function matchVideoRefs(camp, placeText) {
  if (!state.layers.videoRef || !state.videoRefs.length) return [];
  const hits = [];
  const text = String(placeText || '');
  if (text) {
    for (const v of state.videoRefs) {
      if (Array.isArray(v.keywords) && v.keywords.some((kw) => text.includes(kw))) hits.push(v);
    }
  }
  if (!hits.length && camp) {
    for (const v of state.videoRefs) {
      if (Array.isArray(v.campaigns) && v.campaigns.includes(camp.id)) hits.push(v);
    }
  }
  return hits.slice(0, 2);
}

export function getActiveMainRouteId() {
  if (state.tour && MAIN_ROUTES.has(state.tour.unitId)) return state.tour.unitId;
  if (state.figureView) {
    const fig = state.figuresById.get(state.figureView.figureId);
    if (fig && MAIN_ROUTES.has(fig.route_id)) return fig.route_id;
  }
  if (state.highlightUnitId && MAIN_ROUTES.has(state.highlightUnitId)) return state.highlightUnitId;
  const dateStr = getCurrentDate();
  const camp = findCampaign(dateStr);
  if (camp && camp.id === 'red2-red4-west') return 'red-2';
  return 'red-1-hq';
}
