/* Long March Sandbox — Spatial Grid Index for Modern China Admin Lookups (MIT) */
import { pointInRing } from '../core/geo.js';

export const PROV_NAME_FIX = {
  'Ningxia Ningxia Hui Autonomous Region': '宁夏回族自治区',
  'Guangzhou Province': '广东省',
};

export function normalizeProvName(name) {
  return PROV_NAME_FIX[name] || name;
}

export function buildCountyGrid(counties) {
  const grid = new Map();
  for (const c of counties || []) {
    const b = c.b;
    const x0 = Math.floor(b[0]);
    const x1 = Math.floor(b[2]);
    const y0 = Math.floor(b[1]);
    const y1 = Math.floor(b[3]);
    for (let gx = x0; gx <= x1; gx += 1) {
      for (let gy = y0; gy <= y1; gy += 1) {
        const key = `${gx},${gy}`;
        let bucket = grid.get(key);
        if (!bucket) {
          bucket = [];
          grid.set(key, bucket);
        }
        bucket.push(c);
      }
    }
  }
  return grid;
}

export function locateModernAdminDetail(admin, lon, lat) {
  if (!admin || !Number.isFinite(lon) || !Number.isFinite(lat)) {
    return { province: null, county: null, label: null };
  }
  let prov = null;
  for (const p of admin.provinces || []) {
    const b = p.b;
    if (lon < b[0] || lon > b[2] || lat < b[1] || lat > b[3]) continue;
    if (p.r.some((ring) => pointInRing(lon, lat, ring))) {
      prov = normalizeProvName(p.n);
      break;
    }
  }
  let county = null;
  const candidates = admin.countyGrid
    ? (admin.countyGrid.get(`${Math.floor(lon)},${Math.floor(lat)}`) || [])
    : (admin.counties || []);
  for (const c of candidates) {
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

export function locateModernAdmin(admin, lon, lat) {
  return locateModernAdminDetail(admin, lon, lat).label;
}

export function computeRelatedCounties(state) {
  const counties = state.admin.counties;
  if (!counties || !counties.length || !state.tracks.length) return;
  const coords = [];
  for (const tr of state.tracks) {
    const u = state.unitsById.get(tr.unit_id);
    if (u && u.faction !== 'red') continue;
    for (const pt of tr.points || []) coords.push([pt.lon, pt.lat]);
  }
  for (const ev of state.keyEvents || []) coords.push([ev.lon, ev.lat]);
  for (const fig of state.figures || []) {
    for (const m of fig.milestones || []) coords.push([m.lon, m.lat]);
  }

  const matched = new Set();
  const grid = state.admin.countyGrid;
  for (let i = 0; i < coords.length; i += 1) {
    const [lon, lat] = coords[i];
    const bucket = grid ? (grid.get(`${Math.floor(lon)},${Math.floor(lat)}`) || []) : counties;
    for (const c of bucket) {
      if (matched.has(c)) continue;
      const b = c.b;
      if (lon < b[0] || lon > b[2] || lat < b[1] || lat > b[3]) continue;
      if (c.r.some((ring) => pointInRing(lon, lat, ring))) matched.add(c);
    }
  }

  const related = [];
  for (const c of counties) {
    c._lm = matched.has(c);
    if (c._lm) related.push(c);
  }
  state.admin.relatedCounties = related;
}
