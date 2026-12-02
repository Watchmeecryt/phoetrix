'use client';
import { useMemo, useState } from 'react';
import { Donut, PALETTE, Spark, TSChart } from '@/components/Chart';
import { CountUp } from '@/components/CountUp';
import { Kpi, Panel, RANGES, Seg, Skeleton, Switch, Sym, clampRange, historyStartOf, inRange, type Range } from '@/components/ui';
import { useApi } from '@/components/useApi';
import { VolumeExplorer } from '@/components/VolumeExplorer';
import { day, pct, usd } from '@/lib/fmt';

type Pt = { t: number; v: number };
type X = { stats: { t: number; volume: number; oi: number }[]; llama: { tvl: Pt[]; fees: Pt[]; tvlNow: number | null; feesAll: number; fees1d: number | null; fees7d: number; fees30d: number } };
type Vols = { totals: { symbol: string; logo: string | null; sector: string; total: number; rate: number }[]; series: Record<string, [number, number][]> };

export function FeesView() {
  const { data: x } = useApi<X>('/api/exchange', { every: 120000 });
  const { data: v } = useApi<Vols>('/api/volumes', { every: 120000 });
  const [range, setRange] = useState<Range>('90D');
  const [cum, setCum] = useState(false);
  const [yRange, setYRange] = useState<Range>('ALL');
  const [period, setPeriod] = useState<'day' | 'week' | 'month'>('day');
  const [tvlRange, setTvlRange] = useState<Range>('ALL');

  const fees = x?.llama.fees ?? [];
  const daily = useMemo(() => {
    const vol = new Map((x?.stats ?? []).map((s) => [Math.floor(s.t / 864e5), s.volume]));
    const tvl = new Map((x?.llama.tvl ?? []).map((p) => [Math.floor(p.t / 864e5), p.v]));
    return fees.map((f) => {
      const d = Math.floor(f.t / 864e5);
      const vv = vol.get(d) ?? 0, tv = tvl.get(d) ?? 0;
      return { t: f.t, fees: f.v, volume: vv, bps: vv ? (f.v / vv) * 1e4 : 0, apr: tv ? ((f.v * 365) / tv) * 100 : 0 };
    });
  }, [fees, x]);
  const feeStart = historyStartOf(fees);
  const yieldStart = historyStartOf(daily.filter((d) => d.apr > 0 && d.volume > 0));
  const tvlStart = historyStartOf(x?.llama.tvl);
  const rangeC = clampRange(range, feeStart);
  const yRangeC = clampRange(yRange, yieldStart);
  const tvlR = clampRange(tvlRange, tvlStart);
  const tvlRows = useMemo(() => {
    const vol = new Map((x?.stats ?? []).map((s) => [Math.floor(s.t / 864e5), s.volume]));
    return inRange((x?.llama.tvl ?? []).map((p) => ({ t: p.t, tvl: p.v, turnover: p.v ? (vol.get(Math.floor(p.t / 864e5)) ?? 0) / p.v : 0 })), tvlR);
  }, [x, tvlR]);
  const bucketed = useMemo(() => {
    const r = inRange(daily, rangeC);
    const key = (t: number) => { const d = new Date(t); if (period === 'day') return t; if (period === 'month') return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1); const w = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()) - ((d.getUTCDay() + 6) % 7) * 864e5; return w; };
    const m = new Map<number, { t: number; fees: number; volume: number }>();
    for (const p of r) { const k = key(p.t); const o = m.get(k) ?? { t: k, fees: 0, volume: 0 }; o.fees += p.fees; o.volume += p.volume; m.set(k, o); }
    let run = 0;
    return [...m.values()].sort((a, b) => a.t - b.t).map((o) => ({ ...o, cum: (run += o.fees), bps: o.volume ? (o.fees / o.volume) * 1e4 : 0 }));
  }, [daily, rangeC, period]);
  const yieldRows = useMemo(() => inRange(daily.filter((d) => d.apr > 0 && d.volume > 0), yRangeC).map((d, i, arr) => ({ ...d, apr7: arr.slice(Math.max(0, i - 6), i + 1).reduce((s, z) => s + z.apr, 0) / Math.min(7, i + 1) })), [daily, yRangeC]);
  const monthly = useMemo(() => {
    if (!v) return { months: [] as string[], rows: [] as { symbol: string; logo: string | null; cells: number[]; total: number }[] };
    const months = new Set<string>();
    const rows = v.totals.slice(0, 15).map((t) => {
      const cells = new Map<string, number>();
      for (const [ts, vol] of v.series[t.symbol] ?? []) { const k = new Date(ts).toISOString().slice(0, 7); months.add(k); cells.set(k, (cells.get(k) ?? 0) + vol * t.rate); }
      return { symbol: t.symbol, logo: t.logo, cellsMap: cells, total: t.total * t.rate };
    });
    const ms = [...months].sort().slice(-6);
    return { months: ms, rows: rows.map((r) => ({ symbol: r.symbol, logo: r.logo, cells: ms.map((m) => r.cellsMap.get(m) ?? 0), total: r.total })) };
  }, [v]);

  if (!x) return <Panel title="Fees"><Skeleton rows={8} /></Panel>;
  const l = x.llama;
  const allVol = x.stats.reduce((s, z) => s + z.volume, 0);
  const take = allVol ? (l.feesAll / allVol) * 1e4 : 0;
  const prev7 = fees.slice(-14, -7).reduce((s, f) => s + f.v, 0);
  const estShare = (v?.totals ?? []).slice(0, 8).map((t) => ({ name: t.symbol, value: t.total * t.rate }));
  const estOther = (v?.totals ?? []).slice(8).reduce((s, t) => s + t.total * t.rate, 0);
  return (
    <>
      <div className="hero"><div><h2>Fees and TVL</h2><p>What Phoenix Perps earns from trading. Daily totals come from DefiLlama; the per-market split is estimated from each market&apos;s volume and listed fee rate, and is labelled as an estimate.</p></div></div>
      <div className="grid g-kpi">
        <Kpi label="Fees all-time" tip="Sum of DefiLlama's daily fees for Phoenix Perps." value={<CountUp value={l.feesAll} format={(z) => usd(z)} />} sub={<Spark values={fees.slice(-30).map((f) => f.v)} w={120} h={22} />} />
        <Kpi label="Fees · 24h" tip="Fees on the latest full day DefiLlama reports." value={usd(l.fees1d)} />
        <Kpi label="Fees · 7d" tip="Fees over the last 7 days, and the change against the 7 days before." value={usd(l.fees7d)} sub={prev7 ? <span className={l.fees7d >= prev7 ? 'up' : 'down'}>{pct(((l.fees7d - prev7) / prev7) * 100, 1)} vs prior week</span> : ''} />
        <Kpi label="Fees · 30d" tip="Fees over the last 30 days, and the yearly pace they imply." value={usd(l.fees30d)} sub={`${usd(l.fees30d * 12.17)} a year at this pace`} />
        <Kpi label="Take rate" tip="All-time fees divided by all-time volume, in basis points." value={`${take.toFixed(2)} bps`} sub="fees ÷ volume" />
        <Kpi label="TVL" tip="Value locked in Phoenix Perps: DefiLlama from 7 Oct 2026, and the on-chain USDC vault on earlier days." value={usd(l.tvlNow)} sub={<Spark values={l.tvl.slice(-30).map((p) => p.v)} w={120} h={22} />} />
        <Kpi label="Fee yield on TVL" tip="Last 30 days of fees, annualised, divided by current TVL." value={l.tvlNow ? pct(((l.fees30d * 12.17) / l.tvlNow) * 100, 1, false) : '—'} sub="annualised" />
      </div>
      <Panel title="Fees collected" expandable pad tip="DefiLlama's fees for Phoenix Perps per day, week or month (bars), with the running total (line). Hover for the fee per $10k traded."
        toolbar={<><Seg label="Bucket" value={period} onChange={setPeriod} options={[{ v: 'day', l: 'Daily' }, { v: 'week', l: 'Weekly' }, { v: 'month', l: 'Monthly' }]} /><Seg label="Range" value={rangeC} onChange={setRange} options={RANGES} start={feeStart} /><Switch on={cum} onChange={setCum} label="Cumulative only" /></>}>
        <TSChart key={period + range + cum} data={bucketed} height={340} fmtX={day} fmtY={(z) => usd(z)} fmtY2={(z) => usd(z)} brush
          series={cum ? [{ key: 'cum', name: 'Cumulative fees', kind: 'area', color: PALETTE[0] }] : [{ key: 'fees', name: 'Fees', kind: 'bar', color: PALETTE[0] }, { key: 'cum', name: 'Cumulative', kind: 'line', axis: 'right', color: PALETTE[1] }]} />
      </Panel>
      <Panel title="TVL" expandable pad tip="DefiLlama TVL from 7 Oct 2026 (Ember USDC vault plus SOL on trader accounts, rent excluded). Earlier points are the on-chain USDC vault only. Turnover is daily volume ÷ TVL."
        right={<Seg label="Range" value={tvlR} onChange={setTvlRange} options={RANGES} start={tvlStart} />}>
        <TSChart data={tvlRows} height={300} fmtX={day} fmtY={(z) => usd(z)} fmtY2={(z) => `${z.toFixed(1)}×`} brush
          series={[{ key: 'tvl', name: 'TVL', kind: 'area', color: PALETTE[6] }, { key: 'turnover', name: 'Turnover', kind: 'line', axis: 'right', color: PALETTE[4], dashed: true }]} />
      </Panel>
      <div className="grid g-2">
        <Panel title="Volume and fee rate" expandable pad tip="Daily volume (bars) against what Phoenix earned per $10k traded that day (line, basis points)." right={<Seg label="Range" value={yRangeC} onChange={setYRange} options={RANGES} start={yieldStart} />}>
          <TSChart key={yRange} data={yieldRows} height={300} fmtX={day} fmtY={(z) => usd(z)} fmtY2={(z) => `${z.toFixed(2)} bps`} brush
            series={[{ key: 'volume', name: 'Volume', kind: 'bar', color: PALETTE[1] }, { key: 'bps', name: 'Fee rate (bps)', kind: 'line', axis: 'right', color: PALETTE[0] }]} />
        </Panel>
        <Panel title="Fee yield on TVL" expandable pad tip="Each day's fees × 365 ÷ that day's TVL, with a 7-day average. A rough picture of what the locked capital earns from trading fees.">
          <TSChart key={yRange} data={yieldRows} height={300} fmtX={day} fmtY={(z) => `${z.toFixed(1)}%`} brush
            series={[{ key: 'apr', name: 'Daily, annualised', kind: 'bar', color: PALETTE[6] }, { key: 'apr7', name: '7-day average', kind: 'line', color: PALETTE[0] }]} />
        </Panel>
      </div>
      <VolumeExplorer mode="fees" title="Estimated fees by market" total={fees} />
      <div className="grid g-3">
        <Panel title="Estimated monthly fees by market" note="estimate: volume × listed taker + maker rate" tip="Each market's monthly volume multiplied by its listed taker plus maker fee. Real fees depend on who was maker or taker, so treat these as estimates." expandable>
          <div className="tbl-wrap">
            <table className="tbl">
              <thead><tr><th>Market</th>{monthly.months.map((m) => <th key={m} className="r">{new Date(m + '-01T00:00:00Z').toLocaleDateString('en-GB', { month: 'short', year: '2-digit', timeZone: 'UTC' })}</th>)}<th className="r">All-time</th></tr></thead>
              <tbody>
                {monthly.rows.map((r) => {
                  const mx = Math.max(...r.cells, 1);
                  return (
                    <tr key={r.symbol}>
                      <td><Sym symbol={r.symbol} logo={r.logo} href={`/markets/${r.symbol}`} /></td>
                      {r.cells.map((c, i) => <td key={i} className="r num" style={{ background: `rgba(255,122,0,${(c / mx) * 0.28})` }}>{c ? usd(c) : '—'}</td>)}
                      <td className="r num"><b>{usd(r.total)}</b></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Panel>
        <Panel title="Estimated fee share" note="estimate" tip="Share of estimated all-time fees by market, from volume times listed fee rates." pad>
          <Donut height={260} fmt={(z) => usd(z)} data={[...estShare, { name: 'Other', value: estOther, color: '#64748b' }]} center={usd(estShare.reduce((s, z) => s + z.value, 0) + estOther)} sub="estimated" />
        </Panel>
      </div>
    </>
  );
}
