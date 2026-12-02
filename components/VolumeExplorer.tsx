'use client';
import { useEffect, useMemo, useState } from 'react';
import { CatBars, PALETTE, TSChart } from './Chart';
import { Chips, Panel, RANGES, Seg, Switch, inRange, type Range } from './ui';
import { useApi } from './useApi';
import { day, usd } from '@/lib/fmt';

type Vols = { ready: boolean; loaded: number; totals: { symbol: string; logo: string | null; sector: string; total: number; rate: number }[]; symbols: string[]; series: Record<string, [number, number][]> };
type DayRows = { day: number; rows: { symbol: string; logo: string | null; v: number }[] };

/** Daily volume (or estimated fees) by market: ranges, cumulative switch, market chips, stacked view, click a day for its per-market split. */
export function VolumeExplorer({ total, mode = 'volume', title }: { total: { t: number; v: number }[]; mode?: 'volume' | 'fees'; title?: string }) {
  const [range, setRange] = useState<Range>('90D');
  const [cum, setCum] = useState(false);
  const [view, setView] = useState<'total' | 'stack' | 'share'>('stack');
  const [pick, setPick] = useState<'top5' | 'top10' | 'custom'>('top5');
  const [custom, setCustom] = useState<string[]>([]);
  const [dayPick, setDayPick] = useState<number | null>(null);
  const base = useApi<Vols>('/api/volumes', { every: 120000 });
  const lastDay = total.at(-2)?.t ?? total.at(-1)?.t ?? null;
  useEffect(() => { if (dayPick == null && lastDay) setDayPick(lastDay); }, [lastDay, dayPick]);
  const totals = base.data?.totals ?? [];
  const syms = pick === 'top5' ? totals.slice(0, 5).map((t) => t.symbol) : pick === 'top10' ? totals.slice(0, 10).map((t) => t.symbol) : custom;
  const want = syms.join(',');
  const sel = useApi<Vols>(want ? `/api/volumes?symbols=${encodeURIComponent(want)}` : null, { every: 120000 });
  const picked = useApi<DayRows>(dayPick ? `/api/volumes?day=${dayPick}` : null);
  const rate = useMemo(() => new Map(totals.map((t) => [t.symbol, mode === 'fees' ? t.rate : 1])), [totals, mode]);
  const avgRate = useMemo(() => {
    const tv = totals.reduce((s, t) => s + t.total, 0);
    return tv ? totals.reduce((s, t) => s + t.total * t.rate, 0) / tv : 0.0004;
  }, [totals]);
  const k = mode === 'fees' ? avgRate : 1;
  const label = mode === 'fees' ? 'Est. fees' : 'Volume';

  const rows = useMemo(() => {
    const series = sel.data?.series ?? {};
    const map = new Map<number, Record<string, number>>();
    for (const p of total) map.set(p.t, { t: p.t, Total: p.v * k });
    for (const s of syms) for (const [t, v] of series[s] ?? []) {
      const r = map.get(t);
      if (r) r[s] = v * (rate.get(s) ?? 1);
    }
    let out = [...map.values()].sort((a, b) => a.t - b.t);
    out = out.map((r) => ({ ...r, Other: Math.max(0, r.Total - syms.reduce((a, s) => a + (r[s] || 0), 0)) }));
    out = inRange(out as { t: number }[] as Record<string, number>[] & { t: number }[], range) as Record<string, number>[];
    if (view === 'share') out = out.map((r) => { const o: Record<string, number> = { t: r.t }; for (const s of [...syms, 'Other']) o[s] = r.Total ? ((r[s] || 0) / r.Total) * 100 : 0; return o; });
    if (cum && view !== 'share') {
      const acc: Record<string, number> = {};
      out = out.map((r) => { const o: Record<string, number> = { t: r.t }; for (const key of Object.keys(r)) if (key !== 't') o[key] = acc[key] = (acc[key] || 0) + r[key]; return o; });
    }
    return out;
  }, [total, sel.data, want, range, cum, view, rate, k]); // eslint-disable-line react-hooks/exhaustive-deps

  const inWin = useMemo(() => {
    const r = inRange(total.map((p) => ({ t: p.t, v: p.v })), range);
    return r.reduce((s, p) => s + p.v, 0) * k;
  }, [total, range, k]);
  const fmtY = view === 'share' ? (v: number) => `${v.toFixed(0)}%` : (v: number) => usd(v);
  const series =
    view === 'total'
      ? [
          { key: 'Total', name: `Daily ${label.toLowerCase()}`, color: PALETTE[0], kind: cum ? ('area' as const) : ('bar' as const) },
          ...(cum ? [] : [{ key: 'ma7', name: '7-day average', color: PALETTE[1], kind: 'line' as const }]),
        ]
      : [...syms, 'Other'].map((s, i) => ({ key: s, name: s, color: s === 'Other' ? '#64748b' : PALETTE[i % PALETTE.length], kind: view === 'share' || cum ? ('area' as const) : ('bar' as const), stack: 'a' }));
  const data = view === 'total' && !cum ? rows.map((r, i) => ({ ...r, ma7: rows.slice(Math.max(0, i - 6), i + 1).reduce((s, x) => s + x.Total, 0) / Math.min(7, i + 1) })) : rows;

  const byMarket = totals.slice(0, 15).map((t, i) => ({ name: t.symbol, value: t.total * (mode === 'fees' ? t.rate : 1), i }));

  return (
    <>
      <Panel
        title={title ?? (mode === 'fees' ? 'Fees by day' : 'Trading volume')}
        note={`${usd(inWin)} in range`}
        expandable
        tip={mode === 'fees'
          ? 'Fees estimated from each market\'s volume times its listed taker plus maker rate. DefiLlama\'s real daily total is on the Fees page.'
          : 'Daily traded value on Phoenix from exchange stats; per-market split from each market\'s daily candles. Click a day for that day\'s split.'}
        toolbar={
          <>
            <Seg label="View" value={view} onChange={setView} options={[{ v: 'stack', l: 'By market' }, { v: 'total', l: 'Total' }, { v: 'share', l: 'Share %' }]} />
            <Seg label="Range" value={range} onChange={setRange} options={RANGES} />
            <Switch on={cum} onChange={setCum} label="Cumulative" />
            <span className="sp" />
            <Seg label="Markets" value={pick} onChange={setPick} options={[{ v: 'top5', l: 'Top 5' }, { v: 'top10', l: 'Top 10' }, { v: 'custom', l: 'Pick' }]} />
          </>
        }
      >
        {pick === 'custom' ? (
          <div className="toolbar">
            <Chips value={custom} onToggle={(s) => setCustom((c) => (c.includes(s) ? c.filter((x) => x !== s) : c.length >= 12 ? c : [...c, s]))}
              options={totals.slice(0, 40).map((t) => ({ v: t.symbol, l: t.symbol, img: t.logo }))} />
          </div>
        ) : null}
        <div className="panel-b">
          {total.length ? (
            <TSChart key={view + String(cum) + range} data={data} series={series} height={340} fmtY={fmtY} fmtX={day} brush onPick={(t) => setDayPick(t)} />
          ) : (
            <div className="empty" style={{ height: 340 }}>Loading daily history…</div>
          )}
        </div>
      </Panel>
      <div className="grid g-2">
        <Panel title={dayPick ? `${label} on ${day(dayPick)}` : `${label} on a day`} note={dayPick ? 'every market that traded' : 'click a bar above'} pad expandable>
          {dayPick && picked.data?.rows?.length ? (
            <CatBars horizontal height={Math.max(200, Math.min(15, picked.data.rows.length) * 26)} fmt={(v) => usd(v)}
              data={picked.data.rows.slice(0, 15).map((r) => ({ name: r.symbol, value: r.v * (mode === 'fees' ? rate.get(r.symbol) ?? 0 : 1) }))} />
          ) : (
            <div className="empty" style={{ height: 200 }}>{dayPick ? 'Loading…' : 'Pick a day on the chart to see which markets drove it.'}</div>
          )}
        </Panel>
        <Panel title={mode === 'fees' ? 'All-time est. fees by market' : 'All-time volume by market'} note={base.data && !base.data.ready ? `loading ${base.data.loaded} markets…` : 'top 15'} pad expandable>
          {byMarket.length ? <CatBars horizontal height={Math.max(200, byMarket.length * 26)} fmt={(v) => usd(v)} data={byMarket} colorBy={(_, i) => PALETTE[i % PALETTE.length]} /> : <div className="empty" style={{ height: 200 }}>Loading…</div>}
        </Panel>
      </div>
    </>
  );
}
