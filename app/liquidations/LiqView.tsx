'use client';
import { Loader } from '@/components/Brand';
import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { CatBars, Donut, LiqLevels, PALETTE, TSChart, UP, DOWN } from '@/components/Chart';
import { CountUp } from '@/components/CountUp';
import { Addr, Empty, Kpi, Pager, Panel, Seg, Skeleton, Switch, Sym, paginate } from '@/components/ui';
import { useApi } from '@/components/useApi';
import { ago, dateTime, explorerTx, num, pct, price, usd } from '@/lib/fmt';
import type { Fill } from '@/lib/types';

type Liq = { ready: boolean; progress: number; target: number; total: number; count: number; longs: number; shorts: number; byMarket: { symbol: string; value: number; count: number; longs: number; shorts: number }[]; hourly: { t: number; longs: number; shorts: number }[]; recent: Fill[] };
type Near = { user: string; symbol: string; side: 'long' | 'short'; value: number; liq: number | null; mark: number; distance: number; leverage: number };
type Resp = { liq: Liq; scanReady: boolean; scanAt: string | null; near: Near[]; markets: { symbol: string; logo: string | null; tracked: number }[] };
type LiqMap = { ready: boolean; symbol: string; mark: number; rows: { price: number; long: number; short: number }[]; source?: 'positions' | 'fills' | 'none' };
const hour = (t: number) => new Date(t).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'UTC' }) + ' UTC';

export function LiqView() {
  const { data, error } = useApi<Resp>('/api/liquidations', { every: 20000 });
  const [cum, setCum] = useState(false);
  const [sym, setSym] = useState<string | null>(null);
  const [side, setSide] = useState<'all' | 'long' | 'short'>('all');
  const [within, setWithin] = useState<'5' | '10' | '25'>('10');
  const [np, setNp] = useState(1);
  const [tp, setTp] = useState(1);
  useEffect(() => { if (!sym && data?.markets[0]) setSym(data.markets[0].symbol); }, [data, sym]);
  const { data: map } = useApi<LiqMap>(sym ? `/api/liqmap/${sym}` : null, { every: 60000 });
  const hourly = useMemo(() => {
    let a = 0, b = 0;
    return (data?.liq.hourly ?? []).map((h) => (cum ? { t: h.t, longs: (a += h.longs), shorts: (b += h.shorts) } : h));
  }, [data, cum]);
  const near = useMemo(() => (data?.near ?? []).filter((n) => (side === 'all' || n.side === side) && n.distance <= Number(within)), [data, side, within]);
  if (!data) return <Panel title="Liquidations">{error ? <Empty>{error}</Empty> : <Skeleton rows={8} />}</Panel>;
  const l = data.liq;
  const largest = l.recent.reduce<Fill | null>((a, f) => (!a || f.notional > a.notional ? f : a), null);
  const atRisk = (data.near ?? []).filter((n) => n.distance <= 10).reduce((s, n) => s + n.value, 0);
  const npg = paginate(near, np, 10);
  const tpg = paginate(l.recent, tp, 10);
  return (
    <>
      <div className="hero"><div><h2>Liquidations</h2><p>Every Phoenix liquidation in the last 24 hours from the public fill feed (instruction LiquidateViaMarketOrder), plus where open positions would be liquidated next.</p></div></div>
      {!l.ready ? <div className="badge warn" style={{ alignSelf: 'flex-start' }}>Backfilling 24h of fills: {l.progress}/{l.target} pages. New liquidations stream in live.</div> : null}
      <div className="grid g-kpi">
        <Kpi label="Liquidated · 24h" tip="Value of positions closed by Phoenix's liquidation instruction in the last 24 hours." value={<CountUp value={l.total} format={(v) => usd(v)} />} sub={`${l.count} fills`} />
        <Kpi label="Longs liquidated" tip="Liquidation sells, which close long positions." value={<span className="up">{usd(l.longs)}</span>} sub={l.total ? pct((l.longs / l.total) * 100, 0, false) + ' of total' : ''} />
        <Kpi label="Shorts liquidated" tip="Liquidation buys, which close short positions." value={<span className="down">{usd(l.shorts)}</span>} sub={l.total ? pct((l.shorts / l.total) * 100, 0, false) + ' of total' : ''} />
        <Kpi label="Largest" tip="The single biggest liquidation fill in the window." value={largest ? usd(largest.notional) : '—'} sub={largest ? `${largest.symbol} · ${ago(largest.time)}` : ''} />
        <Kpi label="Most hit market" tip="Market with the most liquidated value in 24 hours." value={l.byMarket[0]?.symbol ?? '—'} sub={l.byMarket[0] ? usd(l.byMarket[0].value) : ''} />
        <Kpi label="At risk within 10%" tip="Value of tracked positions whose liquidation price is within a 10% price move." value={data.scanReady ? usd(atRisk) : 'scanning…'} sub={data.scanAt ? `accounts read ${ago(data.scanAt)}` : ''} />
      </div>
      <div className="grid g-3">
        <Panel title="Liquidations by hour" expandable pad tip="Liquidated value per hour over the last 24 hours, longs (green) stacked on shorts (red)." right={<Switch on={cum} onChange={setCum} label="Cumulative" />}>
          <TSChart key={String(cum)} data={hourly} height={320} fmtX={hour} fmtY={(v) => usd(v)}
            series={[{ key: 'longs', name: 'Longs liquidated', kind: cum ? 'area' : 'bar', color: UP, stack: 'l' }, { key: 'shorts', name: 'Shorts liquidated', kind: cum ? 'area' : 'bar', color: DOWN, stack: 'l' }]} />
        </Panel>
        <Panel title="By market · 24h" tip="Share of liquidated value by market." pad>
          {l.byMarket.length ? <Donut height={240} fmt={(v) => usd(v)} center={usd(l.total)} sub="liquidated" data={l.byMarket.slice(0, 8).map((m) => ({ name: m.symbol, value: m.value }))} /> : <Empty>No liquidations in the window.</Empty>}
        </Panel>
      </div>
      <div className="grid g-3">
        <Panel title={`Liquidation map${sym ? ` · ${sym}` : ''}`} expandable pad
          tip="These levels are estimates, not a forecast: for each tracked open position we take Phoenix's liquidation price when it looks usable, otherwise entry × (1 −/+ 1/leverage + maintenance). Longs sit below the mark (green), shorts above (red). Only scanned accounts are included, so a quiet market may have no bars."
          toolbar={<div className="chips">{data.markets.map((m) => <button key={m.symbol} type="button" className={m.symbol === sym ? 'on' : ''} onClick={() => setSym(m.symbol)}>{m.logo ? <img src={m.logo} alt="" /> : null}{m.symbol}</button>)}</div>}>
          {map?.ready && map.rows.some((r) => r.long || r.short) ? <LiqLevels rows={map.rows} mark={map.mark} height={460} fmt={(v) => usd(v)} fmtPrice={price} /> : (data.scanReady && map?.ready ? <Empty>No estimated liquidation levels for this market: none of the scanned accounts have an open position here, and there were no recent liquidations to plot.</Empty> : <Loader label="Mapping liquidation levels…" height={460} />)}
        </Panel>
        <Panel title="Longs vs shorts by market" tip="Liquidated value per market, split into longs and shorts." pad expandable>
          {l.byMarket.length ? <CatBars horizontal height={460} fmt={(v) => usd(v)} data={l.byMarket.slice(0, 15).map((m) => ({ name: m.symbol, longs: m.longs, shorts: m.shorts }))} series={[{ key: 'longs', name: 'Longs', color: UP, stack: 's' }, { key: 'shorts', name: 'Shorts', color: DOWN, stack: 's' }]} /> : <Empty>No liquidations in the window.</Empty>}
        </Panel>
      </div>
      <div className="grid g-2">
        <Panel title="Positions at risk" note={`${near.length} positions`} tip="Tracked positions closest to their Phoenix liquidation price." expandable
          toolbar={<><Seg label="Side" value={side} onChange={(v) => { setSide(v); setNp(1); }} options={[{ v: 'all', l: 'All' }, { v: 'long', l: 'Longs' }, { v: 'short', l: 'Shorts' }]} /><Seg label="Within" value={within} onChange={(v) => { setWithin(v); setNp(1); }} options={[{ v: '5', l: '≤5%' }, { v: '10', l: '≤10%' }, { v: '25', l: '≤25%' }]} /></>}>
          <div className="tbl-wrap">
            <table className="tbl">
              <thead><tr><th>Trader</th><th>Market</th><th>Side</th><th className="r">Value</th><th className="r hide-sm">Liq. price</th><th className="r">Room</th><th className="r hide-sm">Lev</th></tr></thead>
              <tbody>
                {npg.rows.map((n, i) => (
                  <tr key={n.user + n.symbol + i}>
                    <td><Addr address={n.user} /></td>
                    <td className="sym"><Link href={`/markets/${n.symbol}`}>{n.symbol}</Link></td>
                    <td><span className={`tag ${n.side === 'long' ? 'up' : 'down'}`}>{n.side}</span></td>
                    <td className="r num">{usd(n.value)}</td>
                    <td className="r num hide-sm">{price(n.liq)}</td>
                    <td className={`r num ${n.distance < 5 ? 'down' : ''}`}>{pct(n.distance, 1, false)}</td>
                    <td className="r num hide-sm">{num(n.leverage, 1)}×</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!npg.total ? <Empty>No tracked positions this close to liquidation.</Empty> : null}
          </div>
          <Pager page={npg.page} pages={npg.pages} total={npg.total} onPage={setNp} unit="positions" />
        </Panel>
        <Panel title="Liquidation tape" note="last 24h, newest first" tip="Each liquidation fill. Click the time to open the Solana transaction." expandable>
          <div className="tbl-wrap">
            <table className="tbl">
              <thead><tr><th>Market</th><th>Closed</th><th className="r">Price</th><th className="r">Value</th><th className="r">When</th></tr></thead>
              <tbody>
                {tpg.rows.map((f, i) => (
                  <tr key={f.sig + i}>
                    <td><Sym symbol={f.symbol} href={`/markets/${f.symbol}`} /></td>
                    <td><span className={`tag ${f.side === 'sell' ? 'up' : 'down'}`}>{f.side === 'sell' ? 'Long' : 'Short'}</span></td>
                    <td className="r num">{price(f.price)}</td>
                    <td className="r num">{usd(f.notional)}</td>
                    <td className="r num muted"><a href={explorerTx(f.sig)} target="_blank" rel="noreferrer" title={dateTime(f.time)}>{ago(f.time)}</a></td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!tpg.total ? <Empty>No liquidations yet in the window.</Empty> : null}
          </div>
          <Pager page={tpg.page} pages={tpg.pages} total={tpg.total} onPage={setTp} unit="fills" />
        </Panel>
      </div>
      <p className="muted" style={{ fontSize: 12, margin: 0 }}>Colour key: <span style={{ color: PALETTE[2] }}>green</span> = longs, <span style={{ color: '#ef4444' }}>red</span> = shorts.</p>
    </>
  );
}
