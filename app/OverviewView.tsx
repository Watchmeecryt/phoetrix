'use client';
import { Loader } from '@/components/Brand';
import Link from 'next/link';
import { useMemo, useState } from 'react';
import { Donut, PALETTE, Spark, TSChart, UP, DOWN } from '@/components/Chart';
import { CountUp } from '@/components/CountUp';
import { Kpi, Panel, RANGES, Seg, Skeleton, Switch, Sym, clampRange, historyStartOf, inRange, type Range } from '@/components/ui';
import { useApi } from '@/components/useApi';
import { VolumeExplorer } from '@/components/VolumeExplorer';
import { day, heatColor, num, pct, price, usd } from '@/lib/fmt';
import type { MarketRow } from '@/lib/types';

type Pt = { t: number; v: number };
type Top = { user: string; value: number; equity: number };
export type Overview = {
  kpis: { volume24h: number; oiUsd: number; cumulativeVolume: number; cumulativeReady: boolean; marketCount: number; activeCount: number; status: string; longsPay: number; shortsPay: number };
  volume: { daily: Pt[]; hourly: Pt[] };
  oiLeaders: MarketRow[]; gainers: MarketRow[]; losers: MarketRow[]; heat: MarketRow[]; funding: MarketRow[];
  stats: { t: number; volume: number; oi: number }[];
  llama: { tvl: Pt[]; fees: Pt[]; tvlNow: number | null; feesAll: number; fees1d: number | null; fees7d: number; fees30d: number };
  traders: null | { accounts: number; equity: number; active1d: number; active7d: number; active30d: number; inProfit7d: number; inLoss7d: number; inProfitAll: number; inLossAll: number; volume7d: Top[]; pnl7d: Top[] };
  analytics: null | { vol: { symbol: string; logo: string | null; rv: number; rvChange: number | null; change24h: number; volume24h: number }[]; corr: { symbols: string[]; matrix: number[][] } };
  scan: { ready: boolean; longOi?: number; shortOi?: number; longPositions?: number; shortPositions?: number; openAccounts?: number; scanned?: number; inProfit?: number; inLoss?: number; equity?: number };
  liq: { ready: boolean; total: number; count: number; longs: number; shorts: number };
  flows: { ready: boolean; buy: number; sell: number; trades: number; hourly: { t: number; buy: number; sell: number; trades: number }[] };
};
const hour = (t: number) => new Date(t).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'UTC' });

export function OverviewView() {
  const { data, error } = useApi<Overview>('/api/overview', { every: 30000 });
  const { data: dep } = useApi<{ indexed: number; total: number; daily: { net: number }[]; last30: { net: number; deposits: number; withdrawals: number } }>('/api/deposits', { every: 300000 });
  const [oiRange, setOiRange] = useState<Range>('ALL');
  const [tvlRange, setTvlRange] = useState<Range>('ALL');
  const [feeCum, setFeeCum] = useState(false);
  const [feeRange, setFeeRange] = useState<Range>('90D');
  const oiStart = historyStartOf(data?.stats);
  const tvlStart = historyStartOf(data?.llama.tvl);
  const feeStart = historyStartOf(data?.llama.fees);
  const oiR = clampRange(oiRange, oiStart);
  const tvlR = clampRange(tvlRange, tvlStart);
  const feeR = clampRange(feeRange, feeStart);
  const oiRows = useMemo(() => inRange((data?.stats ?? []).map((s) => ({ t: s.t, oi: s.oi, volume: s.volume })), oiR), [data?.stats, oiR]);
  const tvlRows = useMemo(() => {
    const vol = new Map((data?.stats ?? []).map((s) => [Math.floor(s.t / 864e5), s.volume]));
    return inRange((data?.llama.tvl ?? []).map((p) => ({ t: p.t, tvl: p.v, turnover: p.v ? (vol.get(Math.floor(p.t / 864e5)) ?? 0) / p.v : 0 })), tvlR);
  }, [data?.llama.tvl, data?.stats, tvlR]);
  const feeRows = useMemo(() => {
    let run = 0;
    return inRange(data?.llama.fees ?? [], feeR).map((p) => ({ t: p.t, fees: p.v, cum: (run += p.v) }));
  }, [data?.llama.fees, feeR]);

  if (!data) return error ? <Panel title="Overview"><div className="empty">{error}</div></Panel> : <Panel title="Overview"><Skeleton rows={10} /></Panel>;
  const k = data.kpis;
  const cumVol = data.stats.reduce((s, x) => s + x.volume, 0);
  const t = data.traders;
  const longOi = data.scan.longOi ?? 0, shortOi = data.scan.shortOi ?? 0;
  const top = [...data.heat].sort((a, b) => b.volume24h - a.volume24h)[0];
  const best = data.gainers[0];
  const heatMax = Math.max(...data.heat.map((r) => Math.abs(r.change24h)), 1);
  const fundMax = Math.max(...data.funding.map((r) => Math.abs(r.fundingApr)), 1);
  const volTop = Math.max(...data.heat.map((r) => r.volume24h), 1);
  const flow = data.flows.hourly.map((h) => ({ t: h.t, buy: h.buy, sell: -h.sell, net: h.buy - h.sell, trades: h.trades }));
  const corr = data.analytics?.corr;

  return (
    <>
      <div className="hero">
        <div>
          <h2>Phoenix perps overview</h2>
          <p>Volume, open interest, fees, traders, flows and risk across every Phoenix perp market on Solana, live.</p>
        </div>
      </div>

      <div className="grid g-kpi">
        <Kpi label="TVL" tip="Value locked in Phoenix Perps as tracked by DefiLlama." value={<CountUp value={data.llama.tvlNow ?? 0} format={(v) => usd(v)} />} sub={<Spark values={data.llama.tvl.slice(-30).map((p) => p.v)} w={120} h={22} />} />
        <Kpi label="Open interest" tip="Value of all open positions now: open contracts times mark price." value={<CountUp value={k.oiUsd} format={(v) => usd(v)} />} sub={<Spark values={data.stats.slice(-30).map((s) => s.oi)} w={120} h={22} />} />
        <Kpi label="24h volume" tip="Value of all Phoenix trades in the last 24 hours." value={<CountUp value={k.volume24h} format={(v) => usd(v)} />} sub={`${k.activeCount} live markets`} />
        <Kpi label="Volume since launch" tip="Sum of Phoenix's daily exchange volume since 18 Nov 2025." value={<CountUp value={cumVol} format={(v) => usd(v)} />} sub={`${data.stats.length} days of trading`} />
        <Kpi label="Fees all-time" tip="Trading fees Phoenix Perps has collected, from DefiLlama's daily fee data." value={<CountUp value={data.llama.feesAll} format={(v) => usd(v)} />} sub={`${usd(data.llama.fees7d)} in the last 7 days`} />
        {dep && dep.indexed > 0 ? <Link href="/accounts" className="kpi-link"><Kpi label="Net deposits · 30d" tip={`Deposits minus withdrawals over the last 30 days${dep.indexed < dep.total ? `, across ${dep.indexed.toLocaleString()} of ${dep.total.toLocaleString()} accounts indexed so far` : ''}. Opens the deposits page.`} value={<span className={dep.last30.net >= 0 ? 'up' : 'down'}>{usd(dep.last30.net)}</span>} sub={<Spark values={dep.daily.slice(-30).map((d) => d.net)} w={120} h={22} />} /></Link> : null}
        <Kpi label="Accounts" tip="Phoenix trader accounts on the public leaderboard; active means traded in the last 7 days." value={t ? <CountUp value={t.accounts} format={(v) => num(Math.round(v), 0)} /> : '…'} sub={t ? `${num(t.active7d, 0)} active this week` : 'loading'} />
        <Kpi className="stack-oi" label="Long / short OI" tip="Open position value held long versus short, from a scan of the largest Phoenix accounts." value={data.scan.ready ? <><span className="up">{usd(longOi)}</span><span className="down">{usd(shortOi)}</span></> : 'scanning…'} sub={data.scan.ready ? `${num(data.scan.openAccounts ?? 0, 0)} accounts with positions` : ' '} />
        <Kpi label="24h liquidations" tip="Value of positions closed by Phoenix's liquidation instruction in the last 24 hours." value={<CountUp value={data.liq.total} format={(v) => usd(v)} />} sub={`${data.liq.count} liquidation fills`} />
        <Kpi label="Top pair" tip="The market with the most volume in the last 24 hours." value={top ? top.symbol : '—'} sub={top ? `${usd(top.volume24h)} traded` : ''} />
        <Kpi label="Best 24h" tip="The market whose price rose the most over 24 hours." value={best ? best.symbol : '—'} sub={best ? <><span className="up">{pct(best.change24h, 1)}</span> · {price(best.mark)}</> : ''} />
      </div>

      <VolumeExplorer total={data.stats.map((s) => ({ t: s.t, v: s.volume }))} />

      <div className="grid g-2 wide-3">
        <Panel title="Open interest history" tip="Phoenix's total open interest at the end of each day, with daily volume on the right axis." expandable pad right={<Seg label="Range" value={oiR} onChange={setOiRange} options={RANGES} start={oiStart} />}>
          <TSChart data={oiRows} height={280} fmtX={day} fmtY={(v) => usd(v)} fmtY2={(v) => usd(v)} brush
            series={[{ key: 'volume', name: 'Daily volume', kind: 'bar', axis: 'right', color: PALETTE[8] }, { key: 'oi', name: 'Open interest', kind: 'area', color: PALETTE[0] }]} />
        </Panel>
        <Panel title="TVL" tip="DefiLlama TVL from 7 Oct 2026 (Ember USDC vault plus SOL on trader accounts, rent excluded). Earlier points are the on-chain USDC vault only. Turnover is daily volume ÷ TVL." expandable pad right={<Seg label="Range" value={tvlR} onChange={setTvlRange} options={RANGES} start={tvlStart} />}>
          <TSChart data={tvlRows} height={280} fmtX={day} fmtY={(v) => usd(v)} fmtY2={(v) => `${v.toFixed(1)}×`} brush
            series={[{ key: 'tvl', name: 'TVL', kind: 'area', color: PALETTE[6] }, { key: 'turnover', name: 'Turnover', kind: 'line', axis: 'right', color: PALETTE[4], dashed: true }]} />
        </Panel>
        <Panel title="Fees" tip="Phoenix Perps daily fees from DefiLlama. Cumulative adds each day to the total." expandable pad
          right={<><Seg label="Range" value={feeR} onChange={setFeeRange} options={RANGES} start={feeStart} /><Switch on={feeCum} onChange={setFeeCum} label="Cumulative" /></>}>
          <TSChart key={String(feeCum)} data={feeRows} height={280} fmtX={day} fmtY={(v) => usd(v)} fmtY2={(v) => usd(v)} brush
            series={feeCum ? [{ key: 'cum', name: 'Cumulative fees', kind: 'area', color: PALETTE[0] }] : [{ key: 'fees', name: 'Daily fees', kind: 'bar', color: PALETTE[0] }, { key: 'cum', name: 'Cumulative', kind: 'line', axis: 'right', color: PALETTE[1] }]} />
        </Panel>
      </div>

      <div className="grid g-2">
        <Panel title="Taker flow · 24h" note={data.flows.ready ? `${num(data.flows.trades, 0)} trades` : 'loading the last 24h of fills…'}
          tip="Buy versus sell notional from the recent Phoenix fills feed: the taker side of each trade in the last 24 hours." expandable pad
          right={<Link href="/liquidations" className="btn">Liquidations</Link>}>
          {data.flows.ready ? (
            <>
              <div className="split-bar" aria-hidden>
                <div className="buy" style={{ width: `${(data.flows.buy / Math.max(1, data.flows.buy + data.flows.sell)) * 100}%` }} />
                <div className="sell" style={{ width: `${(data.flows.sell / Math.max(1, data.flows.buy + data.flows.sell)) * 100}%` }} />
              </div>
              <div className="stat-pair" style={{ marginTop: 12 }}>
                <div><div className="l">Buy notional</div><div className="v up">{usd(data.flows.buy)}</div></div>
                <div><div className="l">Sell notional</div><div className="v down">{usd(data.flows.sell)}</div></div>
              </div>
              <TSChart data={flow} height={200} fmtX={hour} fmtY={(v) => usd(Math.abs(v))} fmtY2={(v) => num(v, 0)} zero
                series={[{ key: 'buy', name: 'Taker buys', kind: 'bar', color: UP, stack: 'f' }, { key: 'sell', name: 'Taker sells', kind: 'bar', color: DOWN, stack: 'f' }]} />
            </>
          ) : <Loader label="Loading the last 24h of fills…" height={260} />}
        </Panel>
        <Panel title="Trader profitability" tip="Share of scanned Phoenix accounts currently in profit versus at a loss, from their open unrealised PnL, plus how open interest splits by side." pad expandable>
          {data.scan.ready ? (
            <>
              <div className="split-bar" aria-hidden>
                <div className="buy" style={{ width: `${((data.scan.inProfit ?? 0) / Math.max(1, (data.scan.inProfit ?? 0) + (data.scan.inLoss ?? 0))) * 100}%` }} />
                <div className="sell" style={{ width: `${((data.scan.inLoss ?? 0) / Math.max(1, (data.scan.inProfit ?? 0) + (data.scan.inLoss ?? 0))) * 100}%` }} />
              </div>
              <p className="panel-caption">{num(data.scan.inProfit ?? 0, 0)} of {num(data.scan.scanned ?? 0, 0)} accounts in profit, total equity {usd(data.scan.equity ?? 0)}</p>
              <div className="stat-pair" style={{ marginTop: 12 }}>
                <div><div className="l">Long OI</div><div className="v up">{usd(longOi)}</div></div>
                <div><div className="l">Short OI</div><div className="v down">{usd(shortOi)}</div></div>
                <div><div className="l">Open longs</div><div className="v up">{num(data.scan.longPositions ?? 0, 0)}</div></div>
                <div><div className="l">Open shorts</div><div className="v down">{num(data.scan.shortPositions ?? 0, 0)}</div></div>
              </div>
            </>
          ) : <Loader label="Scanning accounts…" height={260} />}
        </Panel>
      </div>

      <div className="grid g-3">
        <Panel title="Market heatmap" note="size = 24h volume · colour = 24h change" tip="Bigger tiles traded more in the last 24 hours. Green rose, red fell." pad expandable>
          <div className="heat">
            {data.heat.map((r) => {
              const share = Math.sqrt(r.volume24h / volTop);
              return (
                <Link key={r.symbol} href={`/markets/${r.symbol}`} style={{ background: heatColor(r.change24h, heatMax), flexGrow: Math.max(1, share * 10), flexBasis: `${Math.max(72, share * 240)}px`, minHeight: Math.max(52, share * 120) }} title={`${r.symbol} · ${usd(r.volume24h)} · ${pct(r.change24h)}`}>
                  <b>{r.symbol}</b><span>{pct(r.change24h)}</span><span>{usd(r.volume24h)}</span>
                </Link>
              );
            })}
          </div>
        </Panel>
        <Panel title="Long vs short positioning" tip="How open positions split between longs and shorts across scanned accounts, by value and by count." pad>
          {data.scan.ready ? (
            <>
              <Donut height={200} fmt={(v) => usd(v)} center={pct((longOi / Math.max(1, longOi + shortOi)) * 100, 0, false)} sub="long"
                data={[{ name: 'Long', value: longOi, color: UP }, { name: 'Short', value: shortOi, color: DOWN }]} />
              <div className="stat-pair" style={{ marginTop: 12 }}>
                <div><div className="l">Long positions</div><div className="v up">{num(data.scan.longPositions ?? 0, 0)}</div></div>
                <div><div className="l">Short positions</div><div className="v down">{num(data.scan.shortPositions ?? 0, 0)}</div></div>
              </div>
            </>
          ) : <Loader label="Mapping liquidation levels…" height={300} />}
        </Panel>
      </div>

      <Panel title="Open interest leaders" note="value of open positions" tip="Markets with the most money in open positions, at the current mark price." expandable>
        <div className="tiles t8">
          {data.oiLeaders.map((r, i) => (
            <Link key={r.symbol} href={`/markets/${r.symbol}`} className="tile">
              <div style={{ display: 'flex', alignItems: 'center' }}><Sym symbol={r.symbol} logo={r.logo} /><span className="rk">#{i + 1}</span></div>
              <div className="v">{usd(r.oiUsd)}</div>
              <Spark values={r.spark} w={140} h={26} color={r.change24h >= 0 ? UP : DOWN} />
              <div className="s"><span className={r.change24h >= 0 ? 'up' : 'down'}>{pct(r.change24h)}</span> · {pct((r.oiUsd / Math.max(1, k.oiUsd)) * 100, 1, false)} of OI</div>
            </Link>
          ))}
        </div>
      </Panel>

      <div className="grid g-2">
        {[{ title: 'Top gainers · 24h', rows: data.gainers }, { title: 'Top losers · 24h', rows: data.losers }].map((g) => (
          <Panel key={g.title} title={g.title}>
            {g.rows.map((r) => (
              <Link key={r.symbol} href={`/markets/${r.symbol}`} className="list-row">
                <Sym symbol={r.symbol} logo={r.logo} />
                <span className="sp" />
                <Spark values={r.spark} color={r.change24h >= 0 ? UP : DOWN} />
                <span className="num muted" style={{ width: 96, textAlign: 'right' }}>{price(r.mark)}</span>
                <span className={`num ${r.change24h >= 0 ? 'up' : 'down'}`} style={{ width: 70, textAlign: 'right' }}>{pct(r.change24h)}</span>
              </Link>
            ))}
          </Panel>
        ))}
      </div>

      <div className="grid g-2">
        <Panel title="Realised volatility · 24h" note="top 8 by volume · annualised from 5-minute log returns" tip="Annualised 24-hour realised volatility from 5-minute log returns for the eight busiest markets. The change column is this 24 hours versus the 24 hours before that." pad expandable>
          {data.analytics?.vol.length ? (
            <div className="rv-list">
              <div className="rv-row head"><span /><span>Market</span><span>Vol</span><span className="r">Ann.</span><span className="r">24h</span></div>
              {data.analytics.vol.slice(0, 8).map((v) => {
                const max = data.analytics!.vol[0]?.rv || 1;
                return (
                  <Link key={v.symbol} href={`/markets/${v.symbol}`} className="rv-row">
                    <Sym symbol={v.symbol} logo={v.logo} iconOnly />
                    <span className="rv-name">{v.symbol}</span>
                    <span className="rv-track" aria-hidden><span className="rv-bar" style={{ width: `${(v.rv / max) * 100}%` }} /></span>
                    <span className="r mono">{v.rv.toFixed(1)}%</span>
                    <span className={`r mono ${v.rvChange == null ? 'muted' : v.rvChange >= 0 ? 'up' : 'down'}`}>{v.rvChange == null ? '—' : `${v.rvChange >= 0 ? '+' : ''}${v.rvChange.toFixed(1)}`}</span>
                  </Link>
                );
              })}
            </div>
          ) : <Loader label="Loading 5-minute closes…" height={300} />}
        </Panel>
        <Panel title="Return correlation · 24h" note="8 markets · crypto and stocks" tip="How closely two markets move together. 1 = move together, 0 = unrelated, -1 = opposite." pad expandable>
          {corr?.symbols.length ? (
            <div className="tbl-wrap">
              <div className="matrix" style={{ gridTemplateColumns: `64px repeat(${corr.symbols.length}, minmax(36px, 1fr))`, minWidth: 420 }}>
                <div />
                {corr.symbols.map((s) => <div key={s} className="h">{s}</div>)}
                {corr.symbols.map((a, i) => [
                  <div key={a} className="h" style={{ justifyContent: 'flex-start' }}>{a}</div>,
                  ...corr.matrix[i].map((v, j) => (
                    <div key={a + j} style={{ background: heatColor(v, 1), color: '#fff' }} title={`${a} / ${corr.symbols[j]}: ${v.toFixed(2)}. How closely two markets move together. 1 = move together, 0 = unrelated, -1 = opposite.`}>{v.toFixed(2)}</div>
                  )),
                ])}
              </div>
            </div>
          ) : <Loader label="Loading 5-minute closes…" height={300} />}
        </Panel>
      </div>

      <Panel title="Funding heatmap" note="yearly rate · green = longs pay · red = shorts pay" tip="Current funding rate as a yearly figure for the markets with the strongest rates." right={<Link href="/funding" className="btn">All funding</Link>} pad>
        <div className="fheat">
          {data.funding.map((r) => (
            <Link key={r.symbol} href={`/markets/${r.symbol}`} style={{ background: heatColor(r.fundingApr, fundMax) }} title={`${r.symbol} · ${pct(r.fundingApr)} a year`}>
              <b>{r.symbol}</b><span>{pct(r.fundingApr, 1)}</span>
            </Link>
          ))}
        </div>
      </Panel>
    </>
  );
}
