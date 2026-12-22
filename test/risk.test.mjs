import test from 'node:test';
import assert from 'node:assert/strict';
import {
  pricesFromChart, dailyReturns, dailyVolatility, seriesChangePct,
  drawdownFromHigh, volumeToMarketCap, riskScore, riskBand, buildBrief, formatPrice
} from '../src/risk.js';

const flat = [100, 100, 100, 100, 100];
const ramp = [100, 110, 121, 133.1];
const choppy = [100, 120, 90, 125, 85, 130];

test('chart rows are read as [ts, price, ...] and junk is dropped', () => {
  const chart = [[1, 100, 5], [2, 110, 6], [3, null, 7], [4, 0, 8], [5, 'x', 9]];
  assert.deepEqual(pricesFromChart(chart), [100, 110]);
  assert.deepEqual(pricesFromChart([]), []);
});

test('returns and volatility are zero on a flat series', () => {
  assert.deepEqual(dailyReturns(flat), [0, 0, 0, 0]);
  assert.equal(dailyVolatility(flat), 0);
});

test('a steady climb has no volatility but a real change', () => {
  assert.ok(dailyVolatility(ramp) < 0.0001);
  assert.ok(Math.abs(seriesChangePct(ramp) - 33.1) < 0.01);
});

test('a choppy series shows volatility in percent per day', () => {
  const vol = dailyVolatility(choppy);
  assert.ok(vol > 20 && vol < 45, `expected a violent vol, got ${vol}`);
});

test('drawdown measures the fall from the high, including the all-time high', () => {
  const { pct, high } = drawdownFromHigh([100, 120, 60], 200);
  assert.equal(high, 200);
  assert.ok(Math.abs(pct - ((60 - 200) / 200) * 100) < 0.001);
  const seriesOnly = drawdownFromHigh([100, 120, 60], 0);
  assert.equal(seriesOnly.high, 120);
  assert.ok(Math.abs(seriesOnly.pct - -50) < 0.001);
});

test('volume to market cap is a percentage and survives a missing cap', () => {
  assert.equal(volumeToMarketCap({ marketCap: 1000, volume: 50 }), 5);
  assert.equal(volumeToMarketCap({ marketCap: 0, volume: 50 }), 0);
});

test('risk score rises with volatility, drawdown and thin volume', () => {
  const calm = riskScore({ volatility: 0.5, drawdownPct: -2, change1mPct: 3, volToMcapPct: 20 });
  const wild = riskScore({ volatility: 9, drawdownPct: -85, change1mPct: -55, volToMcapPct: 0.5 });
  assert.ok(calm < 20, `calm should be low, got ${calm}`);
  assert.ok(wild > 85, `wild should be high, got ${wild}`);
  assert.ok(calm >= 0 && wild <= 100);
});

test('bands split at 45 and 70', () => {
  assert.equal(riskBand(44), 'low');
  assert.equal(riskBand(45), 'medium');
  assert.equal(riskBand(69), 'medium');
  assert.equal(riskBand(70), 'high');
});

test('prices format by size, not by hope', () => {
  assert.equal(formatPrice(45184.61), '45,185');
  assert.equal(formatPrice(1.4646), '1.46');
  assert.equal(formatPrice(0.0512), '0.0512');
});

test('a brief carries the numbers its sentences cite', () => {
  const coin = { id: 'bitcoin', name: 'Bitcoin', price: 100, priceChange1w: -2.5, priceChange1m: -12, marketCap: 1000, volume: 30, allTimeHigh: 150 };
  const chart = [[1, 150], [2, 140], [3, 100]];
  const brief = buildBrief({ coin, chart });
  assert.equal(brief.points, 3);
  assert.equal(brief.band, riskBand(brief.score));
  assert.ok(brief.lines.length >= 5);
  assert.match(brief.lines[0], /Bitcoin is at \$100/);
  assert.match(brief.lines[0], /-2\.5% on the week/);
  assert.match(brief.lines[4], /Risk score \d+ out of 100/);
  // every line has a digit in it: no sentence without its evidence
  for (const line of brief.lines) assert.match(line, /\d/, `no number in: ${line}`);
});

test('a brief still works when the API omits optional fields', () => {
  const brief = buildBrief({ coin: { id: 'x', name: 'X', price: 1 }, chart: [] });
  assert.equal(brief.points, 0);
  assert.equal(brief.score >= 0 && brief.score <= 100, true);
  assert.ok(brief.lines.every((l) => l.length > 10));
});
