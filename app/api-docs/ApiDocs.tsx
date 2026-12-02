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
  "updatedAt": "2026-12-02T15:20:11.000Z",
  "phoenixRanks": {
    "openInterest": { "rank": 11, "of": 12, "leader": "binance" },
    "volume24h": { "rank": 12, "of": 13, "leader": "binance" },
    "fundingCheapestForLongs": { "rank": 4, "of": 13, "leader": "okx" }
  },
  "fundingSpread": { "longVenue": "okx", "shortVenue": "phoenix", "gapYearlyPct": 9.4 },
  "venues": [{ "id": "phoenix", "name": "Phoenix", "markPrice": 142.1, "volume24hUsd": 1200000,
    "openInterestUsd": 800000, "fundingYearlyPct": 11, "spreadBps": 0.9, "takerFeeBps": 3.5 }]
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
    example: '/api/v1/wins?category=Stocks&metric=fundLong&top=1&limit=5',
    sample: `{
  "version": 1,
  "total": 14,
  "filter": { "category": "Stocks", "metric": "fundLong", "top": 1 },
  "markets": [{ "symbol": "NVDA", "category": "Stocks", "wins": 2, "top3": 4,
    "ranks": { "fundLong": { "rank": 1, "of": 6 }, "volume": { "rank": 3, "of": 7 } },
    "leaders": { "fundLong": "phoenix" } }]
}`,
  },
  {
    path: '/api/v1/share-history', title: 'Phoenix market share history', cache: '2 minutes',
    what: 'Phoenix’s share of open interest and volume across the compare venues, one point about every hour from the day collection started, plus Phoenix’s own daily volume and open interest.',
    params: [
      { name: 'symbol', desc: 'One of the tracked markets (listed in the response) for that market’s share. Without it you get the all-markets share.' },
      { name: 'since', desc: 'Only points after this time, in milliseconds since 1970. Optional.' },
    ],
    example: '/api/v1/share-history',
    sample: `{
  "version": 1,
  "collectingSince": "2026-12-02T16:00:00.000Z",
  "intervalMinutes": 60,
  "symbols": ["BTC", "ETH", "SOL", "HYPE", "ZEC"],
  "points": [{ "t": "2026-12-02T16:00:00.000Z", "openInterestSharePct": 0.31, "volumeSharePct": 0.12 }],
  "phoenixDaily": [{ "t": "2026-12-01T00:00:00.000Z", "volumeUsd": 6400000, "openInterestUsd": 40100000 }]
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
              <details><summary>Example reply (shortened, values are illustrative)</summary><pre className="api-sample">{e.sample}</pre></details>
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
