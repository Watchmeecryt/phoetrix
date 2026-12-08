'use client';
import { useEffect, useState } from 'react';
import { Panel } from '@/components/ui';
import { showToast } from '@/components/Snapshot';

type Param = { name: string; desc: string };
type Ep = { path: string; title: string; what: string; params: Param[]; example: string; sample: string; cache: string };

const EPS: Ep[] = [
  {
    path: '/api/v1/compare', title: 'Compare one market', cache: '20 seconds',
    what: 'Phoenix against every other venue that lists the market: price, volume, open interest, funding, spread and fees, plus Phoenix’s rank for each.',
    params: [{ name: 'symbol', desc: 'Phoenix market symbol, such as BTC, SOL or ANT. Default BTC. Other venues’ names for the same asset are matched for you.' }],
    example: '/api/v1/compare?symbol=SOL',
    sample: `{
  "version": 1,
  "symbol": "SOL",
  "updatedAt": "2026-12-02T16:05:16.177Z",
  "phoenixListed": true,
  "phoenixRanks": {
    "openInterest": {
      "rank": 10,
      "of": 25,
      "leader": "binance"
    },
    "volume24h": {
      "rank": 9,
      "of": 25,
      "leader": "binance"
    },
    "spread": {
      "rank": 5,
      "of": 25,
      "leader": "hyperliquid"
    },
    "fundingCheapestForLongs": {
      "rank": 8,
      "of": 25,
      "leader": "bybit"
    },
    "fundingBestForShorts": {
      "rank": 6,
      "of": 25,
      "leader": "risex"
    }
  },
  "fundingSpread": {
    "longVenue": "bybit",
    "shortVenue": "risex",
    "gapYearlyPct": 9.5948
  },
  "venues": [
    {
      "id": "phoenix",
      "name": "Phoenix",
      "nativeSymbol": "SOL",
      "markPrice": 72.14,
      "volume24hUsd": 2121209.7635,
      "openInterestUsd": 2071582.3396,
      "fundingYearlyPct": 10.9287,
      "fundingHourlyPct": 0.0012,
      "spreadBps": 1.3859,
      "takerFeeBps": 3.5,
      "makerFeeBps": 0.5,
      "feeSource": "Phoenix API",
      "slippage100kBps": 4.0269,
      "note": null
    },
    {
      "id": "hyperliquid",
      "name": "Hyperliquid",
      "nativeSymbol": "SOL",
      "markPrice": 72.096,
      "volume24hUsd": 99704298.2722,
      "openInterestUsd": 281073723.7037,
      "fundingYearlyPct": 10.1535,
      "fundingHourlyPct": 0.0012,
      "spreadBps": 0.1386,
      "takerFeeBps": 4.5,
      "makerFeeBps": 1.5,
      "feeSource": "Hyperliquid docs, base tier",
      "slippage100kBps": 1.8062,
      "note": null
    }
  ]
}`,
  },
  {
    path: '/api/v1/wins', title: 'Where Phoenix wins', cache: '60 seconds',
    what: 'Markets where Phoenix is first, or in the top 3, on cheapest funding for longs, best funding for shorts, tightest spread, open interest and volume.',
    params: [
      { name: 'category', desc: 'Crypto, Stocks, ETFs, Commodities or FX. Optional.' },
      { name: 'metric', desc: 'fundLong, fundShort, spread, oi or volume. Optional; without it, any measure counts.' },
      { name: 'top', desc: '1 for outright wins (default) or 3 for the top three.' },
      { name: 'limit, offset', desc: 'Paging. limit is 1 to 200 (default 50).' },
    ],
    example: '/api/v1/wins?category=FX&metric=fundShort&top=1&limit=3',
    sample: `{
  "version": 1,
  "updatedAt": "2026-12-02T16:09:17.663Z",
  "venues": 25,
  "filter": {
    "category": "FX",
    "metric": "fundShort",
    "top": 1
  },
  "total": 2,
  "offset": 0,
  "limit": 3,
  "note": "Ranks: 1 is best. fundLong = cheapest funding for longs, fundShort = best funding for shorts. spread is measured only on the busiest markets (spreadMarkets). oi ranks leave out venues with no bulk open-interest feed.",
  "markets": [
    {
      "symbol": "GBPUSD",
      "name": "Pound Sterling",
      "category": "FX",
      "venuesListing": 5,
      "wins": 2,
      "top3": 3,
      "ranks": {
        "fundLong": {
          "rank": 4,
          "of": 4
        },
        "fundShort": {
          "rank": 1,
          "of": 4
        },
        "oi": {
          "rank": 1,
          "of": 4
        },
        "volume": {
          "rank": 2,
          "of": 4
        }
      },
      "leaders": {
        "fundLong": "hyperliquid",
        "fundShort": "phoenix",
        "oi": "phoenix",
        "volume": "hyperliquid"
      },
      "phoenix": {
        "mark": 1.303,
        "oiUsd": 7625123.3385,
        "volume24h": 83125.5988,
        "fundingYearly": 15.5194,
        "spreadBps": null
      }
    }
  ]
}`,
  },
  {
    path: '/api/v1/venue-share', title: 'Weekly volume and open interest share', cache: '10 minutes',
    what: 'Phoenix’s volume over trailing 7-day windows as a percentage of Hyperliquid, Aster, Lighter, Variational, Binance, OKX and Bybit (CoinGecko daily exchange volume), and Phoenix’s open interest as a percentage of other perp DEXs per day (DefiLlama). dexCombined and combined are Phoenix’s share of the total.',
    params: [],
    example: '/api/v1/venue-share',
    sample: `{ "version": 1, "weeklyVolume": { "rows": [{ "t": 1796601600000, "hyperliquid": 0.36, "aster": 2.04, "binance": 0.059, "dexCombined": 0.23 }] }, "openInterest": { "rows": [{ "t": 1796688000000, "hyperliquid": 1.07, "combined": 0.76 }] } }`,
  },
  {
    path: '/api/v1/deposits', title: 'Deposits and withdrawals', cache: '5 minutes',
    what: 'Monthly deposits and withdrawals in US dollars across indexed leaderboard accounts, net from new vs returning accounts, accounts first funded per month, retention by first-funded month, and 60 days of daily flows. indexed and total show how many accounts are covered.',
    params: [],
    example: '/api/v1/deposits',
    sample: `{ "version": 1, "complete": false, "indexed": 358, "total": 20160, "months": [{ "month": "2026-11", "deposits": 0, "withdrawals": 0, "net": 0, "netNew": 0, "netReturning": 0, "firstFunded": 0 }], "last30": { "net": 0 } }`,
  },
  {
    path: '/api/v1/accounts', title: 'Account concentration and states', cache: '5 minutes',
    what: 'Account value held by the largest 10, 100 and 1,000 leaderboard accounts (includes open profit and loss), accounts holding a balance vs emptied, 30-day volume per active account, and one point per day since recording started.',
    params: [],
    example: '/api/v1/accounts',
    sample: `{ "version": 1, "now": { "top10": 10471889, "top100": 13307496, "top1000": 14255042, "total": 14351390, "holding": 5113, "emptied": 15047, "active30": 5292, "vol30": 1161338576 }, "history": [] }`,
  },
  {
    path: '/api/v1/market-structure', title: 'Market structure', cache: '10 minutes',
    what: 'Daily share of Phoenix volume in the ten busiest markets, the volume to open interest ratio (7-day averages), and markets listed and removed by month.',
    params: [],
    example: '/api/v1/market-structure',
    sample: `{ "version": 1, "top10": [{ "t": 1796601600000, "share": 78.2, "markets": 104 }], "volOi": [{ "t": 1796601600000, "ratio": 0.9 }], "listing": [{ "month": "2026-12", "listed": [], "removed": [] }] }`,
  },
  {
    path: '/api/v1/share-history', title: 'Phoenix market share history', cache: '2 minutes',
    what: 'Phoenix’s share of open interest and volume across every venue on the compare page, one point about every hour from the day collection started, plus Phoenix’s own daily volume and open interest. venues is the live list; volumeVenues and oiVenues are the counts used on the latest point.',
    params: [
      { name: 'symbol', desc: 'One of the tracked markets (listed in the response) for that market’s share. Without it you get the all-markets share.' },
      { name: 'since', desc: 'Only points after this time, in milliseconds since 1970. Optional.' },
    ],
    example: '/api/v1/share-history',
    sample: `{
  "version": 1,
  "collectingSince": "2026-12-02T15:31:40.056Z",
  "intervalMinutes": 60,
  "venues": 25,
  "volumeVenues": 25,
  "oiVenues": 24,
  "oiOmitted": [
    "Jupiter Perps"
  ],
  "symbols": [
    "BTC",
    "ETH",
    "SOXL",
    "SNDK",
    "GOLD"
  ],
  "symbol": null,
  "points": [
    {
      "t": "2026-12-02T15:31:40.056Z",
      "openInterestSharePct": 0.1526,
      "volumeSharePct": 0.0271
    }
  ],
  "phoenixDaily": [
    {
      "t": "2026-11-30T00:00:00.000Z",
      "volumeUsd": 41109023.377,
      "openInterestUsd": 40461411.0928
    },
    {
      "t": "2026-12-01T00:00:00.000Z",
      "volumeUsd": 28327342.6814,
      "openInterestUsd": 40479478.4629
    }
  ]
}`,
  },
];

function Copy({ text }: { text: string }) {
  return <button type="button" className="btn" onClick={() => { navigator.clipboard?.writeText(text).then(() => showToast('Copied'), () => showToast('Copy failed')); }}>Copy</button>;
}

export function ApiDocs() {
  const [origin, setOrigin] = useState('https://YOUR-PHOETRIX-HOST');
  useEffect(() => setOrigin(window.location.origin), []);
  return (
    <>
      <div className="hero">
        <div>
          <h2>API</h2>
          <p>Free JSON for agents, bots and spreadsheets. It is the same data the compare, “Where Phoenix wins” and “Phoenix share” pages use. No key, open to any website (CORS), read-only.</p>
        </div>
      </div>

      <Panel snapshot={false} title="Quick start" pad>
        <div className="how">
          <p>Set the address once, then call any endpoint:</p>
          <div className="api-code"><pre>{`export PHOETRIX_URL=${origin}\ncurl -s "$PHOETRIX_URL/api/v1/compare?symbol=BTC"`}</pre><Copy text={`export PHOETRIX_URL=${origin}\ncurl -s "$PHOETRIX_URL/api/v1/compare?symbol=BTC"`} /></div>
          <p><b>Caching and limits.</b> Every answer is cached on our side and sent with <code>Cache-Control</code> and an <code>ETag</code>. Repeat the request with <code>If-None-Match</code> and an unchanged answer costs a tiny 304 reply. Data refreshes about once a minute, so polling faster gains nothing. Be kind: one request every 15 seconds per endpoint is plenty. Errors return <code>{`{ "error": "…" }`}</code> with a normal HTTP status.</p>
          <p><b>Units.</b> Dollar figures are US dollars. Funding is a percent per year (<code>…YearlyPct</code>) or per hour. Spread and fees are basis points (1 bp = 0.01%). Times are ISO 8601 in UTC.</p>
          <div className="api-code"><pre>{`curl -s "$PHOETRIX_URL/api/v1/compare?symbol=BTC" -H 'If-None-Match: "<etag from the last reply>"' -i`}</pre><Copy text={`curl -s "$PHOETRIX_URL/api/v1/compare?symbol=BTC" -H 'If-None-Match: "<etag from the last reply>"' -i`} /></div>
        </div>
      </Panel>

      {EPS.map((e) => {
        const cmd = `curl -s "$PHOETRIX_URL${e.example}"`;
        return (
          <Panel snapshot={false} key={e.path} title={e.title} note={<code>GET {e.path}</code>} pad>
            <div className="how">
              <p>{e.what} Cached for {e.cache}.</p>
              <table className="tbl slim api-params"><thead><tr><th>Parameter</th><th>What it does</th></tr></thead><tbody>{e.params.map((p) => <tr key={p.name}><td><code>{p.name}</code></td><td>{p.desc}</td></tr>)}</tbody></table>
              <div className="api-code"><pre>{cmd}</pre><Copy text={cmd} /></div>
              <details><summary>Example reply (real output, trimmed)</summary><pre className="api-sample">{e.sample}</pre></details>
            </div>
          </Panel>
        );
      })}

      <Panel snapshot={false} title="For AI agents" pad>
        <div className="how">
          <p>Everything above is also described in plain text at <code>/llms.txt</code>, and the repository has an <code>AGENTS.md</code> with the same examples. A typical agent flow: call <code>/api/v1/wins?top=1</code> to find markets where Phoenix leads, then <code>/api/v1/compare?symbol=…</code> for the detail on one of them.</p>
        </div>
      </Panel>
    </>
  );
}
