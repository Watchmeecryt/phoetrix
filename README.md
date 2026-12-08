# Phoetrix

A live analytics and risk dashboard for **Phoenix perpetuals on Solana**: market pulse, a screener, a live tape and order book, funding, a leaderboard, trader profiles, head-to-head comparisons, and a risk view that shows where open positions would be liquidated.

Built for the Solana Foundation **Perps and Prediction Markets** hackathon (Infrastructure track: data, analytics and risk dashboards).

![Phoetrix markets in the cards layout](docs/screenshot-markets.png)

## Contents

- [Features](#features)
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

## Features

A page-by-page look at what Phoetrix shows. Wording stays plain; every item below is in the live app.

### 🔥 Landing (`/`)

A full-screen welcome with live headline figures, a 24-hour volume-by-hour strip, the top movers, and two action tiles: enter the dashboard, or trade on Phoenix. The headline figures include a **Net deposits · 30d** card (once the deposits index has data) that opens Accounts & deposits.

### 📊 Overview (`/dashboard`)

The main desk: TVL, open interest, 24-hour and all-time volume, all-time fees, accounts, long/short open interest, 24-hour liquidations, the top pair and the best 24-hour mover. A **Net deposits · 30d** card (with a 30-day trend) links to the deposits page once the deposits index has data.

From here you can also open:

- The **trading volume** explorer — stacked by market, as a total, or as share %; 7D–All ranges; a cumulative switch; Top 5, Top 10, Top 20, Top 30 or All (top 30 plus Other), or a pick list of up to 30 markets (chips with icons and colours, plus a wrapping, scrollable chart legend); drag-to-zoom; click a day for that day's split and an all-time-by-market chart.
- Open-interest history, TVL with turnover, and fees with a cumulative line.
- **Taker flow** for the last 24 hours (buy vs sell) and a link through to liquidations.
- **Trader profitability** — how many scanned accounts are in profit versus at a loss, with long/short open interest.
- A market heatmap, long vs short positioning, open-interest leader tiles, and 24-hour gainers and losers.
- **Realised volatility** (annualised from 5-minute log returns, top 8 by volume) and an 8-market **return-correlation** heatmap (crypto mixed with stocks).
- A funding heatmap, with a link to the full funding page.

### 🗂️ Markets (`/markets`)

A screener for every Phoenix perp, with sector chips, sparklines and open-interest cap usage. Switch between a **card** layout (the default) and a **table**. Sector donut, sector comparison and top open interest sit alongside. `/rwa` is the same view limited to stocks, ETFs, commodities and FX.

Below the screener: the **ten busiest markets' share of volume** each day, **volume to open interest** (7-day average volume divided by 7-day average open interest), and **markets listed and removed** by month (first and last month each market traded), 8 months per page.

### 🔎 Market detail (`/markets/[symbol]`)

One market in full: mark price, 24-hour range, volume, open interest and cap, **funding with a countdown to the next payment**, mark versus oracle, spread and listed fees. Price, mark and volume (or trades) on a zoomable chart. Funding history with a running total, trade-versus-mark premium, depth chart, **liquidation map**, book balance with liquidity bands, and the live order book and tape.

### 💸 Funding & carry (`/funding`)

Live 1-hour rates with a **countdown to the next payment**. Phoenix's published **8-hour and yearly equivalents**, plus day, week and month figures scaled from the current hour. A **cost-to-hold calculator** on the selected market (what a position would cost at today's rate). Multi-market funding history (yearly, hourly or cumulative), yearly funding by market, a funding pressure bubble map, a carry ladder (perp leg only, labelled as such), and an **all-markets table** — click a row to pin it and add it to the history chart.

### 📈 Open interest (`/open-interest`)

Exchange open-interest history with daily volume, OI ÷ TVL and volume ÷ OI ratios, a share donut, OI by market, markets closest to their cap, and a full table.

### ⚡ Liquidations (`/liquidations`)

24-hour liquidations by hour, by market and by side, a per-market **liquidation map**, positions at risk, and the liquidation tape.

### 🛡️ Risk (`/risk`)

Leverage distribution, liquidation-price clusters, positions closest to liquidation, a per-market risk score, and mark versus oracle (price-feed health). Realised volatility, correlation, taker flow and trader profitability live on the Overview, where the underlying series are built.

### 👥 Traders (`/traders`) and 🔍 trader lookup (`/trader`, `/trader/[address]`)

Activity funnel, profitability, leverage by side, leaders by profit, volume, size and losses, the biggest open books, and the full leaderboard. Search or paste a wallet to open a profile: account value, a risk card, PnL in 5-minute to 1-day buckets split into realised and open, positions, trades, funding, closed positions and liquidations, with a **robot avatar** for each wallet. Connect Phantom, Solflare or Backpack (read-only — nothing is signed) to jump to your own profile or your leaderboard row.

### 🤖 Versus (`/versus?a=&b=`)

Two wallets head to head, each with its robot avatar. Enter-to-compare with validation and swap, a live badge, last-updated time, auto-refresh, a refresh button and a PnL bucket (5 minutes to 1 day). Wallet PnL banners, portfolio cards, PnL and equity gaps, 24 scored stats, overlaid PnL (total, realised, open, or all parts; cumulative or per bucket), side-by-side risk gauges, exposure by market, and each wallet's positions, fills, funding and closed trades.

### ⚖️ Compare exchanges (`/compare`)

Phoenix versus 24 other venues — 25 in all — on shared markets, from each venue's public API (no keys).

- **On-chain:** Phoenix, Hyperliquid, Lighter, Extended, Variational, RISEx, Pacifica, Backpack, Aster, Paradex, PopDEX, Jupiter Perps, Derive, QFEX, edgeX, Vest, Ondo Perps, ApeX, GMX, Grvt, Arcus and SoDEX.
- **Centralized:** Binance, Bybit and OKX.

An **All markets / Per token** toggle switches the view. **All markets** shows each venue's totals and ranks across every market it lists: Phoenix's rank for open interest and 24h volume, who leads, share bars, and venue cards. **Per token** lets you pick a market to see:

![Compare exchanges: Anthropic (ANT), with Phoenix ranked on open interest, volume and funding](docs/compare-ant.png)

- **Phoenix rank strip** (orange): Phoenix's rank for open interest, 24h volume and funding on that market.
- **Share bars**: each venue's share of open interest and volume with its rank, and Variational's long/short split.
- **Funding leaderboard**: yearly funding per venue, highest first, with a longs-pay / shorts-pay tag, 8 rows per page; venues without the market show "Not listed".
- **Funding spread**: the venue to go long on (lowest funding), the venue to go short on (highest) and the yearly gap.
- **Where Phoenix funding differs most**: a paginated table of assets where Phoenix's yearly funding is furthest from another venue's.
- **Venue cards** with logo, official X account, volume, open interest and market count, and a **share button** for a landscape card in that venue's own colour (24h volume, open interest, rank and share, open interest by market type, a daily volume chart when the venue publishes daily candles, and its top markets).
- **Share card** and **Set an alert** buttons for the selected market.
- **Order book depth, fees and all figures** (open section): order-book depth, spread, slippage, published base-tier maker/taker fees and every figure.

Open interest is converted to US dollars; funding is annualised from each venue's own interval (1h or 8h). Each venue's open interest is the figure that venue itself displays on its official site, dashboard or stats API — not an aggregator-adjusted CoinGecko or DefiLlama number. RISEx, Hyperliquid, Extended, Pacifica, Backpack, Paradex, QFEX, SoDEX and ApeX publish and display two-sided (long plus short) open interest, so that official number is used as-is. Bybit officially switched its Markets, Trading and Open Interest pages to single-counted open interest on 11 June 2026, so we use its `singleOpenInterestValue` field. Variational's figure is its traders' long plus short (those are separate positions against the dealer). GMX is a pool, so we sum long and short the way GMX's official `/stats/summary` does. All-markets Variational totals include every perpetual and swap on the Omni API, not just perpetuals. Binance and Aster do not publish one open-interest total, so the server adds it up market by market (it can take a moment after a restart). Jupiter Perps has no open-interest feed, so its open interest shows a dash. Order books come from each venue's public order-book endpoint, fetched for the selected market only and cached for a few seconds. Fees are each venue's published base-tier maker/taker rates, with the source labelled (Aster's taker rate depends on the market group; Paradex shows the Retail rate). Variational is quote-based (RFQ) with no order book, so it shows its quoted spread and $100k cost and a short note in place of depth. Pacifica's public book has only the 10 best levels per side, so deep slippage can read blank. Jupiter and GMX trade against a pool rather than an order book, so they have no slippage figure; Vest's book can be too thin to size a $100k trade. All venue calls go through the server API with a 60-second cache.

### 🏆 Where Phoenix wins (`/wins`)

Every market where Phoenix is first, or second or third, against the other venues. Five measures per market: **cheapest funding for longs**, **best funding for shorts**, **tightest spread**, **open interest** and **volume**. Slim full-width rows with a rank badge per measure (orange when Phoenix is #1, outlined for #2 and #3, hover to see who leads), a Trade link to the market on Phoenix, category filters (Crypto, Stocks, ETFs, Commodities, FX), a measure filter, a "#1 only / Top 3" switch and 8 rows per page. Funding is annualised so venues with hourly and 8-hourly rates compare fairly. Spread needs a live order book from every venue, so it is measured on the 12 busiest markets and refreshed every few minutes; other markets show a dash. A "How to read this" panel explains every rank.

![Where Phoenix wins: markets where Phoenix ranks first or near the top, with category and measure filters](docs/wins.png)

### 📉 Phoenix market share (`/share`)

Phoenix's share of open interest and volume across every venue on the compare page, with a point recorded about every hour, for all markets together and for every market Phoenix lists that has a recorded share. The count on the page and in the API comes from the live venue list, not a fixed number. The chart starts the moment recording starts and says **"collecting since …"**; nothing earlier is made up. Below it, a clearly labelled **Phoenix-only** chart shows Phoenix's own real daily volume and open interest from its public exchange stats (not a share). History is stored in `CACHE_DIR`, so it survives redeploys. Times are shown in your timezone.

Recording began on 2 December 2026 across the original 13 venues. From 3 December 2026, each new hourly point includes every venue on the compare page. Earlier points are left as they were, so the all-markets share can step down when the set grows; that is a change in coverage, not a sudden drop in Phoenix open interest or volume. Venues with no open-interest feed (currently Jupiter Perps) are left out of the open-interest total and still counted in volume.

Three longer-history charts sit below:

- **Weekly volume vs perp DEXs**: Phoenix's volume over trailing 7-day windows as a percentage of Hyperliquid, Aster, Lighter and Variational, plus Phoenix's share of all of them combined. Other venues come from CoinGecko's daily exchange volume (BTC, converted at CoinGecko's BTC price); Phoenix comes from its own exchange stats.
- **Weekly volume vs Binance, OKX and Bybit**: the same, against the big centralized futures exchanges.
- **Open interest vs perp DEXs**: Phoenix's open interest as a percentage of each venue's, per day, from DefiLlama's open-interest overview (Phoenix is tracked there from 28 March 2026).

### 👛 Accounts & deposits (`/accounts`)

- **Deposits and withdrawals by month**, with a picker for any month and a **new vs returning** split (accounts first funded that month vs earlier), plus **daily net deposits** for the last 60 days.
- **Accounts first funded** per month and **accounts still active by month first funded** (share with any collateral movement in each later month), 8 cohorts per page.
- Built by Phoetrix's own **deposits index**: it reads every leaderboard account's public collateral history (`/v1/trader/{wallet}/collateral-history-v2`), ignores moves between an account's own subaccounts, keeps the result on the server volume, and refreshes recently active accounts in small background batches. While the first pass runs the page says **"indexing X of Y accounts"** and totals cover indexed accounts only. Accounts that never traded are not on the leaderboard and are not counted.
- **Account value held by the largest 10, 100 and 1,000 accounts**, as a share of all leaderboard account value (which includes open profit and loss), recorded once a day from the day recording started.
- **Accounts by state** (holding at least $1 vs emptied) and **volume per active account** (30-day volume divided by accounts active in 30 days).

### 🖼️ Share cards

A **Share card** button on the compare page and on every market page opens a branded 1200×675 PNG (Phoetrix logo, the market, Phoenix's rank for open interest, volume and funding, price, funding, spread and fee). Download it, copy it to the clipboard, or open a ready-made X post. The same image is available at `/api/card?symbol=BTC`.

Each venue card on the compare page also has a share button. It makes a landscape PNG in that venue's own colour, with its 24h volume, open interest, rank and share, open interest by market type, a daily volume chart when the venue publishes daily candles, and its top markets. The same image is at `/api/share-card/{venue}`.

![A Phoetrix share card for the ANT market: Phoenix's rank for open interest, volume and funding](docs/share-card.png)

### 🔔 Telegram alerts (`/alerts`)

Bring your own bot: a guided four-step setup. (1) Create a bot with @BotFather and paste its token; (2) message your bot and Phoetrix detects your chat on its own; (3) choose alerts per market; (4) switch them on. Eleven kinds of alert in two groups, any mix on any Phoenix market (up to 10). **Phoenix against other venues:**

- **Funding gap** above a level you set (% a year) between Phoenix and any other venue.
- **Cheapest price**: Phoenix has the lowest price of all venues, by at least a number of basis points.
- **Best funding for longs** and **best funding for shorts**: Phoenix becomes #1.
- **Phoenix becomes #1** for spread, open interest or volume.

**Phoenix market activity:**

- **Big price move**: the price moves more than X% in one hour, up or down (compared with the price an hour ago, from Phoenix candles).
- **Funding flip**: Phoenix funding changes sign (fires each time it flips).
- **Open interest jump**: open interest grows by more than X% in one hour. This compares with Phoetrix's own readings taken every couple of minutes (kept on the volume), so it needs about 45 minutes of readings before it can alert after a fresh start.
- **Liquidation spike**: more than $X liquidated on the market in one hour (Phoenix's public trade feed).
- **Whale trade**: a single fill above $X. Only fills after you switch the alert on count.
- **Near the open-interest cap**: open interest above X% of Phoenix's cap for that market (fires once when it crosses).

Each alert is a formatted message with a **chart image** (venues side by side, Phoenix in orange), a **Trade on Phoenix** button that opens that market, and a **View on Phoetrix** button. Every alert has its own cooldown (15 minutes to 24 hours); "becomes best" alerts fire once when Phoenix gets there. A "How it works" button on the page explains it all.

Your bot token is stored only on the server (in `CACHE_DIR/alerts.json`, mode 600), is never sent back to the browser, and is never logged. You can delete a setup at any time and the token is erased. Requests that carry tokens are rate limited per IP.

Two real alerts delivered to Telegram: Phoenix had the lowest ANT price, with the price-gap chart and the Trade on Phoenix and View on Phoetrix buttons.

![Two Telegram alerts from Phoetrix: Phoenix has the lowest price for ANT, with a price-gap chart](docs/telegram-alerts.png)

### 🔌 API (`/api-docs`)

Free JSON endpoints for agents and scripts, no key needed, CORS open, cached with `Cache-Control` and `ETag` (a repeat call can be a tiny `304`): `/api/v1/compare?symbol=`, `/api/v1/wins`, `/api/v1/share-history`, `/api/v1/venue-share`, `/api/v1/deposits`, `/api/v1/accounts` and `/api/v1/market-structure`. The docs page has copy-ready `curl` examples; `public/llms.txt` and `AGENTS.md` describe them for AI agents.

```bash
export PHOETRIX_URL=https://your-phoetrix-host
curl -s "$PHOETRIX_URL/api/v1/compare?symbol=SOL"
curl -s "$PHOETRIX_URL/api/v1/wins?category=FX&metric=fundShort&top=1&limit=10"
curl -s "$PHOETRIX_URL/api/v1/share-history?symbol=BTC"
curl -s "$PHOETRIX_URL/api/v1/venue-share"
curl -s "$PHOETRIX_URL/api/v1/deposits"
```

![The API page: quick start, every endpoint with parameters, and copyable curl examples](docs/api-docs.png)

### 💰 Fees & TVL (`/fees`)

Daily, weekly or monthly fees with a cumulative line, take rate, volume versus fee rate, fee yield on TVL, a TVL chart with turnover, estimated fees by market (labelled as estimates) and an estimated monthly table.

### 🌍 Global context (`/global`)

Crypto market cap, BTC dominance, Fear & Greed, BTC price, Solana and Phoenix TVL, chains by TVL, the top 10 coins and trending coins. Non-Phoenix sources are labelled in the app.

### 📡 Live tape (`/live`)

A real-time tape of trades across all Phoenix markets, with a per-market book and price chart when you pin a pair.

### 📷 Chart camera

Most panels have a camera button that saves a snapshot of that chart, with the Phoetrix mark in the corner, for sharing or reference.

## Pages

| Path | What you see |
| --- | --- |
| `/` | Landing |
| `/dashboard` | Overview |
| `/markets`, `/markets/[symbol]` | Screener and market pages |
| `/compare` | Cross-exchange comparison (on-chain and centralized) |
| `/wins` | Where Phoenix wins: markets where it leads on funding, spread, open interest or volume |
| `/share` | Phoenix market share over time |
| `/alerts` | Telegram alerts (bring your own bot) |
| `/api-docs` | API documentation |
| `/rwa` | Stocks, ETFs, commodities and FX |
| `/funding` | Funding and carry |
| `/open-interest` | Open interest |
| `/live` | Live tape |
| `/traders` | Trader stats and leaderboard (`/leaderboard` redirects here) |
| `/accounts` | Deposits and withdrawals, first-funded cohorts, retention, account concentration |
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
| Weekly volume of other venues | CoinGecko daily exchange volume (not Phoenix) |
| Open interest of other venues | DefiLlama open-interest overview (not Phoenix) |
| Deposits index | `GET /v1/trader/{wallet}/collateral-history-v2` for every leaderboard account |
| Trader positions, margin, liquidation prices | `GET /v1/trader/state/{wallet}` |
| Trader profit history, trades, funding, liquidations, deposits | `GET /v1/users/{wallet}/…` |

**Compare venues**: volume, open interest, funding, order books and fees on `/compare` come from each venue's official public API (no keys). The 25 venues are Phoenix, Hyperliquid, Lighter, Extended, Variational, RISEx, Pacifica, Backpack, Aster, Paradex, PopDEX, Jupiter Perps, Derive, QFEX, edgeX, Vest, Ondo Perps, ApeX, GMX, Grvt, Arcus and SoDEX (on-chain), and Binance, Bybit and OKX (centralized).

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

Phoenix's API has per-trader liquidation history but no exchange-wide liquidation feed. Phoetrix builds one from **Phoenix's own public trade feed**: every fill whose instruction is a liquidation (`LiquidateViaMarketOrder`) is a forced close. On start it backfills the last 24 hours of fills per market, then adds new liquidations live from the WebSocket. A liquidation sell closes a long, a liquidation buy closes a short. This needs no custom on-chain decoding, so it is exactly as reliable as Phoenix's trade feed.

## How it works

- **Next.js 15 (App Router) + React 19.** Pages are thin; data comes from the app's own `/api/*` routes.
- **One server-side WebSocket** to Phoenix fans out to every browser via Server-Sent Events (`/api/stream`).
- **Request lane** (`lib/server/cache.ts`): every Phoenix call goes through one scheduler. User-facing requests jump ahead of background work, run in parallel under a token bucket sized to Phoenix's measured limit (about 40 requests per 20 s per IP: 1.9/s sustained, bursts of 30, with 18 tokens always reserved for users), share one network call when identical, and retry on 429 with separate back-off per lane, so background jobs never stall a page.
- **Stale-while-revalidate cache**: a page always gets the last good value instantly while one refresh runs in the background.
- **Disk snapshot**: the cache, volume history, risk scan and liquidation tape are written to `CACHE_DIR` (a Railway volume at `/data`) every 90 seconds and on shutdown, and loaded at boot, so a redeploy serves the last snapshot immediately.
- **Prewarm** (`lib/server/warm.ts`): at boot and on a schedule it refreshes 15m/1h/1d candles (price, volume, trade-vs-mark premium) and funding history for every market, page aggregates, the leaderboard and the top wallets, so Versus and trader pages for leaders open from cache.
- **Background jobs** started at boot (`instrumentation.ts`): volume history, leaderboard, risk scan and liquidation backfill.
- **Brand**: the Phoetrix mark (a phoenix flame with a rising bar chart) is the favicon, the animated chart loader and a theme-aware watermark centred behind every chart.
- **Wallets load from the visitor's browser on a cache miss**: Versus and trader pages first ask the server's cache; if the wallet isn't there, the browser fetches it straight from Phoenix (CORS is open) in parallel, using the visitor's own rate budget, and builds it with the same code the server uses (`lib/traderBuild.ts`), like the original app did. The server is the fallback.
- **Avatars**: each wallet gets a deterministic robot avatar from DiceBear's `bottts` style, generated on the server at `/api/avatar/<address>` (no hotlinking).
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
| `CACHE_DIR` | `./data-cache` | Where the cache snapshot, share history and alert setups are persisted (use a volume) |

## Deploy

`railway.json` is included: Nixpacks build, `next start` as the start command, a `/api/health` health check and a 15-second drain on redeploys. Any Node host that keeps a long-running process works; serverless hosts don't, because the WebSocket and background jobs need to stay up.

## Project layout

```
app/                 pages and /api routes
components/          shell, charts, tables, wallet, trader parts
lib/fmt.ts           number and date formatting
lib/server/          Phoenix client, cache, WebSocket hub, jobs (volume, leaderboard, risk, liquidations), compare, board (wins), share history, Telegram alerts
app/api/v1/          public JSON API
app/api/card/        share-card and alert-chart images (next/og)
AGENTS.md            notes and curl examples for AI agents
instrumentation.ts   starts the background jobs
public/              icons, social image, llms.txt
```

## Limits and honesty notes

- Phoenix's public trade feed carries no wallet, so the liquidation tape cannot show who was liquidated (and so has no avatars); positions-at-risk tables do.
- Fees paid and funding net on Versus cover the last 200 fills and 200 funding payments Phoenix returns per wallet; win rate covers the last 100 closed positions.

- Telegram alerts need no server-side bot: each person brings their own. The alert check runs every couple of minutes, so alerts can arrive a few minutes after a level is crossed.
- Market-share history starts when recording starts; it is not back-filled.
- Risk figures cover the scanned accounts, not every account on Phoenix. Coverage is shown next to every market.
- All-time volume starts at Phoenix's public launch and is summed from daily candles.
- Funding rates are shown exactly as Phoenix reports them.
- The wallet connection is read-only: Phoetrix never asks you to sign anything.
