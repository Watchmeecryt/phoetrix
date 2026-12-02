# Emberscope

A live analytics and risk dashboard for **Phoenix perpetuals on Solana**: market pulse, a screener, a live tape and order book, funding, a leaderboard, trader profiles, head-to-head comparisons, and a risk view that shows where open positions would be liquidated.

Built for the Solana Foundation **Perps and Prediction Markets** hackathon (Infrastructure track: data, analytics and risk dashboards).

![Emberscope](public/og.png)

## Contents

- [What it does](#what-it-does)
- [Pages](#pages)
- [Where the data comes from](#where-the-data-comes-from)
- [Risk methodology](#risk-methodology)
- [Liquidations](#liquidations)
- [How it works](#how-it-works)
- [Run it locally](#run-it-locally)
- [Configuration](#configuration)
- [Deploy](#deploy)
- [Project layout](#project-layout)
- [Limits and honesty notes](#limits-and-honesty-notes)

## What it does

- **Overview**: TVL, open interest, 24h and all-time volume, all-time fees, accounts, long/short split, 24h liquidations, top pair and best mover. A volume explorer (stacked by market, total or share %, 7D–All ranges, cumulative switch, Top 5 / Top 10 / pick markets, drag-to-zoom brush, click a day for its per-market split, all-time volume by market). Open-interest history, TVL with turnover, fees with cumulative line, hourly taker flow, trader profitability, market heatmap, long vs short positioning, OI leader tiles with sparklines, gainers and losers, 24h realised volatility, correlation matrix and funding heatmap.
- **Perp markets**: screener with sector chips, sparklines, open-interest cap usage and table or card layout; sector donut, sector comparison and top open interest.
- **Stocks & commodities**: the same view limited to stocks, ETFs, commodities and FX.
- **Market pages** (`/markets/[symbol]`): mark, 24h range, volume, open interest and cap, funding with countdown, mark vs oracle, spread and fees; price, mark and volume chart (or trades) with zoom; funding history with cumulative; trade-vs-mark premium; depth chart; liquidation map; book balance gauge with liquidity bands; live order book and tape.
- **Funding & carry**: multi-market funding history (yearly, hourly or cumulative), yearly funding by market, a funding pressure bubble map, a carry ladder (perp leg only, labelled), and a board with the next-payment countdown and funding paid per hour.
- **Open interest**: history with volume, OI ÷ TVL and volume ÷ OI ratios, share donut, OI by market, markets closest to their cap and a full table.
- **Live trades**: real-time tape across all markets.
- **Traders**: activity funnel, profitability, leverage by side, leaders by profit, volume, size and losses, biggest open books, and the full leaderboard.
- **Trader profiles**: account value, risk card, PnL with 5m–1d buckets split into realised and open, positions, trades, funding, closed positions and liquidations.
- **Versus**: two wallets head to head. Enter-to-compare with validation and swap, live badge, last-updated time, auto-refresh switch, refresh button and PnL bucket (5m–1d); wallet PnL banners, portfolio cards, PnL and equity gaps, 24 scored stats, overlaid PnL (total, realised, open, all parts; cumulative or per bucket), side-by-side risk gauges, exposure by market and each wallet's positions, fills, funding and closed trades.
- **Risk**: leverage distribution, liquidation-price clusters, positions closest to liquidation, per-market risk score and mark vs oracle price.
- **Liquidations**: 24h liquidations by hour, by market and by side, a per-market liquidation map, positions at risk and the liquidation tape.
- **Fees & TVL**: daily, weekly or monthly fees with cumulative line, take rate, volume vs fee rate, fee yield on TVL, estimated fees by market (labelled as estimates) and an estimated monthly table.
- **Global context**: crypto market cap, BTC dominance, Fear & Greed, BTC price, Solana and Phoenix TVL, chains by TVL, top 10 coins and trending coins (non-Phoenix data, labelled).
- **Everywhere**: grouped sidebar that collapses to icons, a slide-in drawer on phones, ⌘K search for pages, markets and wallets, full-screen charts, light and dark themes, full-width layout from phone to 2560px.
- **Wallet**: connect Phantom, Solflare or Backpack (read-only, nothing is signed) to jump to your own profile, see your row on the leaderboard, or put yourself in Versus.

## Pages

| Path | What you see |
| --- | --- |
| `/` | Overview |
| `/markets`, `/markets/[symbol]` | Screener and market pages |
| `/rwa` | Stocks, ETFs, commodities and FX |
| `/funding` | Funding and carry |
| `/open-interest` | Open interest |
| `/live` | Live tape |
| `/traders` | Trader stats and leaderboard (`/leaderboard` redirects here) |
| `/trader`, `/trader/[address]` | Trader search and profiles |
| `/versus?a=&b=` | Head to head |
| `/risk` | Liquidation clusters, leverage, near-liquidation positions, price feed health |
| `/liquidations` | 24h liquidations and liquidation maps |
| `/fees` | Fees and TVL |
| `/global` | Global market context |

## Where the data comes from

Everything comes from **Phoenix's public API** (`perp-api.phoenix.trade`), read on the server only. The browser never talks to Phoenix or to a Solana RPC directly.

| Data | Phoenix source |
| --- | --- |
| Markets, fees, max leverage, logos | `GET /v1/view/exchange/markets` |
| Prices, volume, open interest, funding (live) | WebSocket `marketStatsV2` (REST `/v1/markets/stats/latest` as fallback) |
| Trade tape (all markets) | WebSocket `fills` |
| Order book | WebSocket `l2Book` (subscribed only while someone is watching) |
| Price candles, volume history | `GET /v1/candles/{symbol}` |
| Funding history | `GET /v1/funding/overview/{symbol}` |
| Leaderboard | `GET /v1/exchange/leaderboard` |
| Exchange daily volume and open interest | `GET /v1/exchange/stats` |
| TVL and daily fees | DefiLlama `protocol/phoenix-perp` and `summary/fees/phoenix-perp` (not Phoenix) |
| Global context | CoinGecko, DefiLlama and alternative.me (not Phoenix; labelled in the app) |
| Trader positions, margin, liquidation prices | `GET /v1/trader/state/{wallet}` |
| Trader profit history, trades, funding, liquidations, deposits | `GET /v1/users/{wallet}/…` |

**Solana**: `.sol` names are resolved on the server with `@solana/web3.js` through the SNS name-service account; wallet connect uses the injected Solana wallet's public key only. Transaction links go to Solscan.

## Risk methodology

- **Accounts scanned**: the 250 largest accounts by value plus the 250 most active by 7-day volume on the Phoenix leaderboard (about 350–450 unique accounts), read every 10 minutes. The page always shows how many accounts were read and what share of each market's open interest they cover.
- **Liquidation price**: taken directly from Phoenix's margin engine (`liquidationPrice` per position). Nothing is estimated.
- **Room to liquidation**: `(mark − liquidation) ÷ mark` for longs, `(liquidation − mark) ÷ mark` for shorts.
- **Leverage**: an account's open position value ÷ its effective collateral, as reported by Phoenix.
- **Liquidation clusters**: tracked position value grouped by where its liquidation price sits relative to the current mark price, in bands from −25% to +25%.
- **Market risk score**: the share (0–100) of tracked position value in that market that a price move of 10% or less would liquidate.
- **Price feed health**: Phoenix mark price vs Phoenix oracle price, in basis points.

## Liquidations

Phoenix's API has per-trader liquidation history but no exchange-wide liquidation feed. Emberscope builds one from **Phoenix's own public trade feed**: every fill whose instruction is a liquidation (`LiquidateViaMarketOrder`) is a forced close. On start it backfills the last 24 hours of fills per market, then adds new liquidations live from the WebSocket. A liquidation sell closes a long, a liquidation buy closes a short. This needs no custom on-chain decoding, so it is exactly as reliable as Phoenix's trade feed.

## How it works

- **Next.js 15 (App Router) + React 19.** Pages are thin; data comes from the app's own `/api/*` routes.
- **One server-side WebSocket** to Phoenix fans out to every browser via Server-Sent Events (`/api/stream`).
- **In-memory cache** with request de-duplication, stale-on-error and back-off on rate limits.
- **Background jobs** started at boot (`instrumentation.ts`): volume history, leaderboard, risk scan and liquidation backfill, staggered to stay well inside Phoenix's rate limits.
- **Recharts** for charts; CSS-only motion that respects reduced-motion settings.

## Run it locally

```bash
npm install
npm run build
npm start          # http://localhost:3000
# or: npm run dev
```

Node 20 or newer.

## Configuration

Copy `.env.example` to `.env` if you want to change the defaults. All are optional.

| Variable | Default | Purpose |
| --- | --- | --- |
| `PHOENIX_API_URL` | `https://perp-api.phoenix.trade` | Phoenix REST API |
| `PHOENIX_WS_URL` | `wss://perp-api.phoenix.trade/v1/ws` | Phoenix WebSocket |
| `SOLANA_RPC_URL` | public mainnet RPC | `.sol` name lookups |
| `SITE_URL` | — | Absolute URL for social preview images |

## Deploy

`railway.json` is included: Nixpacks build, `next start` as the start command, a `/api/health` health check and a 15-second drain on redeploys. Any Node host that keeps a long-running process works; serverless hosts don't, because the WebSocket and background jobs need to stay up.

## Project layout

```
app/                 pages and /api routes
components/          shell, charts, tables, wallet, trader parts
lib/fmt.ts           number and date formatting
lib/server/          Phoenix client, cache, WebSocket hub, jobs (volume, leaderboard, risk, liquidations)
instrumentation.ts   starts the background jobs
public/              icons, social image, llms.txt
```

## Limits and honesty notes

- Risk figures cover the scanned accounts, not every account on Phoenix. Coverage is shown next to every market.
- All-time volume starts at Phoenix's public launch and is summed from daily candles.
- Funding rates are shown exactly as Phoenix reports them.
- The wallet connection is read-only: Emberscope never asks you to sign anything.
