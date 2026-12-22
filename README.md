# Risk Desk

A plain-language risk read on any crypto coin, built on the [CoinStats API](https://coinstats.app/api-docs/).

[![Built with CoinStats API](https://img.shields.io/badge/Built%20with-CoinStats%20API-0052ff)](https://coinstats.app/api/)

Most coin dashboards hand you a number and leave you to guess what it means. Risk Desk turns
four measurable things - how violently the price moves, how far it sits below its high, how it
has moved over a month, and how much volume backs the market cap - into one score out of 100
and five sentences that each name the number they came from.

No model, no forecast, no "sentiment". The same snapshot always produces the same sentences,
which is the point: you can argue with a fixed formula in a way you cannot argue with a chatbot.

```
Bitcoin is at $45,185, -1.4% on the week and -25.6% on the month.
Daily swings average 3.99% - that is a lively chart by this measure.
It sits 64.1% below its high of $126,080.
24-hour volume is 3.1% of market cap - deep enough that size can move without gapping the book.
Risk score 61 out of 100 (medium). The score is volatility 40%, drawdown 30%, one-month move 15%, volume depth 15%.
```

## What it does

- **Score, not a verdict.** 0-100 where higher is riskier, banded low / medium / high.
- **Weighted, and the weights are on screen.** Volatility 40%, drawdown from the all-time high 30%,
  one-month move 15%, volume-to-market-cap depth 15%.
- **Every sentence cites its number.** If a line has no digit in it, it does not ship - there is a
  test that enforces this.
- **Key stays server-side.** The browser never sees the API key; the server proxies the two calls
  the brief needs.
- **Works with no key at all.** With no `COINSTATS_API_KEY` set, the server answers from a captured
  snapshot in `data/snapshot.json` and every response is labelled `"source": "snapshot"`.

## Run it

```bash
git clone https://github.com/Misterram143s/coinstats-risk-desk
cd coinstats-risk-desk
COINSTATS_API_KEY=your_key_here npm start
# open http://127.0.0.1:4190
```

Get a key from the [CoinStats Open API dashboard](https://openapi.coinstats.app/api-keys) - the
free Standard plan (5M credits, 30 requests/second) is enough for this app.

Without a key:

```bash
npm start     # serves the captured snapshot, labelled as such
npm test      # 11 tests, no network, no key
```

Refresh the snapshot from the live API (needs a key):

```bash
COINSTATS_API_KEY=your_key_here node data/refresh.mjs bitcoin ethereum solana ripple dogecoin cardano
```

## API endpoints used

| Endpoint | Used for |
| --- | --- |
| `GET /coins/{id}` | price, 1w and 1m change, market cap, volume, all-time high |
| `GET /coins/{id}/charts?period=1m` | 31 daily closes for volatility and drawdown |
| `GET /markets` | market cap, 24h volume, BTC dominance strip |

Base URL `https://openapiv1.coinstats.app`, header `X-API-KEY`. The wallet, exchange and ticker
endpoints on the docs site return 404 on the Standard plan, so this app is built only on the three
above - which are the ones that matter for the score.

## How the score works

All inputs are normalised to 0-1 first, then weighted.

| Input | Source | Normalisation | Weight |
| --- | --- | --- | --- |
| Daily volatility | stdev of daily returns from the 31-point chart | 8%/day = 1.0 | 40% |
| Drawdown | last price vs max(all-time high, series high) | 90% below = 1.0 | 30% |
| One-month move | `priceChange1m`, magnitude only | 60% = 1.0 | 15% |
| Volume depth | 24h volume / market cap | 0% volume = 1.0, 25%+ = 0 | 15% |

Bands: `< 45` low, `45-69` medium, `>= 70` high. The formula lives in `src/risk.js` and is
covered by tests, including one that checks every generated sentence contains a number.

## Layout

```
index.html        the dashboard (works as a static page on the snapshot)
server.js         proxy + static host, keeps the key server-side
src/risk.js       the whole method: prices -> returns -> score -> sentences
data/snapshot.json  captured API responses, 22 Dec 2026
data/refresh.mjs  re-capture the snapshot with a key
test/risk.test.mjs  11 tests (node:test, no dependencies)
```

## Honest notes

- **An AI agent wrote this code** under Parsika Jampanna's direction, as part of the CoinStats API
  Hackathon. He set the goal and reviewed the output; the agent wrote the files and ran the tests.
- **The snapshot is real API data**, captured from CoinStats on 22 Dec 2026 - not synthetic. If you
  want to see live numbers, run it with your own key; the code path is the same.
- **No prediction.** The score describes what already happened in the data, it does not say what
  happens next. It is not investment advice and it does not know anything the API does not return.
- **One month of daily closes is a short window.** A coin that pumped yesterday and one that has
  been calm for a year can score the same if their month looks the same. That is a limit of the
  method, stated rather than hidden.
- Only six coins are in the captured snapshot. With a key, any CoinStats slug works.

## Licence

MIT - see [LICENSE](LICENSE).
