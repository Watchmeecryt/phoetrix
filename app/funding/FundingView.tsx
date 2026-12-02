'use client';
import { useRouter, useSearchParams } from 'next/navigation';
import { useMemo, useState } from 'react';
import { Chart } from '@/components/Chart';
import { Empty, Kpi, Pager, Panel, Seg, Skeleton, SortTh, Sym, paginate } from '@/components/ui';
import { useApi } from '@/components/useApi';
import { day, pct, price, usd } from '@/lib/fmt';
import type { MarketRow } from '@/lib/types';

type Key = 'symbol' | 'fundingHourly' | 'funding8h' | 'fundingApr' | 'oiUsd' | 'volume24h';

export function FundingView({ initial }: { initial?: MarketRow[] }) {
  const sp = useSearchParams();
  const router = useRouter();
  const { data, error } = useApi<MarketRow[]>('/api/markets', { initial, every: 10000 });
  const [who, setWho] = useState<'all' | 'longs' | 'shorts'>('all');
  const [sort, setSort] = useState<Key>('fundingApr');
  const [dir, setDir] = useState<1 | -1>(-1);
  const [page, setPage] = useState(1);
  const selected = sp.get('m') || 'SOL';
  const { data: hist } = useApi<{ t: number; rate: number }[]>(`/api/funding/${selected}`, { every: 300000 });

  const live = useMemo(() => (data ?? []).filter((m) => m.mark > 0 && m.oiUsd > 0), [data]);
  const rows = useMemo(() => {
    let r = live;
    if (who === 'longs') r = r.filter((m) => m.fundingApr > 0);
    if (who === 'shorts') r = r.filter((m) => m.fundingApr < 0);
    return [...r].sort((a, b) => {
      const x = a[sort], y = b[sort];
      return (typeof x === 'string' ? String(x).localeCompare(String(y)) : (x as number) - (y as number)) * dir;
    });
  }, [live, who, sort, dir]);
  const pg = paginate(rows, page, 8);
  const onSort = (k: Key) => { if (k === sort) setDir((d) => (d === -1 ? 1 : -1)); else { setSort(k); setDir(-1); } setPage(1); };

  if (!data) return <Panel title="Funding">{error ? <Empty>{error}</Empty> : <Skeleton rows={8} />}</Panel>;
  const hi = [...live].sort((a, b) => b.fundingApr - a.fundingApr)[0];
  const lo = [...live].sort((a, b) => a.fundingApr - b.fundingApr)[0];
  const oiW = live.reduce((s, m) => s + m.oiUsd, 0) || 1;
  const avg = live.reduce((s, m) => s + m.fundingApr * m.oiUsd, 0) / oiW;
  const sel = live.find((m) => m.symbol === selected);
  const histSeries = (hist ?? []).map((p) => ({ t: p.t, v: p.rate }));
  const histAvg = histSeries.length ? histSeries.reduce((s, p) => s + p.v, 0) / histSeries.length : 0;

  return (
    <>
      <div className="hero"><div><h2>Funding</h2><p>Funding keeps perp prices close to spot. A positive rate means longs pay shorts every hour; a negative rate means shorts pay longs.</p></div></div>
      <div className="grid g-kpi">
        <Kpi label="Highest yearly rate" value={<span className="up">{pct(hi?.fundingApr, 1)}</span>} sub={hi ? `${hi.symbol} · longs pay` : ''} />
        <Kpi label="Lowest yearly rate" value={<span className="down">{pct(lo?.fundingApr, 1)}</span>} sub={lo ? `${lo.symbol} · shorts pay` : ''} />
        <Kpi label="Average, by open interest" value={pct(avg, 1)} sub="weighted by position value" />
        <Kpi label="Longs pay" value={live.filter((m) => m.fundingApr > 0).length} sub="markets" />
        <Kpi label="Shorts pay" value={live.filter((m) => m.fundingApr < 0).length} sub="markets" />
      </div>
      <Panel
        title={`${selected} funding history`}
        note={sel ? `now ${pct(sel.fundingHourly, 4)} an hour · ${pct(sel.fundingApr, 1)} a year · last 7 days average ${pct(histAvg, 4)} an hour` : undefined}
        right={
          <select className="input" value={selected} onChange={(e) => router.replace(`/funding?m=${e.target.value}`, { scroll: false })} aria-label="Market">
            {live.map((m) => <option key={m.symbol} value={m.symbol}>{m.symbol}</option>)}
          </select>
        }
        pad
      >
        <Chart series={[{ name: 'Hourly rate', color: '#ff7a00', points: histSeries }]} type="bar" height={200} zero fmtY={(v) => pct(v, 4)} fmtX={day} />
      </Panel>
      <Panel
        title="All markets"
        note="rates are Phoenix's current funding, shown per hour, per 8 hours and per year"
        right={<Seg label="Who pays" value={who} onChange={(v) => { setWho(v); setPage(1); }} options={[{ v: 'all', l: 'All' }, { v: 'longs', l: 'Longs pay' }, { v: 'shorts', l: 'Shorts pay' }]} />}
      >
        <div className="tbl-wrap">
          <table className="tbl">
            <thead>
              <tr>
                <SortTh k="symbol" label="Market" sort={sort} dir={dir} onSort={onSort} right={false} />
                <SortTh k="fundingHourly" label="Per hour" sort={sort} dir={dir} onSort={onSort} className="hide-sm" />
                <SortTh k="funding8h" label="Per 8h" sort={sort} dir={dir} onSort={onSort} />
                <SortTh k="fundingApr" label="Per year" sort={sort} dir={dir} onSort={onSort} />
                <th className="hide-sm">Who pays</th>
                <SortTh k="oiUsd" label="Open interest" sort={sort} dir={dir} onSort={onSort} className="hide-sm" />
                <SortTh k="volume24h" label="24h volume" sort={sort} dir={dir} onSort={onSort} className="hide-sm" />
              </tr>
            </thead>
            <tbody>
              {pg.rows.map((m) => (
                <tr key={m.symbol} className={`click ${m.symbol === selected ? 'me' : ''}`} onClick={() => router.replace(`/funding?m=${m.symbol}`, { scroll: false })}>
                  <td><Sym symbol={m.symbol} logo={m.logo} name={m.name} /></td>
                  <td className={`r num hide-sm ${m.fundingHourly >= 0 ? 'up' : 'down'}`}>{pct(m.fundingHourly, 5)}</td>
                  <td className={`r num ${m.funding8h >= 0 ? 'up' : 'down'}`}>{pct(m.funding8h, 4)}</td>
                  <td className={`r num ${m.fundingApr >= 0 ? 'up' : 'down'}`}>{pct(m.fundingApr, 1)}</td>
                  <td className="hide-sm"><span className={`tag ${m.fundingApr >= 0 ? 'up' : 'down'}`}>{m.fundingApr >= 0 ? 'Longs pay' : 'Shorts pay'}</span></td>
                  <td className="r num hide-sm">{usd(m.oiUsd)}</td>
                  <td className="r num hide-sm">{usd(m.volume24h)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <Pager page={pg.page} pages={pg.pages} total={pg.total} onPage={setPage} unit="markets" />
      </Panel>
      <p className="muted" style={{ margin: 0, fontSize: 12 }}>Mark price for reference: {sel ? `${sel.symbol} ${price(sel.mark)}` : '—'}.</p>
    </>
  );
}
