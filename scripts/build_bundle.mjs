#!/usr/bin/env node
/**
 * Merges core Long March datasets into a single static data/bundle.json
 * so initial page load fetches 1 core JSON instead of 33+ requests.
 * Excludes data/admin/counties.json (2.1 MB lazy-loaded) and data/overlays/*.json (lazy-loaded).
 *
 * Usage:
 *   node scripts/build_bundle.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function readJson(relPath, optional = false) {
  const abs = path.join(ROOT, relPath);
  if (!fs.existsSync(abs)) {
    if (optional) return null;
    throw new Error(`Missing required data file: ${relPath}`);
  }
  return JSON.parse(fs.readFileSync(abs, 'utf8'));
}

export function buildBundle() {
  const tracksDir = path.join(ROOT, 'data', 'tracks');
  const trackFiles = fs.existsSync(tracksDir)
    ? fs.readdirSync(tracksDir).filter((f) => f.endsWith('.json')).sort()
    : [];

  const tracks = trackFiles.map((f) => readJson(path.join('data', 'tracks', f)));

  const bundle = {
    version: '1.0.0',
    generated_at: new Date().toISOString(),
    units: readJson('data/units.json'),
    barriers: readJson('data/barriers.json'),
    hydro: readJson('data/hydro.json'),
    campaigns: readJson('data/campaigns.json'),
    keyEvents: readJson('data/key-events.json', true),
    figures: readJson('data/figures.json', true),
    quotes: readJson('data/quotes.json', true),
    references: readJson('data/references.json', true),
    provinces: readJson('data/admin/provinces.json', true),
    tracks,
  };

  const outPath = path.join(ROOT, 'data', 'bundle.json');
  const tmpPath = `${outPath}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(bundle), 'utf8');
  fs.renameSync(tmpPath, outPath);
  return { outPath, trackCount: tracks.length, bytes: fs.statSync(outPath).size };
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const res = buildBundle();
  console.log(`Built ${path.relative(ROOT, res.outPath)} (${res.trackCount} tracks, ${(res.bytes / 1024).toFixed(1)} KB)`);
}
