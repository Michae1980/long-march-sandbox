/* Long March Sandbox — Bundle & Lazy Asset Loader (MIT) */
import { buildCountyGrid, computeRelatedCounties } from './admin-index.js';

async function fetchJson(url, optional = false) {
  try {
    const resp = await fetch(url);
    if (!resp.ok) {
      if (optional) return null;
      throw new Error(`HTTP ${resp.status} for ${url}`);
    }
    return await resp.json();
  } catch (err) {
    if (optional) return null;
    throw err;
  }
}

function hydrateState(state, docs) {
  const { unitsDoc, barriersDoc, hydroDoc, campaignsDoc, keyEventsDoc, figuresDoc, quotesDoc, refDoc, provincesDoc, tracks } = docs;
  state.units = unitsDoc?.units || [];
  state.unitsById = new Map(state.units.map((u) => [u.id, u]));
  for (const u of state.units) {
    if (u.faction === 'red' && u.id !== 'red-1' && !(u.id in state.visibleUnits)) {
      state.visibleUnits[u.id] = true;
    }
  }
  state.barriers = barriersDoc?.barriers || [];
  state.rivers = hydroDoc?.rivers || [];
  state.campaigns = campaignsDoc?.campaigns || [];
  state.keyEvents = keyEventsDoc?.events || [];
  state.figures = figuresDoc?.figures || [];
  state.figuresById = new Map(state.figures.map((f) => [f.id, f]));
  state.quotes = quotesDoc?.quotes || [];
  state.videoRefMeta = refDoc || null;
  state.videoRefs = refDoc?.videos || [];
  state.admin.provinces = provincesDoc?.items || [];
  state.tracks = tracks || [];
  state.tracksByUnitId = new Map(state.tracks.map((t) => [t.unit_id, t]));
}

export async function loadCoreData(state, preferFreshFiles = false, lang = 'zh') {
  if (!preferFreshFiles) {
    const primaryUrl = lang === 'en' ? 'data/bundle.en.json' : 'data/bundle.json';
    let bundle = await fetchJson(primaryUrl, true);
    if (!bundle && lang === 'en') {
      bundle = await fetchJson('data/bundle.json', true);
    }
    if (bundle && bundle.units && Array.isArray(bundle.tracks)) {
      hydrateState(state, {
        unitsDoc: bundle.units,
        barriersDoc: bundle.barriers,
        hydroDoc: bundle.hydro,
        campaignsDoc: bundle.campaigns,
        keyEventsDoc: bundle.keyEvents,
        figuresDoc: bundle.figures,
        quotesDoc: bundle.quotes,
        refDoc: bundle.references,
        provincesDoc: bundle.provinces,
        tracks: bundle.tracks,
      });
      return;
    }
  }

  // Fallback or ?edit=1 mode: fetch individual source-of-truth files
  const unitsDoc = await fetchJson('data/units.json');
  const trackUnitIds = (unitsDoc.units || []).filter((u) => u.id !== 'red-1').map((u) => u.id);
  const [barriersDoc, hydroDoc, campaignsDoc, provincesDoc, refDoc, keyEventsDoc, figuresDoc, quotesDoc, ...tracks] = await Promise.all([
    fetchJson('data/barriers.json'),
    fetchJson('data/hydro.json'),
    fetchJson('data/campaigns.json'),
    fetchJson('data/admin/provinces.json', true),
    fetchJson('data/references.json', true),
    fetchJson('data/key-events.json', true),
    fetchJson('data/figures.json', true),
    fetchJson('data/quotes.json', true),
    ...trackUnitIds.map((id) => fetchJson(`data/tracks/${id}.json`, true)),
  ]);

  hydrateState(state, {
    unitsDoc,
    barriersDoc,
    hydroDoc,
    campaignsDoc,
    keyEventsDoc,
    figuresDoc,
    quotesDoc,
    refDoc,
    provincesDoc,
    tracks: tracks.filter(Boolean),
  });
}

export function ensureCountiesLoaded(state, onLoaded) {
  if (state.admin.counties || state.admin.countiesLoading) return;
  state.admin.countiesLoading = true;
  fetchJson('data/admin/counties.json', true)
    .then((doc) => {
      const items = doc && Array.isArray(doc.items) ? doc.items : [];
      state.admin.counties = items;
      state.admin.countyGrid = buildCountyGrid(items);
      state.admin.countiesLoading = false;
      computeRelatedCounties(state);
      if (onLoaded) onLoaded();
    })
    .catch(() => {
      state.admin.counties = [];
      state.admin.countyGrid = new Map();
      state.admin.relatedCounties = [];
      state.admin.countiesLoading = false;
    });
}

export function ensureOverlaysLoaded(state, onLoaded) {
  if (state.overlays || state.overlaysLoading) return;
  state.overlaysLoading = true;
  const files = [
    'data/overlays/red-7-vanguard.json',
    'data/overlays/baozuo-campaign.json',
  ];
  Promise.all(files.map((f) => fetchJson(f, true)))
    .then((docs) => {
      state.overlays = docs.filter(Boolean);
      state.overlaysLoading = false;
      if (onLoaded) onLoaded();
    })
    .catch(() => {
      state.overlays = [];
      state.overlaysLoading = false;
    });
}
