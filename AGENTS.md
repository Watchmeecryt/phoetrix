# Phoetrix for agents

Phoetrix is a read-only analytics dashboard for Phoenix perpetual futures on Solana. It ranks Phoenix against 24 other venues using each venue's public API. The 25 venues are Phoenix, Hyperliquid, Lighter, Extended, Variational, RISEx, Pacifica, Backpack, Aster, Paradex, PopDEX, Jupiter Perps, Derive, QFEX, edgeX, Vest, Ondo Perps, ApeX, GMX, Grvt, Arcus and SoDEX (on-chain), and Binance, Bybit and OKX (centralized). No keys are needed to call it.

Set the address of your Phoetrix deployment once:

```bash
export PHOETRIX_URL=https://your-phoetrix-host
```

## JSON endpoints (all GET, CORS open, cached, ETag)

| Endpoint | What you get |
| --- | --- |
| `/api/v1/compare?symbol=BTC` | One market across every venue that lists it: price, 24h volume, open interest, funding (yearly and hourly), spread, fees, and Phoenix's rank for each. |
| `/api/v1/wins` | Markets where Phoenix is #1 (or top 3) on cheapest funding for longs, best funding for shorts, tightest spread, open interest and volume. |
| `/api/v1/share-history` | Phoenix's share of open interest and volume across every venue on the compare page, one point about every hour from the day collection started, plus Phoenix's own daily volume and open interest. The reply includes `venues` (the live list), `volumeVenues`, `oiVenues` and `oiOmitted`. |
| `/api/v1/venue-share` | Phoenix's weekly volume as a % of Hyperliquid, Aster, Lighter, Variational, Binance, OKX and Bybit (trailing 7 days, daily), plus Phoenix's open interest as a % of other perp DEXs per day (DefiLlama). |
| `/api/v1/deposits` | Monthly deposits and withdrawals (USD), net from new vs returning accounts, accounts first funded per month, retention by first-funded month, 60 days of daily flows, and `indexed` / `total` accounts covered. |
| `/api/v1/accounts` | Account value held by the largest 10, 100 and 1,000 leaderboard accounts, accounts holding a balance vs emptied, volume per active account, and one point per day since recording started. |
| `/api/v1/market-structure` | Daily share of volume in the ten busiest markets, volume to open interest ratio, and markets listed and removed by month. |

### Examples that work as written

```bash
# Phoenix against every venue on SOL
curl -s "$PHOETRIX_URL/api/v1/compare?symbol=SOL"

# Phoenix's open-interest rank on BTC (needs jq)
curl -s "$PHOETRIX_URL/api/v1/compare?symbol=BTC" | jq '.phoenixRanks.openInterest'

# Stocks where Phoenix has the cheapest funding for longs
curl -s "$PHOETRIX_URL/api/v1/wins?category=FX&metric=fundShort&top=1&limit=10"

# Every market where Phoenix is #1 on anything, first 20
curl -s "$PHOETRIX_URL/api/v1/wins?top=1&limit=20" | jq '.markets[] | {symbol, wins, ranks}'

# Phoenix's share of BTC open interest and volume over time
curl -s "$PHOETRIX_URL/api/v1/share-history?symbol=BTC"
```

### Parameters

- `compare`: `symbol` is a Phoenix market symbol (BTC, SOL, ANT, ...). Other venues' names for the same asset are matched.
- `wins`: `category` is Crypto, Stocks, ETFs, Commodities or FX. `metric` is `fundLong`, `fundShort`, `spread`, `oi` or `volume`. `top` is `1` or `3`. `limit` (1 to 200) and `offset` page the list.
- `share-history`: `symbol` picks one of the tracked markets listed in the reply. `since` is a time in milliseconds since 1970.

### Reading the answers

- Ranks: 1 is best. `fundLong` ranks the lowest funding first (cheapest for longs). `fundShort` ranks the highest first (best for shorts).
- Funding is a percent per year (`fundingYearlyPct`). Spread and fees are basis points (1 bp = 0.01%). Money is US dollars. Times are ISO 8601 UTC.
- Spread ranks exist only for the busiest markets (listed in `spreadMarkets`). Open-interest ranks leave out venues with no bulk open-interest feed.
- `venue-share`: values are Phoenix as a percentage of each venue. `dexCombined` / `combined` are Phoenix's share of Phoenix plus the listed venues.
- `deposits`: totals cover indexed accounts only; check `indexed` against `total` (or `complete`). Moves between an account's own subaccounts are excluded.
- `accounts`: concentration is a share of leaderboard account value, which includes open profit and loss.
- `share-history` starts empty and fills in from the moment collection began (`collectingSince`). Nothing earlier is estimated. `venues` is the live compare list; `volumeVenues` and `oiVenues` are the counts used on the latest point. `phoenixDaily` is Phoenix-only real history and is not a share.

### Caching and politeness

Replies carry `Cache-Control` and an `ETag`. Send `If-None-Match` with the last ETag and an unchanged answer returns a small `304`. Data refreshes about once a minute, so one request every 15 seconds per endpoint is plenty.

```bash
curl -si "$PHOETRIX_URL/api/v1/compare?symbol=BTC" | grep -i '^etag'
```

## Other JSON endpoints

`/api/markets`, `/api/pulse`, `/api/funding/{SYMBOL}`, `/api/candles/{SYMBOL}?tf=1h`, `/api/book/{SYMBOL}`, `/api/leaderboard`, `/api/risk` and more are listed in `public/llms.txt`.

## Working on the code

- Next.js app router. Pages are in `app/`, JSON routes in `app/api/`, server code in `lib/server/`.
- Venue loaders and the symbol resolver: `lib/server/compare.ts`, `lib/venues.ts`.
- Rankings for "Where Phoenix wins": `lib/server/board.ts`. Share history: `lib/server/shareHistory.ts`. Telegram alerts: `lib/server/alerts.ts`. Share cards and alert charts: `app/api/card/route.tsx`.
- Server state that must survive restarts (share history, alert setups) is written to `CACHE_DIR`.
- Design: orange `#FF7A00`, sharp corners, dark and light themes.
