'use client';
import { useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useMemo, useState } from 'react';
import { Bubbles, CatBars, PALETTE, TSChart, UP, DOWN } from '@/components/Chart';
import { Chips, Empty, Kpi, Pager, Panel, Seg, Skeleton, SortTh, Sym, inRange, paginate, type Range } from '@/components/ui';
import { useApi } from '@/components/useApi';
import { day, pct, usd } from '@/lib/fmt';
const hourUtc = (t: number) => new Date(t).toLocaleString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'UTC' }) + ' UTC';
import type { MarketRow } from '@/lib/types';

type Key = 'symbol' | 'fundingHourly' | 'funding8h' | 'fundingApr' | 'oiUsd' | 'volume24h' | 'nextFunding';

function useNow() {
  const [now, setNow] = useState(Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, []);
  return now;
}

export function FundingView({ initial }: { initial?: MarketRow[] }) {
  const sp = useSearchParams();
  const router = useRouter();
  const now = useNow();
  const { data, error } = useApi<MarketRow[]>('/api/markets', { initial, every: 10000 });
  const [who, setWho] = useState<'all' | 'longs' | 'shorts'>('all');
  const [sort, setSort] = useState<Key>('fundingApr');
  const [dir, setDir] = useState<1 | -1>(-1);
  const [page, setPage] = useState(1);
  const [mode, setMode] = useState<'apr' | 'hourly' | 'cum'>('apr');
  const [range, setRange] = useState<Range>('ALL');
  const [picked, setPicked] = useState<string[]>([]);
  const live = useMemo(() => (data ?? []).filter((m) => m.mark > 0 && m.oiUsd > 0), [data]);
  useEffect(() => {
    if (picked.length || !live.length) return;
    const m = sp.get('m');
    const top = [...live].filter((x) => x.sector !== 'FX').sort((a, b) => b.volume24h - a.volume24h).slice(0, 4).map((x) => x.symbol);
    setPicked(m && !top.includes(m) ? [m, ...top.slice(0, 3)] : top);
  }, [live, picked.length, sp]);
  const { data: multi, error: mErr, loading: mLoad } = useApi<Record<string, { t: number; rate: number }[]>>(picked.length ? `/api/funding-multi?symbols=${picked.join(',')}` : null, { every: 300000, retry: true });
  const hist = useMemo(() => {
    const m = new Map<number, Record<string, number>>();
    const acc: Record<string, number> = {};
    for (const s of picked) for (const p of inRange(multi?.[s] ?? [], range)) {
      const r = m.get(p.t) ?? { t: p.t };
      r[s] = mode === 'apr' ? p.rate * 24 * 365 : mode === 'hourly' ? p.rate : p.rate;
      m.set(p.t, r);
    }
    const rows = [...m.values()].sort((a, b) => a.t - b.t);
    if (mode === 'cum') return rows.map((r) => { const o: Record<string, number> = { t: r.t }; for (const s of picked) if (r[s] != null) o[s] = acc[s] = (acc[s] || 0) + r[s]; return o; });
    return rows;
  }, [multi, picked, range, mode]);
  const rows = useMemo(() => {
    let r = live;
    if (who === 'longs') r = r.filter((m) => m.fundingApr > 0);
    if (who === 'shorts') r = r.filter((m) => m.fundingApr < 0);
    return [...r].sort((a, b) => {
      const x = a[sort] ?? 0, y = b[sort] ?? 0;
      return (typeof x === 'string' ? String(x).localeCompare(String(y)) : (x as number) - (y as number)) * dir;
    });
  }, [live, who, sort, dir]);
  const pg = paginate(rows, page, 15);
  const onSort = (k: Key) => { if (k === sort) setDir((d) => (d === -1 ? 1 : -1)); else { setSort(k); setDir(-1); } setPage(1); };

  if (!data) return <Panel title="Funding">{error ? <Empty>{error}</Empty> : <Skeleton rows={8} />}</Panel>;
  const hi = [...live].sort((a, b) => b.fundingApr - a.fundingApr)[0];
  const lo = [...live].sort((a, b) => a.fundingApr - b.fundingApr)[0];
  const oiW = live.reduce((s, m) => s + m.oiUsd, 0) || 1;
  const avg = live.reduce((s, m) => s + m.fundingApr * m.oiUsd, 0) / oiW;
  const hourlyFlow = live.reduce((s, m) => s + (m.fundingHourly / 100) * m.oiUsd, 0);
  const next = live.find((m) => m.nextFunding)?.nextFunding ?? null;
  const cd = (t: number | null) => { if (!t) return '—'; const s = Math.max(0, Math.round((t - now) / 1000)); return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`; };
  const signed = [...live].sort((a, b) => Math.abs(b.fundingApr) - Math.abs(a.fundingApr)).slice(0, 24).sort((a, b) => b.fundingApr - a.fundingApr);
  const ladder = [...live].filter((m) => m.oiUsd > 10000).sort((a, b) => Math.abs(b.fundingApr) - Math.abs(a.fundingApr)).slice(0, 10);
  const fmtH = mode === 'apr' ? (v: number) => `${v.toFixed(1)}%` : mode === 'hourly' ? (v: number) => `${v.toFixed(4)}%` : (v: number) => `${v.toFixed(3)}%`;

  return (
    <>
      <div className="hero"><div><h2>Funding and carry</h2><p>Funding keeps perp prices close to spot. A positive rate means longs pay shorts every hour; a negative rate means shorts pay longs. Compare markets over time, see where the pressure is and which side gets paid.</p></div></div>
      <div className="grid g-kpi">
        <Kpi label="Highest yearly rate" tip="Market where longs pay the most, as a yearly rate." value={<span className="up">{pct(hi?.fundingApr, 1)}</span>} sub={hi ? `${hi.symbol} · longs pay` : ''} />
        <Kpi label="Lowest yearly rate" tip="Market where shorts pay the most, as a yearly rate." value={<span className="down">{pct(lo?.fundingApr, 1)}</span>} sub={lo ? `${lo.symbol} · shorts pay` : ''} />
        <Kpi label="Average, by OI" tip="Yearly funding averaged across markets, weighted by open interest." value={pct(avg, 1)} sub="weighted by position value" />
        <Kpi label="Paid per hour" tip="Funding changing hands each hour at current rates: rate × open interest, summed. Positive means longs pay overall." value={<span className={hourlyFlow >= 0 ? 'up' : 'down'}>{usd(Math.abs(hourlyFlow))}</span>} sub={hourlyFlow >= 0 ? 'net from longs to shorts' : 'net from shorts to longs'} />
        <Kpi label="Next payment" tip="Phoenix pays funding every hour. Countdown to the next one." value={<span className="num">{cd(next)}</span>} sub="hourly funding" />
        <Kpi label="Longs / shorts pay" tip="How many markets have longs paying versus shorts paying." value={<><span className="up">{live.filter((m) => m.fundingApr > 0).length}</span> / <span className="down">{live.filter((m) => m.fundingApr < 0).length}</span></>} sub="markets" />
      </div>
      <Panel title="Funding history" expandable pad tip="Phoenix's hourly funding per market. Yearly = hourly × 24 × 365. Cumulative adds up every hourly payment over the range (what a long paid, as % of position)."
        toolbar={
          <>
            <Seg label="Units" value={mode} onChange={setMode} options={[{ v: 'apr', l: 'Yearly %' }, { v: 'hourly', l: 'Hourly %' }, { v: 'cum', l: 'Cumulative' }]} />
            <Seg label="Range" value={range} onChange={setRange} options={[{ v: '1D', l: '24H' }, { v: '7D', l: '7D' }, { v: 'ALL', l: 'All' }]} />
            <span className="sp" />
            <Chips value={picked} onToggle={(s) => setPicked((c) => (c.includes(s) ? c.filter((x) => x !== s) : c.length >= 8 ? c : [...c, s]))}
              options={[...live].sort((a, b) => b.volume24h - a.volume24h).slice(0, 24).map((m) => ({ v: m.symbol, l: m.symbol, img: m.logo }))} />
          </>
        }>
        {picked.length ? <TSChart key={mode + range + picked.join()} data={hist} height={360}
          loading={!multi || mLoad ? (mErr ? 'Retrying funding history…' : 'Loading funding history…') : false}
          empty="Phoenix has no funding periods for these markets in this range."
          fmtX={range === '1D' ? hourUtc : day} fmtY={fmtH} zero brush
          series={picked.map((s, i) => ({ key: s, name: s, kind: 'line', color: PALETTE[i % PALETTE.length] }))} /> : <Empty>Pick markets above.</Empty>}
      </Panel>
      <div className="grid g-2">
        <Panel title="Yearly funding by market" expandable pad tip="The 24 markets with the strongest funding right now, as yearly rates. Green: longs pay. Red: shorts pay.">
          <CatBars height={320} fmt={(v) => `${v.toFixed(0)}%`} data={signed.map((m) => ({ name: m.symbol, value: m.fundingApr }))} colorBy={(r) => (Number(r.value) >= 0 ? UP : DOWN)} />
        </Panel>
        <Panel title="Funding pressure map" expandable pad tip="Each bubble is a market: across = open interest (log scale), up = yearly funding, size = 24h volume. Top right: big markets with expensive longs.">
          <Bubbles height={320} xLabel="Open interest" yLabel="Yearly funding" fmtX={(v) => usd(v)} fmtY={(v) => `${v.toFixed(1)}%`}
            groups={[
              { name: 'Longs pay', color: UP, points: live.filter((m) => m.fundingApr >= 0).map((m) => ({ x: Math.max(1, m.oiUsd), y: m.fundingApr, z: m.volume24h, label: m.symbol })) },
              { name: 'Shorts pay', color: DOWN, points: live.filter((m) => m.fundingApr < 0).map((m) => ({ x: Math.max(1, m.oiUsd), y: m.fundingApr, z: m.volume24h, label: m.symbol })) },
            ]} />
        </Panel>
      </div>
      <Panel title="Carry ladder · perp leg only" note="what the paid side earns at today's rate; ignores the hedge and price risk" tip="If you hold the side that receives funding, this is what $10,000 of position would collect per day and per year at the current rate. It covers the perp leg only: a real carry trade also needs a hedge elsewhere and rates change every hour." expandable>
        <div className="tbl-wrap">
          <table className="tbl">
            <thead><tr><th>#</th><th>Market</th><th>Receive by going</th><th className="r">Yearly</th><th className="r">Per day on $10k</th><th className="r hide-sm">Per year on $10k</th><th className="r hide-sm">Open interest</th></tr></thead>
            <tbody>
              {ladder.map((m, i) => (
                <tr key={m.symbol} className="click" onClick={() => router.push(`/markets/${m.symbol}`)}>
                  <td className="muted">{i + 1}</td>
                  <td><Sym symbol={m.symbol} logo={m.logo} name={m.name} /></td>
                  <td><span className={`tag ${m.fundingApr >= 0 ? 'down' : 'up'}`}>{m.fundingApr >= 0 ? 'Short' : 'Long'}</span></td>
                  <td className="r num accent">{pct(Math.abs(m.fundingApr), 1, false)}</td>
                  <td className="r num">{usd((Math.abs(m.fundingApr) / 100 / 365) * 10000)}</td>
                  <td className="r num hide-sm">{usd((Math.abs(m.fundingApr) / 100) * 10000)}</td>
                  <td className="r num hide-sm">{usd(m.oiUsd)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Panel>
      <Panel title="All markets" note="click a row to add it to the history chart" expandable
        right={<Seg label="Who pays" value={who} onChange={(v) => { setWho(v); setPage(1); }} options={[{ v: 'all', l: 'All' }, { v: 'longs', l: 'Longs pay' }, { v: 'shorts', l: 'Shorts pay' }]} />}>
        <div className="tbl-wrap">
          <table className="tbl">
            <thead>
              <tr>
                <SortTh k="symbol" label="Market" sort={sort} dir={dir} onSort={onSort} right={false} />
                <SortTh k="fundingHourly" label="Per hour" sort={sort} dir={dir} onSort={onSort} className="hide-sm" />
                <SortTh k="funding8h" label="Per 8h" sort={sort} dir={dir} onSort={onSort} />
                <SortTh k="fundingApr" label="Per year" sort={sort} dir={dir} onSort={onSort} />
                <th className="hide-sm">Who pays</th>
                <SortTh k="nextFunding" label="Next" sort={sort} dir={dir} onSort={onSort} className="hide-sm" />
                <th className="r hide-sm">Paid / hour</th>
                <SortTh k="oiUsd" label="Open interest" sort={sort} dir={dir} onSort={onSort} className="hide-sm" />
                <SortTh k="volume24h" label="24h volume" sort={sort} dir={dir} onSort={onSort} className="hide-sm" />
              </tr>
            </thead>
            <tbody>
              {pg.rows.map((m) => (
                <tr key={m.symbol} className={`click ${picked.includes(m.symbol) ? 'me' : ''}`} onClick={() => setPicked((c) => (c.includes(m.symbol) ? c : [...c.slice(-7), m.symbol]))}>
                  <td><Sym symbol={m.symbol} logo={m.logo} name={m.name} /></td>
                  <td className={`r num hide-sm ${m.fundingHourly >= 0 ? 'up' : 'down'}`}>{pct(m.fundingHourly, 5)}</td>
                  <td className={`r num ${m.funding8h >= 0 ? 'up' : 'down'}`}>{pct(m.funding8h, 4)}</td>
                  <td className={`r num ${m.fundingApr >= 0 ? 'up' : 'down'}`}>{pct(m.fundingApr, 1)}</td>
                  <td className="hide-sm"><span className={`tag ${m.fundingApr >= 0 ? 'up' : 'down'}`}>{m.fundingApr >= 0 ? 'Longs pay' : 'Shorts pay'}</span></td>
                  <td className="r num hide-sm">{cd(m.nextFunding)}</td>
                  <td className="r num hide-sm">{usd(Math.abs((m.fundingHourly / 100) * m.oiUsd))}</td>
                  <td className="r num hide-sm">{usd(m.oiUsd)}</td>
                  <td className="r num hide-sm">{usd(m.volume24h)}</td>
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
