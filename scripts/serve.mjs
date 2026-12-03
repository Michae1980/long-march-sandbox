#!/usr/bin/env node
/**
 * Zero-dependency local preview & direct-save server for long-march-sandbox.
 *   node scripts/serve.mjs [port]
 *
 * Endpoints:
 *   GET  /api/capabilities  -> { directSave: true }
 *   POST /api/save-edits    -> atomically writes edited data/tracks/*.json & data/barriers.json
 *                              and refreshes data/bundle.json
 */
import { createServer } from 'node:http';
import { createReadStream, existsSync, readFileSync, renameSync, statSync, writeFileSync } from 'node:fs';
import { dirname, extname, join, normalize, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildBundle } from './build_bundle.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const PORT = Number(process.env.PORT || process.argv[2] || 8090);
const HOST = process.env.HOST || '127.0.0.1';
const SAFE_ID_RE = /^[a-z0-9-]+$/;
const MAX_BODY_BYTES = 5 * 1024 * 1024;

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.geojson': 'application/geo+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.webp': 'image/webp',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8',
};

function sendJson(res, status, obj) {
  const body = JSON.stringify(obj);
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'content-length': Buffer.byteLength(body),
    'cache-control': 'no-store',
  });
  res.end(body);
}

function readBody(req) {
  return new Promise((resolveBody, rejectBody) => {
    const chunks = [];
    let total = 0;
    req.on('data', (chunk) => {
      total += chunk.length;
      if (total > MAX_BODY_BYTES) {
        rejectBody(new Error('Request body too large'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => resolveBody(Buffer.concat(chunks).toString('utf8')));
    req.on('error', rejectBody);
  });
}

function writeJsonAtomic(absPath, obj) {
  const tmpPath = `${absPath}.tmp`;
  writeFileSync(tmpPath, JSON.stringify(obj, null, 2) + '\n', 'utf8');
  renameSync(tmpPath, absPath);
}

function validLonLat(lon, lat) {
  return Number.isFinite(lon) && Number.isFinite(lat)
    && lon >= 95 && lon <= 120 && lat >= 22 && lat <= 40;
}

async function handleSaveEdits(req, res) {
  let payload;
  try {
    payload = JSON.parse(await readBody(req));
  } catch (err) {
    sendJson(res, 400, { ok: false, error: `Invalid JSON: ${err.message}` });
    return;
  }

  const saved = [];

  // 1. Save modified tracks (only existing data/tracks/<safe-id>.json files)
  if (Array.isArray(payload.tracks)) {
    for (const tr of payload.tracks) {
      const unitId = String(tr?.unit_id || '');
      if (!SAFE_ID_RE.test(unitId)) {
        sendJson(res, 400, { ok: false, error: `Invalid unit_id: ${unitId}` });
        return;
      }
      const rel = `data/tracks/${unitId}.json`;
      const abs = join(ROOT, rel);
      if (!existsSync(abs)) {
        sendJson(res, 404, { ok: false, error: `Track file not found: ${rel}` });
        return;
      }
      if (!Array.isArray(tr.points) || !tr.points.length) {
        sendJson(res, 400, { ok: false, error: `Track points empty for ${unitId}` });
        return;
      }
      for (const p of tr.points) {
        if (!validLonLat(p.lon, p.lat)) {
          sendJson(res, 400, { ok: false, error: `Out-of-bounds coordinate in ${unitId}` });
          return;
        }
      }
      const existing = JSON.parse(readFileSync(abs, 'utf8'));
      const updated = { ...existing, unit_id: unitId, points: tr.points };
      writeJsonAtomic(abs, updated);
      saved.push(rel);
    }
  }

  // 2. Save modified barriers (data/barriers.json)
  if (Array.isArray(payload.barriers)) {
    const rel = 'data/barriers.json';
    const abs = join(ROOT, rel);
    if (!existsSync(abs)) {
      sendJson(res, 404, { ok: false, error: `Barriers file not found: ${rel}` });
      return;
    }
    for (const b of payload.barriers) {
      const coords = b?.geometry?.type === 'Polygon'
        ? (b.geometry.coordinates || []).flat()
        : (b?.geometry?.coordinates || []);
      if (!coords.length || !coords.every(([lon, lat]) => validLonLat(lon, lat))) {
        sendJson(res, 400, { ok: false, error: `Invalid barrier coordinates: ${b?.id}` });
        return;
      }
      if (b.breach_point && !validLonLat(b.breach_point[0], b.breach_point[1])) {
        sendJson(res, 400, { ok: false, error: `Invalid breach_point: ${b?.id}` });
        return;
      }
    }
    const existing = JSON.parse(readFileSync(abs, 'utf8'));
    const updated = { ...existing, barriers: payload.barriers };
    writeJsonAtomic(abs, updated);
    saved.push(rel);
  }

  if (!saved.length) {
    sendJson(res, 400, { ok: false, error: 'No modified tracks or barriers provided' });
    return;
  }

  buildBundle();
  saved.push('data/bundle.json');
  console.log(`[save-edits] wrote ${saved.join(', ')}`);
  sendJson(res, 200, { ok: true, saved });
}

const server = createServer((req, res) => {
  let urlPath = '/';
  try {
    urlPath = decodeURIComponent((req.url || '/').split('?')[0].split('#')[0]);
  } catch {
    res.writeHead(400, { 'content-type': 'text/plain; charset=utf-8' }).end('400 bad url');
    return;
  }

  if (req.method === 'GET' && urlPath === '/api/capabilities') {
    sendJson(res, 200, { directSave: true });
    return;
  }
  if (req.method === 'POST' && urlPath === '/api/save-edits') {
    handleSaveEdits(req, res).catch((err) => {
      sendJson(res, 500, { ok: false, error: err.message });
    });
    return;
  }

  if (urlPath.endsWith('/')) urlPath += 'index.html';
  const abs = normalize(join(ROOT, urlPath));
  if (abs !== ROOT && !abs.startsWith(ROOT + sep)) {
    res.writeHead(403, { 'content-type': 'text/plain; charset=utf-8' }).end('403 forbidden');
    return;
  }
  let st;
  try {
    st = statSync(abs);
  } catch {
    res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' }).end(`404 ${urlPath}`);
    return;
  }
  if (st.isDirectory()) {
    res.writeHead(302, { location: `${urlPath}/` }).end();
    return;
  }
  res.writeHead(200, {
    'content-type': MIME[extname(abs).toLowerCase()] || 'application/octet-stream',
    'content-length': st.size,
    'cache-control': 'no-cache',
  });
  createReadStream(abs).pipe(res);
});

server.listen(PORT, HOST, () => {
  console.log(`红军长征路线沙盘 · 本地预览（支持标绘直接保存） http://${HOST}:${PORT}/`);
  console.log('按 Ctrl+C 停止。');
});
