'use client';
import { useRouter } from 'next/navigation';
import { useMemo, useState } from 'react';
import { CatBars, Donut, PALETTE, TSChart } from '@/components/Chart';
import { CountUp } from '@/components/CountUp';
import { Empty, Kpi, Pager, Panel, RANGES, Seg, Skeleton, Sym, clampRange, historyStartOf, inRange, paginate, type Range } from '@/components/ui';
import { useApi } from '@/components/useApi';
import { day, pct, usd } from '@/lib/fmt';
import type { MarketRow } from '@/lib/types';
import { UtilBar, sectorColor } from '../markets/MarketsView';

type X = { stats: { t: number; volume: number; oi: number }[]; llama: { tvl: { t: number; v: number }[] } };
type Scan = { scan: { ready: boolean; longOi: number; shortOi: number } };

export function OIView() {
  const router = useRouter();
  const { data: mk } = useApi<MarketRow[]>('/api/markets', { every: 10000 });
  const { data: x } = useApi<X>('/api/exchange', { every: 120000 });
  const { data: tr } = useApi<Scan>('/api/traders', { every: 60000 });
  const [range, setRange] = useState<Range>('ALL');
  const [ratio, setRatio] = useState<'oi' | 'ratio'>('oi');
  const [page, setPage] = useState(1);
  const oiStart = historyStartOf(x?.stats);
  const rangeC = clampRange(range, oiStart);
  const hist = useMemo(() => {
    const tvl = new Map((x?.llama.tvl ?? []).map((p) => [Math.floor(p.t / 864e5), p.v]));
    return inRange((x?.stats ?? []).map((s) => {
      const t = tvl.get(Math.floor(s.t / 864e5)) ?? 0;
      return { t: s.t, oi: s.oi, volume: s.volume, oiTvl: t ? s.oi / t : 0, volOi: s.oi ? s.volume / s.oi : 0 };
    }), rangeC);
  }, [x, rangeC]);
  if (!mk) return <Panel title="Open interest"><Skeleton rows={8} /></Panel>;
  const rows = [...mk].filter((m) => m.oiUsd > 0).sort((a, b) => b.oiUsd - a.oiUsd);
  const total = rows.reduce((s, m) => s + m.oiUsd, 0) || 1;
  const pg = paginate(rows, page, 15);
  const stats = x?.stats ?? [];
  const now = stats.at(-1)?.oi, d7 = stats.at(-8)?.oi, d30 = stats.at(-31)?.oi;
  const peak = stats.reduce((a, s) => (s.oi > a.oi ? s : a), { t: 0, oi: 0, volume: 0 });
  const top8 = rows.slice(0, 8);
  const share = [...top8.map((m) => ({ name: m.symbol, value: m.oiUsd })), { name: 'Other', value: total - top8.reduce((s, m) => s + m.oiUsd, 0), color: '#64748b' }];
  const capped = rows.filter((m) => m.util != null).sort((a, b) => (b.util ?? 0) - (a.util ?? 0)).slice(0, 12);
  return (
    <>
      <div className="hero"><div><h2>Open interest</h2><p>How much money sits in open Phoenix positions, how it has grown, which markets hold it and how close each market is to its open-interest cap.</p></div></div>
      <div className="grid g-kpi">
        <Kpi label="Open interest now" tip="Value of all open positions at mark price, summed over markets." value={<CountUp value={total} format={(v) => usd(v)} />} sub={`${rows.length} markets with positions`} />
        <Kpi label="7-day change" tip="Change in end-of-day exchange open interest over 7 days." value={now && d7 ? <span className={now >= d7 ? 'up' : 'down'}>{pct(((now - d7) / d7) * 100, 1)}</span> : '—'} sub={d7 ? `from ${usd(d7)}` : ''} />
        <Kpi label="30-day change" tip="Change in end-of-day exchange open interest over 30 days." value={now && d30 ? <span className={now >= d30 ? 'up' : 'down'}>{pct(((now - d30) / d30) * 100, 1)}</span> : '—'} sub={d30 ? `from ${usd(d30)}` : ''} />
        <Kpi label="All-time high" tip="Highest end-of-day open interest since launch." value={usd(peak.oi)} sub={peak.t ? day(peak.t) : ''} />
        <Kpi label="Long / short" tip="Open position value held long versus short, from a scan of the largest accounts." value={tr?.scan.ready ? <><span className="up">{pct((tr.scan.longOi / Math.max(1, tr.scan.longOi + tr.scan.shortOi)) * 100, 0, false)}</span> / <span className="down">{pct((tr.scan.shortOi / Math.max(1, tr.scan.longOi + tr.scan.shortOi)) * 100, 0, false)}</span></> : 'scanning…'} />
        <Kpi label="Top market share" tip="Share of all open interest held by the biggest market." value={rows[0] ? pct((rows[0].oiUsd / total) * 100, 1, false) : '—'} sub={rows[0]?.symbol} />
      </div>
      <Panel title={ratio === 'oi' ? 'Open interest history' : 'Leverage of the exchange'} expandable pad
        tip="End-of-day exchange open interest from Phoenix with daily volume. Ratios: OI ÷ TVL (how much of locked value is deployed) and volume ÷ OI (how fast positions turn over)."
        right={<><Seg label="View" value={ratio} onChange={setRatio} options={[{ v: 'oi', l: 'OI & volume' }, { v: 'ratio', l: 'Ratios' }]} /><Seg label="Range" value={rangeC} onChange={setRange} options={RANGES} start={oiStart} /></>}>
        <TSChart key={ratio + rangeC} data={hist} height={360} fmtX={day} brush
          fmtY={ratio === 'oi' ? (v) => usd(v) : (v) => `${v.toFixed(2)}×`} fmtY2={ratio === 'oi' ? (v) => usd(v) : (v) => `${v.toFixed(1)}×`}
          series={ratio === 'oi'
            ? [{ key: 'volume', name: 'Daily volume', kind: 'bar', axis: 'right', color: PALETTE[8] }, { key: 'oi', name: 'Open interest', kind: 'area', color: PALETTE[0] }]
            : [{ key: 'oiTvl', name: 'OI ÷ TVL', kind: 'line', color: PALETTE[0] }, { key: 'volOi', name: 'Volume ÷ OI', kind: 'line', axis: 'right', color: PALETTE[2] }]} />
      </Panel>
      <div className="grid g-3e">
        <Panel title="Share of open interest" tip="Each market's slice of total open interest; the rest are grouped as Other." pad>
          <Donut height={260} fmt={(v) => usd(v)} center={usd(total)} sub="open interest" data={share} />
        </Panel>
        <Panel title="Open interest by market" tip="Top 15 markets by open position value, coloured by sector." pad expandable>
          <CatBars horizontal height={420} fmt={(v) => usd(v)} data={rows.slice(0, 15).map((m) => ({ name: m.symbol, value: m.oiUsd, sector: m.sector }))} colorBy={(r) => sectorColor(String(r.sector))} />
        </Panel>
        <Panel title="Closest to cap" tip="Markets using the largest share of their Phoenix open-interest cap. Near 100% new positions can be blocked." pad>
          {capped.length ? <CatBars horizontal height={420} fmt={(v) => `${v.toFixed(0)}%`} data={capped.map((m) => ({ name: m.symbol, value: m.util ?? 0 }))} colorBy={(r) => (Number(r.value) > 80 ? '#ef4444' : Number(r.value) > 50 ? '#f59e0b' : PALETTE[0])} /> : <Empty>No caps reported.</Empty>}
        </Panel>
      </div>
      <Panel title="Every market" note={`${rows.length} markets`} expandable>
        <div className="tbl-wrap">
          <table className="tbl">
            <thead><tr><th>#</th><th>Market</th><th className="r">Open interest</th><th>Share</th><th className="r hide-sm">Cap</th><th className="r">Cap used</th><th className="r hide-sm">24h volume</th><th className="r hide-sm">Vol ÷ OI</th></tr></thead>
            <tbody>
              {pg.rows.map((m, i) => (
                <tr key={m.symbol} className="click" onClick={() => router.push(`/markets/${m.symbol}`)}>
                  <td className="muted">{(pg.page - 1) * 15 + i + 1}</td>
                  <td><Sym symbol={m.symbol} logo={m.logo} name={m.name} href={`/markets/${m.symbol}`} /></td>
                  <td className="r num">{usd(m.oiUsd)}</td>
                  <td><span className="util"><span className="bar-track" style={{ width: 120 }}><span className="bar-fill" style={{ display: 'block', width: `${(m.oiUsd / rows[0].oiUsd) * 100}%` }} /></span><span className="num">{pct((m.oiUsd / total) * 100, 1, false)}</span></span></td>
                  <td className="r num hide-sm">{usd(m.oiCapUsd)}</td>
                  <td className="r"><UtilBar v={m.util} /></td>
                  <td className="r num hide-sm">{usd(m.volume24h)}</td>
                  <td className="r num hide-sm">{m.oiUsd ? `${(m.volume24h / m.oiUsd).toFixed(2)}×` : '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <Pager page={pg.page} pages={pg.pages} total={pg.total} onPage={setPage} unit="markets" />
      </Panel>
    </>
  );
}
