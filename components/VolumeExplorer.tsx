'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import { CatBars, TSChart, usePalette } from './Chart';
import { Chips, Panel, RANGES, Seg, Switch, clampRange, historyStartOf, inRange, type Range } from './ui';
import { useApi } from './useApi';
import { day, usd } from '@/lib/fmt';

type Vols = { ready: boolean; loaded: number; totals: { symbol: string; logo: string | null; sector: string; total: number; rate: number }[]; symbols: string[]; series: Record<string, [number, number][]> };
type DayRows = { day: number; rows: { symbol: string; logo: string | null; v: number }[] };
type Total = Vols['totals'][number];

const EMPTY_TOTALS: Total[] = [];
const dayT = (t: number) => Math.floor(Number(t) / 864e5) * 864e5;

/** Daily volume (or estimated fees) by market: ranges, cumulative switch, market chips, stacked view, click a day for its per-market split. */
export function VolumeExplorer({ total, mode = 'volume', title }: { total: { t: number; v: number }[]; mode?: 'volume' | 'fees'; title?: string }) {
  const [range, setRange] = useState<Range>('90D');
  const [cum, setCum] = useState(false);
  const [view, setView] = useState<'total' | 'stack' | 'share'>('stack');
  const [pick, setPick] = useState<'top5' | 'top10' | 'top20' | 'top30' | 'all' | 'custom'>('top5');
  const [custom, setCustom] = useState<string[]>([]);
  const [dayPick, setDayPick] = useState<number | null>(null);
  const seeded = useRef(false);
  const pal = usePalette();
  const volStart = historyStartOf(total);
  const rangeC = clampRange(range, volStart);
  const [every, setEvery] = useState(15_000);
  const base = useApi<Vols>('/api/volumes', { every });
  useEffect(() => { setEvery(base.data?.ready ? 120_000 : 15_000); }, [base.data?.ready]);
  const lastDay = total.at(-2)?.t ?? total.at(-1)?.t ?? null;
  useEffect(() => { if (dayPick == null && lastDay) setDayPick(dayT(lastDay)); }, [lastDay, dayPick]);
  const totals = base.data?.totals ?? EMPTY_TOTALS;
  useEffect(() => {
    if (pick !== 'custom' || seeded.current || !totals.length) return;
    if (custom.length === 0) setCustom(totals.slice(0, 5).map((t) => t.symbol));
    seeded.current = true;
  }, [pick, totals, custom.length]);
  const logoOf = useMemo(() => new Map(totals.map((t) => [t.symbol, t.logo])), [totals]);
  const nTop = pick === 'top5' ? 5 : pick === 'top10' ? 10 : pick === 'top20' ? 20 : pick === 'top30' ? 30 : 0;
  const syms = useMemo(
    () => (pick === 'custom' ? custom : pick === 'all' ? totals.map((t) => t.symbol) : totals.slice(0, nTop).map((t) => t.symbol)),
    [pick, custom, totals, nTop],
  );
  const liveSeries = base.data?.series ?? {};
  const picked = useApi<DayRows>(dayPick ? `/api/volumes?day=${dayPick}` : null);
  const rate = useMemo(() => new Map(totals.map((t) => [t.symbol, mode === 'fees' ? t.rate : 1])), [totals, mode]);
  const avgRate = useMemo(() => {
    const tv = totals.reduce((s, t) => s + t.total, 0);
    return tv ? totals.reduce((s, t) => s + t.total * t.rate, 0) / tv : 0.0004;
  }, [totals]);
  const k = mode === 'fees' ? avgRate : 1;
  const label = mode === 'fees' ? 'Est. fees' : 'Volume';
  const includeOther = pick !== 'custom' && pick !== 'all';
  const keys = useMemo(() => (includeOther ? [...syms, 'Other'] : [...syms]), [includeOther, syms]);
  const colorOf = (s: string, i: number) => (s === 'Other' ? pal.other : pal.colors[i % pal.colors.length]);

  const rows = useMemo(() => {
    const series = liveSeries;
    const map = new Map<number, Record<string, number>>();
    for (const p of total) {
      const t = dayT(p.t);
      const r = map.get(t) ?? { t, Total: 0 };
      r.Total = (r.Total || 0) + p.v * k;
      map.set(t, r);
    }
    for (const s of syms) {
      for (const [raw, v] of series[s] ?? []) {
        const t = dayT(raw);
        const r = map.get(t) ?? { t, Total: 0 };
        r[s] = (r[s] || 0) + v * (rate.get(s) ?? 1);
        map.set(t, r);
      }
    }
    let out = [...map.values()].sort((a, b) => a.t - b.t);
    out = out.map((r) => {
      const used = syms.reduce((a, s) => a + (r[s] || 0), 0);
      return includeOther ? { ...r, Other: Math.max(0, (r.Total || 0) - used) } : r;
    });
    out = inRange(out as { t: number }[] as Record<string, number>[] & { t: number }[], rangeC) as Record<string, number>[];
    if (view === 'share') {
      out = out.map((r) => {
        const denom = includeOther ? (r.Total || 0) : keys.reduce((a, s) => a + (r[s] || 0), 0);
        const o: Record<string, number> = { t: r.t };
        for (const s of keys) o[s] = denom ? ((r[s] || 0) / denom) * 100 : 0;
        return o;
      });
    }
    if (cum) {
      const acc: Record<string, number> = {};
      out = out.map((r) => {
        const o: Record<string, number> = { t: r.t };
        for (const key of Object.keys(r)) if (key !== 't') o[key] = acc[key] = (acc[key] || 0) + r[key];
        return o;
      });
    }
    return out;
  }, [total, liveSeries, syms, rangeC, cum, view, rate, k, includeOther, keys]);

  const inWin = useMemo(() => {
    const r = inRange(total.map((p) => ({ t: dayT(p.t), v: p.v })), rangeC);
    const seen = new Set<number>();
    let sum = 0;
    for (const p of r) {
      if (seen.has(p.t)) continue;
      seen.add(p.t);
      sum += p.v;
    }
    return sum * k;
  }, [total, rangeC, k]);
  const fmtY = view === 'share' ? (v: number) => `${v.toFixed(0)}%` : (v: number) => usd(v);
  const otherColor = pal.other;
  const colors = pal.colors;
  const series = useMemo(
    () =>
      view === 'total'
        ? [
            { key: 'Total', name: `Daily ${label.toLowerCase()}`, color: colors[0], kind: cum ? ('area' as const) : ('bar' as const) },
            ...(cum ? [] : [{ key: 'ma7', name: '7-day average', color: colors[1], kind: 'line' as const }]),
          ]
        : keys.map((s, i) => ({
            key: s,
            name: s,
            color: s === 'Other' ? otherColor : colors[i % colors.length],
            kind: view === 'share' || cum ? ('area' as const) : ('bar' as const),
            stack: 'a' as const,
          })),
    [view, cum, label, keys, colors, otherColor],
  );
  const data = useMemo(
    () =>
      view === 'total' && !cum
        ? rows.map((r, i) => ({ ...r, ma7: rows.slice(Math.max(0, i - 6), i + 1).reduce((s, x) => s + x.Total, 0) / Math.min(7, i + 1) }))
        : rows,
    [view, cum, rows],
  );

  const byMarket = totals.slice(0, 15).map((t, i) => ({ name: t.symbol, value: t.total * (mode === 'fees' ? t.rate : 1), i }));
  const chipOptions = totals.map((t) => {
    const i = syms.indexOf(t.symbol);
    return { v: t.symbol, l: t.symbol, img: t.logo, color: i >= 0 ? colorOf(t.symbol, i) : undefined };
  });
  const selectedChips = syms.map((s, i) => ({ v: s, l: s, img: logoOf.get(s), color: colorOf(s, i) }));
  const toggleCustom = (s: string) => setCustom((c) => (c.includes(s) ? c.filter((x) => x !== s) : c.length >= 30 ? c : [...c, s]));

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
            <Seg label="Range" value={rangeC} onChange={setRange} options={RANGES} start={volStart} />
            <Switch on={cum} onChange={setCum} label="Cumulative" />
            <span className="sp" />
            <Seg label="Markets" value={pick} onChange={setPick} options={[{ v: 'top5', l: 'Top 5' }, { v: 'top10', l: 'Top 10' }, { v: 'top20', l: 'Top 20' }, { v: 'top30', l: 'Top 30' }, { v: 'all', l: 'All' }, { v: 'custom', l: 'Pick' }]} />
          </>
        }
      >
        <div className="toolbar vol-picks">
          {pick === 'custom' ? (
            <>
              <span className="muted" style={{ fontSize: 12 }}>{custom.length}/30 markets</span>
              <Chips value={custom} onToggle={toggleCustom} options={chipOptions} />
            </>
          ) : selectedChips.length ? (
            <Chips value={syms} onToggle={() => {}} options={selectedChips} readOnly />
          ) : (
            <span className="muted" style={{ fontSize: 12 }}>Loading markets…</span>
          )}
        </div>
        <div className="panel-b">
          {total.length && (view === 'total' || syms.length) ? (
            <TSChart
              data={data}
              series={series}
              height={340}
              fmtY={fmtY}
              fmtX={day}
              brush
              legend
              tooltipRank={view === 'total' ? undefined : 15}
              animationMs={150}
              onPick={(t) => setDayPick(dayT(t))}
            />
          ) : (
            <div className="empty" style={{ height: 340 }}>{total.length ? 'Select up to 30 markets to plot.' : 'Loading daily history…'}</div>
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
          {byMarket.length ? <CatBars horizontal height={Math.max(200, byMarket.length * 26)} fmt={(v) => usd(v)} data={byMarket} colorBy={(_, i) => pal.colors[i % pal.colors.length]} /> : <div className="empty" style={{ height: 200 }}>Loading…</div>}
        </Panel>
      </div>
    </>
  );
}
