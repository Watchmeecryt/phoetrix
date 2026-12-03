'use client';
import { useMemo, useState } from 'react';
import { Panel, Kpi, Pager, Seg, Skeleton, Sym, Tip } from '@/components/ui';
import { LocalTime } from '@/components/LocalTime';
import { useApi } from '@/components/useApi';
import { CATEGORIES, WIN_METRICS, type Category, type Rank, type WinMetric, type WinRow, type WinsPayload } from '@/lib/boardTypes';
import { VENUE_BY_ID, VENUE_COUNT } from '@/lib/venues';
import { price, usd } from '@/lib/fmt';
import Link from 'next/link';

const PAGE = 8;

function Badge({ r, leader }: { r: Rank | undefined; leader?: string }) {
  if (!r) return <span className="rkb none" title="Not enough data for this market">—</span>;
  const cls = r.rank === 1 ? 'first' : r.rank <= 3 && r.rank < r.of ? 'near' : '';
  const lead = leader && r.rank !== 1 ? `Leader: ${VENUE_BY_ID[leader as keyof typeof VENUE_BY_ID]?.name ?? leader}` : r.rank === 1 ? 'Phoenix is first' : '';
  return <span className={`rkb ${cls}`} title={lead}><b>#{r.rank}</b><small>of {r.of}</small></span>;
}

export function WinsView() {
  const { data, error } = useApi<WinsPayload>('/api/wins', { every: 60000, retry: true });
  const [cat, setCat] = useState<'All' | Category>('All');
  const [metric, setMetric] = useState<'any' | WinMetric>('any');
  const [level, setLevel] = useState<'1' | '3'>('3');
  const [page, setPage] = useState(1);

  const counts = useMemo(() => {
    const c: Record<string, number> = { All: data?.rows.length ?? 0 };
    for (const r of data?.rows ?? []) c[r.category] = (c[r.category] ?? 0) + 1;
    return c;
  }, [data]);
  const rows = useMemo(() => {
    const lim = Number(level);
    return (data?.rows ?? []).filter((r: WinRow) => {
      if (cat !== 'All' && r.category !== cat) return false;
      if (metric === 'any') return Object.values(r.ranks).some((k) => k.rank <= lim && (lim === 1 || k.rank < k.of));
      const k = r.ranks[metric];
      return !!k && k.rank <= lim && (lim === 1 || k.rank < k.of);
    });
  }, [data, cat, metric, level]);
  const pages = Math.max(1, Math.ceil(rows.length / PAGE));
  const p = Math.min(page, pages);

  return (
    <>
      <div className="hero">
        <div>
          <h2>Where Phoenix wins</h2>
          <p>Every market where Phoenix comes first, or close to it, against {data ? data.venueCount - 1 : VENUE_COUNT - 1} other venues: cheapest funding for longs and for shorts, tightest spread, open interest and volume.</p>
        </div>
      </div>

      <div className="grid g-kpi">
        <Kpi label="Markets where Phoenix is #1" tip="Markets where Phoenix is first on at least one of the five measures." value={data ? String(data.totals.wins) : '—'} sub={data ? `of ${data.totals.markets} near the top` : ''} />
        {WIN_METRICS.map((m) => (
          <Kpi key={m.id} label={`#1 · ${m.short}`} tip={m.tip} value={data ? String(data.totals.byMetric[m.id]) : '—'} sub="markets" />
        ))}
      </div>

      <Panel title="Markets where Phoenix leads" note={data ? <>Updated <LocalTime t={data.at} /></> : undefined}
        tip="Each row is one market that Phoenix lists and at least one other venue lists too. An orange badge means Phoenix is first; an outlined badge means second or third. Hover a grey badge to see who leads."
        toolbar={(
          <div className="win-tools">
            <div className="chips" role="group" aria-label="Category">
              {(['All', ...CATEGORIES] as const).map((c) => (
                <button key={c} type="button" className={cat === c ? 'on' : ''} aria-pressed={cat === c} disabled={!counts[c]} onClick={() => { setCat(c); setPage(1); }}>{c} <small>{counts[c] ?? 0}</small></button>
              ))}
            </div>
            <div className="win-seg">
              <Seg label="Measure" value={metric} onChange={(v) => { setMetric(v); setPage(1); }} options={[{ v: 'any', l: 'Any' }, ...WIN_METRICS.map((m) => ({ v: m.id, l: m.short }))]} />
              <Seg label="Rank" value={level} onChange={(v) => { setLevel(v); setPage(1); }} options={[{ v: '1', l: '#1 only' }, { v: '3', l: 'Top 3' }]} />
            </div>
          </div>
        )}>
        {!data ? (error ? <div className="empty">{error}</div> : <Skeleton rows={8} label="Ranking every market…" />) : !rows.length ? <div className="empty">No markets match these filters.</div> : (
          <div className="win-list">
            <div className="win-row head" aria-hidden="true">
              <span>Market</span>
              {WIN_METRICS.map((m) => <span key={m.id} className="c">{m.short}</span>)}
              <span className="c hide-sm">Trade</span>
            </div>
            {rows.slice((p - 1) * PAGE, p * PAGE).map((r) => (
              <div key={r.symbol} className={`win-row${r.wins ? ' lead' : ''}`}>
                <div className="win-name">
                  <Link href={`/compare?symbol=${encodeURIComponent(r.symbol)}`} className="trunc" title={`Compare ${r.symbol}`}><Sym symbol={r.symbol} logo={r.logo} name={r.name} /></Link>
                  <span className="tag">{r.category}</span>
                  <span className="win-meta hide-sm">{price(r.phoenix.mark)} · OI {usd(r.phoenix.oiUsd)} · {r.venueCount} venues</span>
                </div>
                {WIN_METRICS.map((m) => (
                  <div key={m.id} className="win-cell"><span className="win-lbl">{m.short}</span><Badge r={r.ranks[m.id]} leader={r.leaders[m.id]} /></div>
                ))}
                <a className="win-trade" href={`https://www.phoenix.trade/${encodeURIComponent(r.symbol)}`} target="_blank" rel="noopener noreferrer">Trade ↗</a>
              </div>
            ))}
          </div>
        )}
        {data && rows.length ? <Pager page={p} pages={pages} total={rows.length} onPage={setPage} unit="markets" /> : null}
      </Panel>

      <Panel snapshot={false} title="How to read this" pad>
        <div className="how">
          <p><b>Funding, longs and shorts.</b> Funding is what one side pays the other to hold a position. Rates are converted to a yearly figure so hourly and 8-hourly venues compare fairly. For longs, a lower rate is better, so #1 is the lowest. For shorts, a higher rate is better, so #1 is the highest. Markets with under $10k open interest are left out of the funding ranks.</p>
          <p><b>Spread.</b> The gap between the best buy and sell price in the order book, in basis points (1 bp = 0.01%). It needs a live order book from every venue, so it is measured on the {data?.spreadMarkets.length || 12} busiest markets and updated every few minutes. Other markets show a dash.</p>
          <p><b>Open interest and volume.</b> Larger is better. Open-interest ranks leave out venues that don’t publish open interest for every market in one call (Binance and Aster), so they cover the other venues only. Volume is the last 24 hours in US dollars.</p>
          <p><b>“Near the top”</b> means second or third. Use “#1 only” to see where Phoenix leads outright. Click a market to open it in the compare page, or Trade to open it on Phoenix. <Tip text="All figures come from each venue’s public API and refresh about once a minute." /></p>
        </div>
      </Panel>
    </>
  );
}
