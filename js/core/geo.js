/* Long March Sandbox — Core Geography, Projection & Date Utilities (MIT) */

export const START_DATE = '1934-10-10';
export const END_DATE = '1936-10-22';
export const START_MS = new Date(`${START_DATE}T00:00:00Z`).getTime();
export const TOTAL_DAYS = Math.round((new Date(`${END_DATE}T00:00:00Z`).getTime() - START_MS) / 86400000);
export const DEFAULT_BBOX = [96.0, 20.5, 121.5, 40.5];
export const MAIN_ROUTES = new Set(['red-1-hq', 'red-4', 'red-2', 'red-25']);
export const MAJOR_ACTIVITIES = new Set(['battle', 'meeting', 'crossing', 'join', 'mountain', 'grassland']);

export const ACT_LABELS = {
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

export const BAND_COLORS = [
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

const TILE_SIZE = 256;
const D2R = Math.PI / 180;

export function toDayMs(dateStr) {
  return new Date(`${dateStr}T00:00:00Z`).getTime();
}

export function daysDiff(a, b) {
  return Math.round((toDayMs(b) - toDayMs(a)) / 86400000);
}

export function offsetToDate(offset) {
  const clamped = Math.max(0, Math.min(TOTAL_DAYS, Math.round(offset)));
  return new Date(START_MS + clamped * 86400000).toISOString().slice(0, 10);
}

export function dateToOffset(dateStr) {
  const ms = new Date(`${dateStr}T00:00:00Z`).getTime();
  if (Number.isNaN(ms)) return 0;
  return Math.max(0, Math.min(TOTAL_DAYS, Math.round((ms - START_MS) / 86400000)));
}

export function lonToWorldX(lon, zoom) {
  return ((lon + 180) / 360) * TILE_SIZE * Math.pow(2, zoom);
}

export function latToWorldY(lat, zoom) {
  const clamped = Math.max(-85.0511, Math.min(85.0511, lat));
  const sin = Math.sin(clamped * D2R);
  const y = 0.5 - Math.log((1 + sin) / (1 - sin)) / (4 * Math.PI);
  return y * TILE_SIZE * Math.pow(2, zoom);
}

export function worldToLonLat(wx, wy, zoom) {
  const scale = TILE_SIZE * Math.pow(2, zoom);
  const lon = (wx / scale) * 360 - 180;
  const n = Math.PI - (2 * Math.PI * wy) / scale;
  const lat = (180 / Math.PI) * Math.atan(0.5 * (Math.exp(n) - Math.exp(-n)));
  return [lon, lat];
}

export function haversineKm(lon1, lat1, lon2, lat2) {
  const R = 6371;
  const dLat = (lat2 - lat1) * D2R;
  const dLon = (lon2 - lon1) * D2R;
  const a = Math.sin(dLat / 2) ** 2
    + Math.cos(lat1 * D2R) * Math.cos(lat2 * D2R) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export function pointInRing(x, y, ring) {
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

export function expandBboxForContext(bbox) {
  if (!Array.isArray(bbox) || bbox.length !== 4) return DEFAULT_BBOX;
  const cx = (bbox[0] + bbox[2]) / 2;
  const cy = (bbox[1] + bbox[3]) / 2;
  const halfLon = Math.max((bbox[2] - bbox[0]) / 2 + 1.1, 2.6);
  const halfLat = Math.max((bbox[3] - bbox[1]) / 2 + 0.85, 1.8);
  return [
    Math.max(94.0, cx - halfLon),
    Math.max(20.0, cy - halfLat),
    Math.min(122.0, cx + halfLon),
    Math.min(41.0, cy + halfLat),
  ];
}

export function expandBboxForTheater(bbox) {
  if (!Array.isArray(bbox) || bbox.length !== 4) return DEFAULT_BBOX;
  const spanLon = Math.max(0.4, bbox[2] - bbox[0]);
  const spanLat = Math.max(0.3, bbox[3] - bbox[1]);
  const cx = (bbox[0] + bbox[2]) / 2;
  const cy = (bbox[1] + bbox[3]) / 2;
  const padLon = Math.max(0.75, spanLon * 0.25);
  const padLat = Math.max(0.55, spanLat * 0.25);
  const halfLon = Math.min(5.8, Math.max(1.65, spanLon / 2 + padLon));
  const halfLat = Math.min(4.0, Math.max(1.15, spanLat / 2 + padLat));
  return [
    Math.max(94.0, cx - halfLon),
    Math.max(20.0, cy - halfLat),
    Math.min(122.0, cx + halfLon),
    Math.min(41.0, cy + halfLat),
  ];
}
