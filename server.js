// Risk Desk server: keeps the CoinStats key on the server and serves the brief.
// The key never reaches the browser - that is the whole reason this file exists.
//
//   COINSTATS_API_KEY=... npm start   ->  http://127.0.0.1:4190
//
// With no key it still runs: every request is answered from data/snapshot.json,
// and the response says "source": "snapshot" so the UI can label it honestly.

import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildBrief } from './src/risk.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 4190);
const KEY = process.env.COINSTATS_API_KEY || '';
const API = 'https://openapiv1.coinstats.app';

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml'
};

async function apiGet(pathname) {
  const response = await fetch(`${API}/${pathname}`, {
    headers: { 'X-API-KEY': KEY, accept: 'application/json' },
    signal: AbortSignal.timeout(12000)
  });
  if (!response.ok) throw new Error(`CoinStats ${pathname} -> ${response.status}`);
  return response.json();
}

async function snapshot() {
  return JSON.parse(await fs.readFile(path.join(HERE, 'data/snapshot.json'), 'utf8'));
}

async function briefFor(id) {
  if (KEY) {
    const [coin, chart, market] = await Promise.all([
      apiGet(`coins/${encodeURIComponent(id)}`),
      apiGet(`coins/${encodeURIComponent(id)}/charts?period=1m`),
      apiGet('markets')
    ]);
    return { source: 'live', ...buildBrief({ coin, chart }), market };
  }
  const snap = await snapshot();
  const entry = snap.coins[id];
  if (!entry) {
    const error = new Error('unknown coin in the snapshot');
    error.statusCode = 404;
    throw error;
  }
  return { source: 'snapshot', capturedAt: snap.captured_at, ...buildBrief({ coin: entry.coin, chart: entry.chart_1m }), market: snap.market };
}

async function serveFile(res, relative) {
  const filePath = path.join(HERE, relative === '/' ? 'index.html' : relative);
  if (!filePath.startsWith(HERE)) {
    res.writeHead(403).end('no');
    return;
  }
  try {
    const body = await fs.readFile(filePath);
    res.writeHead(200, { 'content-type': MIME[path.extname(filePath)] || 'application/octet-stream' });
    res.end(body);
  } catch {
    res.writeHead(404, { 'content-type': 'text/plain' }).end('not found');
  }
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://127.0.0.1:${PORT}`);
  const json = (status, body) => {
    res.writeHead(status, { 'content-type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify(body));
  };

  try {
    if (url.pathname === '/health') {
      return json(200, { ok: true, keyConfigured: Boolean(KEY) });
    }
    if (url.pathname === '/api/coins') {
      const snap = await snapshot();
      return json(200, { source: KEY ? 'live' : 'snapshot', ids: Object.keys(snap.coins) });
    }
    if (url.pathname.startsWith('/api/brief/')) {
      const id = decodeURIComponent(url.pathname.slice('/api/brief/'.length));
      if (!/^[a-z0-9-]{1,40}$/i.test(id)) return json(400, { error: 'bad coin id' });
      return json(200, await briefFor(id));
    }
    if (url.pathname === '/api/market') {
      if (KEY) return json(200, await apiGet('markets'));
      return json(200, (await snapshot()).market);
    }
    return serveFile(res, url.pathname);
  } catch (error) {
    json(error.statusCode || 502, { error: error.message });
  }
});

server.listen(PORT, () => {
  console.log(`Risk Desk on http://127.0.0.1:${PORT}  (${KEY ? 'live CoinStats data' : 'snapshot data, no key set'})`);
});
