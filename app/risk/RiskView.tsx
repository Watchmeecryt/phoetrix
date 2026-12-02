'use client';
import Link from 'next/link';
import { useMemo, useState } from 'react';
import { Chart } from '@/components/Chart';
import { CountUp } from '@/components/CountUp';
import { Addr, Empty, Kpi, Pager, Panel, Seg, Skeleton, Sym, Tip, paginate } from '@/components/ui';
import { useApi } from '@/components/useApi';
import { ago, dateTime, explorerTx, num, pct, price, usd } from '@/lib/fmt';
import type { Fill } from '@/lib/types';

type MarketRisk = {
  symbol: string; logo: string | null; oiUsd: number; tracked: number; coverage: number; positions: number; long: number; short: number;
  avgLev: number; lev: number[]; bands: number[]; score: number; near10: number; markOracleBps: number | null;
};
type Near = { user: string; symbol: string; side: 'long' | 'short'; value: number; liq: number | null; mark: number; distance: number; leverage: number };
type Liqs = { ready: boolean; backfilledAt: string | null; total: number; count: number; longs: number; shorts: number; byMarket: { symbol: string; value: number; count: number; longs: number; shorts: number }[]; recent: Fill[] };
type Risk = {
  ready: boolean; at?: string; accounts?: number; progress: number; target: number; bands: number[]; levBuckets: string[];
  markets: MarketRisk[]; near: Near[]; feed: { symbol: string; logo: string | null; mark: number; oracle: number; gapBps: number; volume24h: number }[]; liquidations: Liqs;
};

const SCORE_TIP = 'Risk score = the share of tracked position value that would be liquidated by a price move of 10% or less (0 = none, 100 = all).';

function ScoreCell({ v }: { v: number }) {
  const c = v >= 40 ? 'var(--down)' : v >= 15 ? '#f59e0b' : 'var(--up)';
  return (
    <span className="score">
      <b className="num" style={{ color: c, width: 26, textAlign: 'right' }}>{v}</b>
      <span className="bar-track"><span className="bar-fill" style={{ display: 'block', width: `${v}%`, background: c }} /></span>
    </span>
  );
}

export function RiskView() {
  const { data, error } = useApi<Risk>('/api/risk', { every: 30000 });
  const [page, setPage] = useState(1);
  const [npage, setNpage] = useState(1);
  const [lpage, setLpage] = useState(1);
  const [fpage, setFpage] = useState(1);
  const [sel, setSel] = useState<string | null>(null);
  const [nearSide, setNearSide] = useState<'all' | 'long' | 'short'>('all');

  const markets = data?.markets ?? [];
  const current = markets.find((m) => m.symbol === sel) ?? markets[0];
  const heatRows = markets.slice(0, 12);
  const heatMax = Math.max(1, ...heatRows.flatMap((m) => m.bands));
  const near = useMemo(() => (data?.near ?? []).filter((n) => nearSide === 'all' || n.side === nearSide), [data, nearSide]);
  const feed = useMemo(() => [...(data?.feed ?? [])].sort((a, b) => Math.abs(b.gapBps) - Math.abs(a.gapBps)), [data]);

  if (!data) return <Panel title="Risk">{error ? <Empty>{error}</Empty> : <Skeleton rows={10} />}</Panel>;
  const tracked = markets.reduce((s, m) => s + m.tracked, 0);
  const nearVal = markets.reduce((s, m) => s + m.near10, 0);
  const oiTotal = markets.reduce((s, m) => s + m.oiUsd, 0);
  const liq = data.liquidations;
  const worstFeed = feed[0];
  const mp = paginate(markets, page, 8);
  const np = paginate(near, npage, 8);
  const lp = paginate(liq.recent, lpage, 8);
  const fp = paginate(feed, fpage, 8);
  const bandLabels = data.bands.slice(0, -1).map((b, i) => `${b > 0 ? '+' : ''}${b}…${data.bands[i + 1] > 0 ? '+' : ''}${data.bands[i + 1]}%`);

  return (
    <>
      <div className="hero">
        <div>
          <h2>Risk</h2>
          <p>
            Where Phoenix traders would be liquidated, how much leverage they run and which positions are closest to the edge. Built from Phoenix&apos;s own
            account data: liquidation prices and margin come straight from each account.
          </p>
        </div>
      </div>
      {!data.ready ? (
        <Panel title="Scanning accounts" pad>
          <p className="muted" style={{ margin: 0 }}>Reading accounts from Phoenix… {data.progress} of {data.target || '…'} done. This takes a few minutes after a restart.</p>
          <div className="bar-track" style={{ marginTop: 10 }}><div className="bar-fill" style={{ width: `${data.target ? (data.progress / data.target) * 100 : 3}%` }} /></div>
        </Panel>
      ) : null}
      <div className="grid g-kpi">
        <Kpi label="Tracked positions" tip="Value of open positions in the accounts we scan: the largest and most active accounts on the Phoenix leaderboard." value={data.ready ? <CountUp value={tracked} format={(v) => usd(v)} /> : '…'} sub={data.ready ? `${data.accounts} accounts · ${pct(Math.min(100, (tracked / Math.max(1, 2 * oiTotal)) * 100), 0, false)} of open interest` : undefined} />
        <Kpi label="Within 10% of liquidation" tip="Tracked position value that a price move of 10% or less would liquidate." value={data.ready ? <span className="down"><CountUp value={nearVal} format={(v) => usd(v)} /></span> : '…'} sub={data.ready && tracked ? `${pct((nearVal / tracked) * 100, 1, false)} of tracked` : undefined} />
        <Kpi label="Liquidated · 24h" tip="Value of liquidation trades on Phoenix in the last 24 hours, from Phoenix's public trade feed." value={<CountUp value={liq.total} format={(v) => usd(v)} />} sub={`${liq.count} liquidations${liq.ready ? '' : ' · still loading history'}`} />
        <Kpi label="Longs vs shorts liquidated" tip="Liquidated longs (forced sells) against liquidated shorts (forced buys), last 24 hours." value={<span style={{ fontSize: '0.82em' }}><span className="down">{usd(liq.longs)}</span> / <span className="up">{usd(liq.shorts)}</span></span>} />
        <Kpi label="Widest mark vs oracle gap" tip="Largest difference between Phoenix's mark price and its oracle price right now, in basis points (1 bp = 0.01%)." value={worstFeed ? `${worstFeed.gapBps.toFixed(1)} bps` : '—'} sub={worstFeed?.symbol} />
      </div>

      {data.ready ? (
        <>
          <Panel title="Market risk" note={data.at ? `accounts read ${ago(data.at)}` : undefined} tip={SCORE_TIP}>
            <div className="tbl-wrap">
              <table className="tbl">
                <thead>
                  <tr>
                    <th>Market</th>
                    <th>Risk score<Tip text={SCORE_TIP} /></th>
                    <th className="r">Tracked value<Tip text="Value of open positions in scanned accounts, both sides." /></th>
                    <th className="r hide-sm">Coverage<Tip text="Tracked value as a share of the market's total open positions (longs plus shorts)." /></th>
                    <th className="r">Avg leverage<Tip text="Average account leverage, weighted by position size." /></th>
                    <th className="r hide-sm">Long / short<Tip text="Share of tracked value that is long." /></th>
                    <th className="r hide-sm">Mark vs oracle<Tip text="How far Phoenix's mark price is from its oracle price, in basis points." /></th>
                  </tr>
                </thead>
                <tbody>
                  {mp.rows.map((m) => (
                    <tr key={m.symbol} className={`click ${current?.symbol === m.symbol ? 'me' : ''}`} onClick={() => setSel(m.symbol)}>
                      <td><Sym symbol={m.symbol} logo={m.logo} /></td>
                      <td><ScoreCell v={m.score} /></td>
                      <td className="r num">{usd(m.tracked)}</td>
                      <td className="r num hide-sm">{pct(m.coverage, 0, false)}</td>
                      <td className="r num">{m.avgLev.toFixed(1)}×</td>
                      <td className="r num hide-sm">{pct((m.long / Math.max(1, m.tracked)) * 100, 0, false)} long</td>
                      <td className="r num hide-sm">{m.markOracleBps != null ? `${m.markOracleBps.toFixed(1)} bps` : '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pager page={mp.page} pages={mp.pages} total={mp.total} onPage={setPage} unit="markets" />
          </Panel>

          <Panel title="Liquidation clusters" note="where tracked positions would be liquidated, relative to the current price" tip="Each cell is the value of positions whose Phoenix liquidation price sits in that price band. Left of centre: longs that a fall would liquidate. Right: shorts that a rise would liquidate." pad>
            <div className="tbl-wrap">
              <div className="lheat" style={{ gridTemplateColumns: `70px repeat(${bandLabels.length}, minmax(36px, 1fr))` }}>
                <div className="h" />
                {data.bands.slice(0, -1).map((b, i) => <div key={i} className="h">{b === 0 ? '0' : `${b > 0 ? '+' : ''}${b}`}</div>)}
                {heatRows.map((m) => (
                  <div key={m.symbol} style={{ display: 'contents' }}>
                    <div className={`m ${current?.symbol === m.symbol ? 'on' : ''}`} onClick={() => setSel(m.symbol)}>{m.symbol}</div>
                    {m.bands.map((v, i) => (
                      <div key={i} className="c" title={`${m.symbol} · ${bandLabels[i]} · ${usd(v)}`} style={{ background: v ? `rgba(255, 122, 0, ${0.12 + 0.88 * Math.sqrt(v / heatMax)})` : 'var(--card-2)', color: v / heatMax > 0.35 ? '#000' : 'var(--muted)' }}>
                        {v ? (v < 1000 ? '<1K' : usd(v).replace('$', '')) : ''}
                      </div>
                    ))}
                  </div>
                ))}
              </div>
            </div>
            <p className="muted" style={{ margin: '10px 0 0', fontSize: 12 }}>Columns are the liquidation price relative to the current mark price, in %. Brighter orange = more value liquidated at that level.</p>
          </Panel>

          {current ? (
            <div className="grid g-2">
              <Panel title={`${current.symbol} leverage`} tip="How much tracked position value sits in accounts at each leverage level." pad>
                <Chart key={'lev' + current.symbol} type="bar" height={220} series={[{ name: 'Position value', color: '#ff7a00', points: current.lev.map((v, i) => ({ t: i, v })) }]} fmtY={(v) => usd(v)} fmtX={(i) => data.levBuckets[i] ?? ''} />
              </Panel>
              <Panel title={`${current.symbol} liquidation levels`} tip="Value that would be liquidated in each price band. Negative bands are below today's price (longs), positive bands are above it (shorts)." pad>
                <Chart key={'liq' + current.symbol} type="bar" height={220} series={[{ name: 'Liquidated value', color: '#ff7a00', points: current.bands.map((v, i) => ({ t: i, v })) }]} fmtY={(v) => usd(v)} fmtX={(i) => bandLabels[i] ?? ''} />
              </Panel>
            </div>
          ) : null}

          <Panel
            title="Positions closest to liquidation"
            tip="Tracked positions sorted by how far the price can move against them before Phoenix liquidates them."
            right={<Seg label="Side" value={nearSide} onChange={(v) => { setNearSide(v); setNpage(1); }} options={[{ v: 'all', l: 'All' }, { v: 'long', l: 'Longs' }, { v: 'short', l: 'Shorts' }]} />}
          >
            <div className="tbl-wrap">
              <table className="tbl">
                <thead><tr><th>Trader</th><th>Market</th><th>Side</th><th className="r">Value</th><th className="r hide-sm">Leverage</th><th className="r hide-sm">Mark</th><th className="r hide-sm">Liquidation price</th><th className="r">Room left<Tip text="Price move, in %, before Phoenix liquidates this position." /></th></tr></thead>
                <tbody>
                  {np.rows.map((n, i) => (
                    <tr key={n.user + n.symbol + i}>
                      <td><Addr address={n.user} /></td>
                      <td className="sym"><Link href={`/markets/${n.symbol}`}>{n.symbol}</Link></td>
                      <td><span className={`tag ${n.side === 'long' ? 'up' : 'down'}`}>{n.side === 'long' ? 'Long' : 'Short'}</span></td>
                      <td className="r num">{usd(n.value)}</td>
                      <td className="r num hide-sm">{Number.isFinite(n.leverage) ? `${n.leverage.toFixed(1)}×` : '—'}</td>
                      <td className="r num hide-sm">{price(n.mark)}</td>
                      <td className="r num hide-sm">{price(n.liq)}</td>
                      <td className={`r num ${n.distance < 5 ? 'down' : n.distance < 10 ? '' : 'muted'}`} style={n.distance < 10 && n.distance >= 5 ? { color: '#f59e0b' } : undefined}>{pct(n.distance, 2, false)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {!np.total ? <Empty>No tracked positions have a liquidation price.</Empty> : null}
            </div>
            <Pager page={np.page} pages={np.pages} total={np.total} onPage={setNpage} unit="positions" />
          </Panel>
        </>
      ) : null}

      <div className="grid g-3">
        <Panel title="Liquidations" note={liq.ready ? 'last 24 hours' : 'loading 24h history; new ones appear live'} tip="Liquidation trades from Phoenix's public trade feed (fills marked as liquidations), backfilled for 24 hours and then streamed live.">
          <div className="tbl-wrap">
            <table className="tbl">
              <thead><tr><th>Market</th><th>Closed</th><th className="r">Price</th><th className="r hide-sm">Size</th><th className="r">Value</th><th className="r">When</th></tr></thead>
              <tbody>
                {lp.rows.map((f, i) => (
                  <tr key={f.sig + i}>
                    <td className="sym"><Link href={`/markets/${f.symbol}`}>{f.symbol}</Link></td>
                    <td><span className={`tag ${f.side === 'sell' ? 'up' : 'down'}`}>{f.side === 'sell' ? 'Long' : 'Short'}</span></td>
                    <td className="r num">{price(f.price)}</td>
                    <td className="r num hide-sm">{num(f.size, 4)}</td>
                    <td className="r num">{usd(f.notional)}</td>
                    <td className="r num muted"><a href={explorerTx(f.sig)} target="_blank" rel="noreferrer" title={dateTime(f.time)}>{ago(f.time)}</a></td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!lp.total ? <Empty>No liquidations in the last 24 hours{liq.ready ? '' : ' so far'}.</Empty> : null}
          </div>
          <Pager page={lp.page} pages={lp.pages} total={lp.total} onPage={setLpage} unit="liquidations" />
        </Panel>
        <Panel title="Liquidated by market · 24h" tip="Value of liquidation trades per market over the last 24 hours.">
          {liq.byMarket.length ? (
            <div className="bars">
              {liq.byMarket.slice(0, 8).map((m) => (
                <Link key={m.symbol} href={`/markets/${m.symbol}`} className="bar-row">
                  <span className="sym">{m.symbol}</span>
                  <div className="bar-track"><div className="bar-fill" style={{ width: `${(m.value / liq.byMarket[0].value) * 100}%` }} /></div>
                  <span className="num" style={{ textAlign: 'right' }}>{usd(m.value)}</span>
                </Link>
              ))}
            </div>
          ) : <Empty>Nothing liquidated yet.</Empty>}
        </Panel>
      </div>

      <Panel title="Price feed health" note="mark price vs oracle price, per market" tip="Phoenix values positions at its mark price. A large gap from the oracle price can mean thin trading or a fast market.">
        <div className="tbl-wrap">
          <table className="tbl">
            <thead><tr><th>Market</th><th className="r">Mark</th><th className="r">Oracle</th><th className="r">Gap<Tip text="(mark − oracle) ÷ oracle, in basis points. 100 bps = 1%." /></th><th className="r hide-sm">24h volume</th></tr></thead>
            <tbody>
              {fp.rows.map((f) => (
                <tr key={f.symbol}>
                  <td><Sym symbol={f.symbol} logo={f.logo} href={`/markets/${f.symbol}`} /></td>
                  <td className="r num">{price(f.mark)}</td>
                  <td className="r num">{price(f.oracle)}</td>
                  <td className={`r num ${Math.abs(f.gapBps) >= 50 ? 'down' : Math.abs(f.gapBps) >= 15 ? '' : 'muted'}`}>{f.gapBps > 0 ? '+' : ''}{f.gapBps.toFixed(1)} bps</td>
                  <td className="r num hide-sm">{usd(f.volume24h)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <Pager page={fp.page} pages={fp.pages} total={fp.total} onPage={setFpage} unit="markets" />
      </Panel>
    </>
  );
}
