#!/usr/bin/env node
/**
 * Quality gate for long-march-sandbox (zero external dependencies).
 *
 * Validates:
 *   1. Compliance files (MIT LICENSE, THIRD_PARTY_NOTICES.md, docs/prior-art.md)
 *   2. Units ORBAT integrity (unique ids, valid parents, valid date spans, sources)
 *   3. Track integrity (known unit_id, YYYY-MM-DD monotonic dates, viewport bounds,
 *      mandatory source/confidence, daily jump distance warning via Haversine)
 *   4. Barriers integrity (from_date <= breach_date <= to_date, geometry, sources)
 *   5. Campaigns integrity (valid bbox, date spans, sources)
 *   6. Key hydrography labels & coordinates
 *   7. Modern China administrative boundaries (province + county/county-level city, Public Domain / PDDL)
 *
 *   node scripts/validate.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const BBOX = [95, 22, 120, 40];
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const HEX_RE = /^#[0-9a-fA-F]{6}$/;
const CONFIDENCE = new Set(['exact', 'approx', 'disputed']);
const ACTIVITIES = new Set([
  'march', 'forced_march', 'crossing', 'battle', 'mountain',
  'grassland', 'meeting', 'rest', 'join', 'blocking', 'pursuit',
]);
const BARRIER_KINDS = new Set(['blockade_line', 'encirclement', 'garrison', 'river_defense']);

let failures = 0;
let warnings = 0;

function check(name, ok, detail = '') {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  ' + detail : ''}`);
  if (!ok) failures += 1;
}

function warn(name, detail = '') {
  console.log(`WARN  ${name}${detail ? '  ' + detail : ''}`);
  warnings += 1;
}

function readJson(relPath) {
  const full = path.join(ROOT, relPath);
  return JSON.parse(fs.readFileSync(full, 'utf8'));
}

function isValidDate(s) {
  if (typeof s !== 'string' || !DATE_RE.test(s)) return false;
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

function daysBetween(a, b) {
  const ms = new Date(`${b}T00:00:00Z`).getTime() - new Date(`${a}T00:00:00Z`).getTime();
  return Math.round(ms / 86400000);
}

function inBox(lon, lat) {
  return Number.isFinite(lon) && Number.isFinite(lat)
    && lon >= BBOX[0] && lon <= BBOX[2]
    && lat >= BBOX[1] && lat <= BBOX[3];
}

function haversineKm(lon1, lat1, lon2, lat2) {
  const R = 6371;
  const d2r = Math.PI / 180;
  const dLat = (lat2 - lat1) * d2r;
  const dLon = (lon2 - lon1) * d2r;
  const a = Math.sin(dLat / 2) ** 2
    + Math.cos(lat1 * d2r) * Math.cos(lat2 * d2r) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function main() {
  // 1. Compliance & project hygiene
  const licPath = path.join(ROOT, 'LICENSE');
  const licText = fs.existsSync(licPath) ? fs.readFileSync(licPath, 'utf8') : '';
  check('MIT LICENSE present', /MIT License/.test(licText));
  check('THIRD_PARTY_NOTICES.md present', fs.existsSync(path.join(ROOT, 'THIRD_PARTY_NOTICES.md')));
  check('docs/prior-art.md present', fs.existsSync(path.join(ROOT, 'docs', 'prior-art.md')));
  check('schema files present', ['units', 'track', 'barriers', 'campaigns', 'hydro'].every((s) =>
    fs.existsSync(path.join(ROOT, 'schema', `${s}.schema.json`)),
  ));

  // 2. Units ORBAT
  const unitsDoc = readJson('data/units.json');
  const units = Array.isArray(unitsDoc.units) ? unitsDoc.units : [];
  const unitIds = new Set();
  let unitErrors = 0;
  for (const u of units) {
    if (!u.id || unitIds.has(u.id)) unitErrors += 1;
    unitIds.add(u.id);
    if (!u.name || !['red', 'kmt'].includes(u.faction) || !HEX_RE.test(u.color || '')) unitErrors += 1;
    if (!isValidDate(u.from_date) || !isValidDate(u.to_date) || u.from_date > u.to_date) unitErrors += 1;
    if (!u.source || !u.source.trim()) unitErrors += 1;
    if (u.command_periods !== undefined) {
      if (!Array.isArray(u.command_periods) || !u.command_periods.length) unitErrors += 1;
      else {
        for (const cp of u.command_periods) {
          if (!isValidDate(cp.from_date) || !isValidDate(cp.to_date) || cp.from_date > cp.to_date) unitErrors += 1;
          if (!cp.commander || !cp.commander.trim() || !cp.source || !cp.source.trim()) unitErrors += 1;
        }
      }
    }
  }
  const badParents = units.filter((u) => u.parent_id && !unitIds.has(u.parent_id)).length;
  check('units.json schema & dates valid', units.length > 0 && unitErrors === 0, `${units.length} units`);
  check('units parent_id references resolve', badParents === 0, `${badParents} dangling`);

  // 3. Tracks
  const tracksDir = path.join(ROOT, 'data', 'tracks');
  const trackFiles = fs.existsSync(tracksDir)
    ? fs.readdirSync(tracksDir).filter((f) => f.endsWith('.json')).sort()
    : [];
  check('at least one track file exists', trackFiles.length > 0, `${trackFiles.length} file(s)`);
  let totalPoints = 0;
  let trackErrors = 0;
  let speedWarns = 0;
  for (const file of trackFiles) {
    const doc = readJson(path.join('data', 'tracks', file));
    if (!unitIds.has(doc.unit_id)) trackErrors += 1;
    const pts = Array.isArray(doc.points) ? doc.points : [];
    if (!pts.length) trackErrors += 1;
    for (let i = 0; i < pts.length; i += 1) {
      const p = pts[i];
      totalPoints += 1;
      const ok = isValidDate(p.date)
        && typeof p.place === 'string' && p.place.trim().length > 0
        && inBox(p.lon, p.lat)
        && ACTIVITIES.has(p.activity)
        && typeof p.summary === 'string' && p.summary.trim().length > 0
        && typeof p.source === 'string' && p.source.trim().length > 0
        && CONFIDENCE.has(p.confidence);
      if (!ok) trackErrors += 1;
      if (i > 0 && isValidDate(pts[i - 1].date) && isValidDate(p.date)) {
        if (p.date < pts[i - 1].date) trackErrors += 1;
        const dd = daysBetween(pts[i - 1].date, p.date);
        const km = haversineKm(pts[i - 1].lon, pts[i - 1].lat, p.lon, p.lat);
        // Only warn on adjacent-day jumps (dd === 1) exceeding plausible daily march speed
        const limit = p.activity === 'forced_march' ? 130 : 80;
        if (dd === 1 && km > limit) {
          speedWarns += 1;
          warn('daily march jump', `${doc.unit_id} ${pts[i - 1].date} -> ${p.date}: ${km.toFixed(1)} km (limit ${limit} km)`);
        }
      }
    }
  }
  check('all track points valid with source & confidence', trackErrors === 0, `${totalPoints} points, ${trackErrors} error(s)`);
  if (speedWarns === 0) check('no suspicious 1-day march jumps', true);

  // 4. Barriers
  const barriersDoc = readJson('data/barriers.json');
  const barriers = Array.isArray(barriersDoc.barriers) ? barriersDoc.barriers : [];
  let barrierErrors = 0;
  for (const b of barriers) {
    const okDates = isValidDate(b.from_date) && isValidDate(b.to_date) && b.from_date <= b.to_date
      && (!b.breach_date || (isValidDate(b.breach_date) && b.from_date <= b.breach_date && b.breach_date <= b.to_date));
    const coords = b.geometry?.type === 'Polygon'
      ? (b.geometry.coordinates || []).flat()
      : (b.geometry?.coordinates || []);
    const okGeom = ['LineString', 'Polygon'].includes(b.geometry?.type)
      && coords.length >= 2
      && coords.every(([lon, lat]) => inBox(lon, lat));
    const okMeta = b.id && b.name && BARRIER_KINDS.has(b.kind) && b.defender
      && b.summary && b.source && CONFIDENCE.has(b.confidence);
    if (!okDates || !okGeom || !okMeta) barrierErrors += 1;
  }
  check('barriers.json schema, dates & geometry valid', barrierErrors === 0, `${barriers.length} barriers`);

  // 5. Campaigns
  const campaignsDoc = readJson('data/campaigns.json');
  const campaigns = Array.isArray(campaignsDoc.campaigns) ? campaignsDoc.campaigns : [];
  let campErrors = 0;
  for (const c of campaigns) {
    const okBox = Array.isArray(c.bbox) && c.bbox.length === 4
      && inBox(c.bbox[0], c.bbox[1]) && inBox(c.bbox[2], c.bbox[3])
      && c.bbox[0] < c.bbox[2] && c.bbox[1] < c.bbox[3];
    const okDates = isValidDate(c.from_date) && isValidDate(c.to_date) && c.from_date <= c.to_date;
    if (!c.id || !c.name || !okBox || !okDates || !c.summary || !c.source) campErrors += 1;
  }
  check('campaigns.json schema, bbox & dates valid', campaigns.length > 0 && campErrors === 0, `${campaigns.length} campaigns`);

  // 6. Key campaign hydrography
  const hydroDoc = readJson('data/hydro.json');
  const rivers = Array.isArray(hydroDoc.rivers) ? hydroDoc.rivers : [];
  let hydroErrors = 0;
  for (const r of rivers) {
    const okCoords = Array.isArray(r.coordinates) && r.coordinates.length >= 3
      && r.coordinates.every(([lon, lat]) => inBox(lon, lat));
    const okLabel = Array.isArray(r.label_at) && r.label_at.length === 2 && inBox(r.label_at[0], r.label_at[1]);
    if (!r.id || !r.name || !okCoords || !okLabel || !r.source || !CONFIDENCE.has(r.confidence)) hydroErrors += 1;
  }
  check('hydro.json schema & coordinates valid', rivers.length >= 5 && hydroErrors === 0, `${rivers.length} rivers`);

  // 7. Modern China administrative boundaries (province + county/county-level city, MIT/Public Domain compliant)
  const adminChecks = [
    { rel: 'data/admin/provinces.json', minCount: 30, label: 'provinces' },
    { rel: 'data/admin/counties.json', minCount: 2000, label: 'counties & county-level cities' },
  ];
  for (const cfg of adminChecks) {
    const full = path.join(ROOT, cfg.rel);
    if (!fs.existsSync(full)) {
      check(`${cfg.rel} present`, false, 'missing');
      continue;
    }
    const doc = readJson(cfg.rel);
    const items = Array.isArray(doc.items) ? doc.items : [];
    const src = String(doc.source || '');
    const licenseOk = /Public Domain|PDDL/i.test(src) && !/ODbL|GPL|NC/i.test(src);
    const itemsOk = items.length >= cfg.minCount && items.every(
      (it) => typeof it.n === 'string' && it.n.length > 0
        && Array.isArray(it.b) && it.b.length === 4
        && Array.isArray(it.c) && it.c.length === 2
        && Array.isArray(it.r) && it.r.length > 0,
    );
    check(`${cfg.rel} valid (${cfg.label})`, itemsOk && licenseOk, `${items.length} units · ${src}`);
  }

  // 8. Optional external video references (links-only metadata, no copyrighted assets)
  const refPath = path.join(ROOT, 'data', 'references.json');
  if (fs.existsSync(refPath)) {
    const refDoc = readJson('data/references.json');
    const vids = Array.isArray(refDoc.videos) ? refDoc.videos : [];
    const campIds = new Set(campaigns.map((c) => c.id));
    const refOk = vids.length > 0 && vids.every(
      (v) => v.id && v.title && typeof v.url === 'string' && /^https:\/\//.test(v.url)
        && Array.isArray(v.campaigns) && v.campaigns.every((cid) => campIds.has(cid)),
    );
    check('data/references.json valid (external links only)', refOk, `${vids.length} episode links`);
  }

  // 9. Optional deep-campaign overlays (data/overlays/*.json)
  const overlaysDir = path.join(ROOT, 'data', 'overlays');
  if (fs.existsSync(overlaysDir)) {
    const ovFiles = fs.readdirSync(overlaysDir).filter((f) => f.endsWith('.json')).sort();
    let ovPoints = 0;
    let ovErrors = 0;
    for (const f of ovFiles) {
      const ov = readJson(path.join('data', 'overlays', f));
      if (!ov.id || !ov.name || !ov.source || !Array.isArray(ov.points) || !ov.points.length) {
        ovErrors += 1;
        continue;
      }
      for (const p of ov.points) {
        ovPoints += 1;
        const ok = isValidDate(p.date)
          && typeof p.place === 'string' && p.place.trim().length > 0
          && Number.isFinite(p.lon) && p.lon >= 95 && p.lon <= 122
          && Number.isFinite(p.lat) && p.lat >= 22 && p.lat <= 40
          && ACTIVITIES.has(p.activity)
          && typeof p.summary === 'string' && p.summary.trim().length > 0
          && typeof p.source === 'string' && p.source.trim().length > 0
          && CONFIDENCE.has(p.confidence);
        if (!ok) ovErrors += 1;
      }
    }
    check('data/overlays/*.json valid (optional deep layers)', ovFiles.length > 0 && ovErrors === 0, `${ovFiles.length} overlays, ${ovPoints} points`);
  }

  // 10. Key-node historical dossiers (data/key-events.json)
  const keyEventsPath = path.join(ROOT, 'data', 'key-events.json');
  if (fs.existsSync(keyEventsPath)) {
    const keDoc = readJson('data/key-events.json');
    const keList = Array.isArray(keDoc.events) ? keDoc.events : [];
    const keOk = keList.length > 0 && keList.every(
      (ev) => ev.id && ev.title && ev.tag
        && isValidDate(ev.date) && isValidDate(ev.from_date) && isValidDate(ev.to_date) && ev.from_date <= ev.to_date
        && inBox(ev.lon, ev.lat)
        && ev.background && ev.decision_or_mission && ev.outcome
        && ev.source && CONFIDENCE.has(ev.confidence),
    );
    check('data/key-events.json valid (key node dossiers)', keOk, `${keList.length} key events`);
  }

  // 11. Historical figures perspective (data/figures.json)
  const figuresPath = path.join(ROOT, 'data', 'figures.json');
  if (fs.existsSync(figuresPath)) {
    const figDoc = readJson('data/figures.json');
    const figs = Array.isArray(figDoc.figures) ? figDoc.figures : [];
    let figMilestones = 0;
    const figOk = figs.length > 0 && figs.every((f) => {
      if (!f.id || !f.name || !f.role || !f.bio || !f.source || !CONFIDENCE.has(f.confidence)) return false;
      if (!Array.isArray(f.milestones) || !f.milestones.length) return false;
      for (const m of f.milestones) {
        figMilestones += 1;
        if (!isValidDate(m.date) || !m.place || !inBox(m.lon, m.lat) || !m.title || !m.action || !m.source) return false;
      }
      return true;
    });
    check('data/figures.json valid (historical figures)', figOk, `${figs.length} figures, ${figMilestones} milestones`);
  }

  console.log(`\nRESULT: ${failures === 0 ? 'PASS' : 'FAIL'} (failures=${failures}, warnings=${warnings})`);
  process.exit(failures === 0 ? 0 : 1);
}

main();
