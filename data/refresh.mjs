// Re-capture data/snapshot.json from the live CoinStats API.
//   COINSTATS_API_KEY=... node data/refresh.mjs bitcoin ethereum solana
// Writes the same shape the app reads: { captured_at, source, coins: { id: { coin, chart_1m } }, market }.

import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const KEY = process.env.COINSTATS_API_KEY;
if (!KEY) {
  console.error('Set COINSTATS_API_KEY first. Get one at https://openapi.coinstats.app/api-keys');
  process.exit(1);
}

const HERE = path.dirname(fileURLToPath(import.meta.url));
const API = 'https://openapiv1.coinstats.app';
const ids = process.argv.slice(2);
if (!ids.length) {
  console.error('Usage: node data/refresh.mjs <coin-id> [coin-id...]');
  process.exit(1);
}

async function get(pathname) {
  const response = await fetch(`${API}/${pathname}`, {
    headers: { 'X-API-KEY': KEY, accept: 'application/json' },
    signal: AbortSignal.timeout(15000)
  });
  if (!response.ok) throw new Error(`${pathname} -> ${response.status}`);
  return response.json();
}

const coins = {};
for (const id of ids) {
  const [coin, chart] = await Promise.all([get(`coins/${id}`), get(`coins/${id}/charts?period=1m`)]);
  coins[id] = { coin, chart_1m: chart };
  console.log(`${id}: $${coin.price} (${chart.length} points)`);
  await new Promise((r) => setTimeout(r, 400)); // stay far under 30 req/s, be polite
}

const market = await get('markets');
const payload = {
  captured_at: new Date().toISOString().slice(0, 10),
  source: 'CoinStats Open API v1 (openapiv1.coinstats.app)',
  coins,
  market: {
    marketCap: market.marketCap,
    volume: market.volume,
    btcDominance: market.btcDominance,
    marketCapChange: market.marketCapChange,
    volumeChange: market.volumeChange,
    btcDominanceChange: market.btcDominanceChange
  }
};

await fs.writeFile(path.join(HERE, 'snapshot.json'), JSON.stringify(payload, null, 1));
console.log(`wrote ${Object.keys(coins).length} coins to data/snapshot.json`);
