// Risk Desk: turns CoinStats market data into a plain-language risk read.
// Every sentence this module produces carries the number it came from, so a
// reader can check it against the chart instead of trusting a score.
//
// No model anywhere. The point is reproducibility: the same snapshot always
// produces the same sentences.

const DAY_MS = 86_400_000;

/** CoinStats chart rows are [timestampMs, price, volume, marketCap]. */
export function pricesFromChart(chart = []) {
  return chart
    .map((row) => (Array.isArray(row) ? Number(row[1]) : Number(row?.price)))
    .filter((price) => Number.isFinite(price) && price > 0);
}

export function dailyReturns(prices = []) {
  const out = [];
  for (let i = 1; i < prices.length; i++) {
    const prev = prices[i - 1];
    if (prev > 0) out.push((prices[i] - prev) / prev);
  }
  return out;
}

/** Standard deviation of daily returns, in percent per day. */
export function dailyVolatility(prices = []) {
  const returns = dailyReturns(prices);
  if (returns.length < 2) return 0;
  const mean = returns.reduce((a, b) => a + b, 0) / returns.length;
  const variance = returns.reduce((a, r) => a + (r - mean) ** 2, 0) / (returns.length - 1);
  return Math.sqrt(variance) * 100;
}

/** Simple total change across the series, in percent. */
export function seriesChangePct(prices = []) {
  if (prices.length < 2) return 0;
  const first = prices[0];
  const last = prices[prices.length - 1];
  return first > 0 ? ((last - first) / first) * 100 : 0;
}

export function drawdownFromHigh(prices = [], allTimeHigh = 0) {
  const seriesHigh = prices.length ? Math.max(...prices) : 0;
  const high = Math.max(Number(allTimeHigh) || 0, seriesHigh);
  const last = prices.length ? prices[prices.length - 1] : 0;
  if (!high || !last) return { pct: 0, high, seriesHigh };
  return { pct: ((last - high) / high) * 100, high, seriesHigh };
}

export function volumeToMarketCap(coin = {}) {
  const mcap = Number(coin.marketCap) || 0;
  const volume = Number(coin.volume) || 0;
  if (!mcap) return 0;
  return (volume / mcap) * 100;
}

/**
 * A single 0-100 score, deliberately simple and documented so it can be argued
 * with. Higher means more risk. Each input is normalised to 0-1 first.
 */
export function riskScore({ volatility = 0, drawdownPct = 0, change1mPct = 0, volToMcapPct = 0 } = {}) {
  const volPart = clamp(volatility / 8, 0, 1);            // 8%/day already extreme
  const drawdownPart = clamp(Math.abs(Math.min(drawdownPct, 0)) / 90, 0, 1);
  const momentumPart = clamp(Math.abs(change1mPct) / 60, 0, 1);
  const liquidityPart = clamp(1 - volToMcapPct / 25, 0, 1); // thin volume = more risk
  const score = 100 * (0.4 * volPart + 0.3 * drawdownPart + 0.15 * momentumPart + 0.15 * liquidityPart);
  return Math.round(clamp(score, 0, 100));
}

export function riskBand(score) {
  if (score >= 70) return 'high';
  if (score >= 45) return 'medium';
  return 'low';
}

const clamp = (value, lo, hi) => Math.min(hi, Math.max(lo, value));

const pct = (value, digits = 1) => `${value > 0 ? '+' : ''}${value.toFixed(digits)}%`;

/**
 * The readable half: sentences built only from counted values.
 */
export function insights({ name, price, volatility, drawdownPct, high, change1w, change1m, volToMcapPct, score, band }) {
  const lines = [];
  lines.push(
    `${name} is at $${formatPrice(price)}, ${pct(change1w)} on the week and ${pct(change1m)} on the month.`
  );
  lines.push(
    `Daily swings average ${volatility.toFixed(2)}% - ${volatility >= 5 ? 'that is a violent chart' : volatility >= 2.5 ? 'that is a lively chart' : 'that is a calm chart'} by this measure.`
  );
  if (drawdownPct < -1) {
    lines.push(`It sits ${Math.abs(drawdownPct).toFixed(1)}% below its high of $${formatPrice(high)}.`);
  } else {
    lines.push(`It is trading within ${Math.abs(drawdownPct).toFixed(1)}% of its high of $${formatPrice(high)}.`);
  }
  lines.push(
    `24-hour volume is ${volToMcapPct.toFixed(1)}% of market cap - ${volToMcapPct < 2 ? 'thin for its size, so exits can slip' : 'deep enough that size can move without gapping the book'}.`
  );
  lines.push(`Risk score ${score} out of 100 (${band}). The score is volatility 40%, drawdown 30%, one-month move 15%, volume depth 15%.`);
  return lines;
}

export function formatPrice(value) {
  const n = Number(value) || 0;
  if (n >= 1000) return n.toLocaleString('en-US', { maximumFractionDigits: 0 });
  if (n >= 1) return n.toFixed(2);
  return n.toFixed(4);
}

/** One call that goes from raw CoinStats payloads to the full brief. */
export function buildBrief({ coin, chart }) {
  const prices = pricesFromChart(chart);
  const volatility = dailyVolatility(prices);
  const { pct: drawdownPct, high } = drawdownFromHigh(prices, coin?.allTimeHigh);
  const volToMcapPct = volumeToMarketCap(coin);
  const change1m = Number(coin?.priceChange1m) || seriesChangePct(prices);
  const score = riskScore({ volatility, drawdownPct, change1mPct: change1m, volToMcapPct });
  const band = riskBand(score);
  const brief = {
    id: coin?.id,
    name: coin?.name || coin?.id || 'This coin',
    price: Number(coin?.price) || 0,
    change1w: Number(coin?.priceChange1w) || 0,
    change1m,
    volatility,
    drawdownPct,
    high,
    volToMcapPct,
    score,
    band,
    points: prices.length
  };
  return { ...brief, lines: insights(brief) };
}
