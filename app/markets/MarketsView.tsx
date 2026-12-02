'use client';
import { useRouter } from 'next/navigation';
import { useMemo, useState } from 'react';
import { Pager, Panel, Seg, Skeleton, SortTh, Sym, paginate, Empty } from '@/components/ui';
import { useApi } from '@/components/useApi';
import { pct, price, usd } from '@/lib/fmt';
import type { MarketRow } from '@/lib/types';

type Key = 'symbol' | 'mark' | 'change24h' | 'volume24h' | 'oiUsd' | 'funding8h' | 'fundingApr' | 'maxLeverage';
const CLASS_LABEL: Record<string, string> = { all: 'All', crypto: 'Crypto', equities: 'Stocks', commodities: 'Commodities', other: 'FX & other' };

export function MarketsView({ initial }: { initial?: MarketRow[] }) {
  const router = useRouter();
  const { data, error } = useApi<MarketRow[]>('/api/markets', { initial, every: 5000 });
  const [q, setQ] = useState('');
  const [cls, setCls] = useState('all');
  const [sort, setSort] = useState<Key>('volume24h');
  const [dir, setDir] = useState<1 | -1>(-1);
  const [page, setPage] = useState(1);

  const rows = useMemo(() => {
    let r = data ?? [];
    if (cls !== 'all') r = r.filter((m) => m.assetClass === cls);
    if (q) r = r.filter((m) => (m.symbol + ' ' + m.name).toLowerCase().includes(q.toLowerCase()));
    return [...r].sort((a, b) => {
      const x = a[sort], y = b[sort];
      return (typeof x === 'string' ? String(x).localeCompare(String(y)) : (x as number) - (y as number)) * dir;
    });
  }, [data, q, cls, sort, dir]);
  const pg = paginate(rows, page, 8);
  const onSort = (k: Key) => {
    if (k === sort) setDir((d) => (d === -1 ? 1 : -1));
    else { setSort(k); setDir(k === 'symbol' ? 1 : -1); }
    setPage(1);
  };
  const totals = useMemo(() => {
    const r = data ?? [];
    const cls2: Record<string, number> = {};
    for (const m of r) cls2[m.assetClass] = (cls2[m.assetClass] ?? 0) + m.volume24h;
    return cls2;
  }, [data]);
  const allVol = Object.values(totals).reduce((a, b) => a + b, 0) || 1;

  if (!data) return <Panel title="Markets">{error ? <Empty>{error}</Empty> : <Skeleton rows={8} />}</Panel>;
  return (
    <>
      <div className="hero">
        <div>
          <h2>Markets</h2>
          <p>Every Phoenix perp in one screener. Sort by volume, open interest or funding, and open any market for its live trades and order book.</p>
        </div>
      </div>
      <div className="grid g-kpi">
        {(['crypto', 'equities', 'commodities', 'other'] as const).map((c) => (
          <div key={c} className="kpi">
            <div className="l">{CLASS_LABEL[c]} · 24h volume</div>
            <div className="v">{usd(totals[c] ?? 0)}</div>
            <div className="s">{(((totals[c] ?? 0) / allVol) * 100).toFixed(1)}% of all trading</div>
          </div>
        ))}
        <div className="kpi">
          <div className="l">Markets listed</div>
          <div className="v">{data.length}</div>
          <div className="s">{data.filter((m) => m.status === 'active').length} trading now</div>
        </div>
      </div>
      <Panel
        title="All markets"
        note={`${rows.length} shown`}
        right={
          <>
            <Seg label="Asset class" value={cls} onChange={(v) => { setCls(v); setPage(1); }} options={Object.entries(CLASS_LABEL).map(([v, l]) => ({ v, l }))} />
            <input className="input" placeholder="Search market" value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} aria-label="Search market" />
          </>
        }
      >
        <div className="tbl-wrap">
          <table className="tbl">
            <thead>
              <tr>
                <SortTh k="symbol" label="Market" sort={sort} dir={dir} onSort={onSort} right={false} />
                <SortTh k="mark" label="Price" sort={sort} dir={dir} onSort={onSort} />
                <SortTh k="change24h" label="24h" sort={sort} dir={dir} onSort={onSort} />
                <SortTh k="volume24h" label="24h volume" sort={sort} dir={dir} onSort={onSort} />
                <SortTh k="oiUsd" label="Open interest" sort={sort} dir={dir} onSort={onSort} className="hide-sm" />
                <SortTh k="funding8h" label="Funding 8h" sort={sort} dir={dir} onSort={onSort} className="hide-sm" />
                <SortTh k="fundingApr" label="Funding / yr" sort={sort} dir={dir} onSort={onSort} className="hide-sm" />
                <SortTh k="maxLeverage" label="Max lev." sort={sort} dir={dir} onSort={onSort} className="hide-sm" />
              </tr>
            </thead>
            <tbody>
              {pg.rows.map((m) => (
                <tr key={m.symbol} className="click" onClick={() => router.push(`/live/${m.symbol}`)}>
                  <td><Sym symbol={m.symbol} logo={m.logo} name={m.name} href={`/live/${m.symbol}`} /></td>
                  <td className="r num">{price(m.mark)}</td>
                  <td className={`r num ${m.change24h >= 0 ? 'up' : 'down'}`}>{pct(m.change24h)}</td>
                  <td className="r num">{usd(m.volume24h)}</td>
                  <td className="r num hide-sm">{usd(m.oiUsd)}</td>
                  <td className={`r num hide-sm ${m.funding8h >= 0 ? 'up' : 'down'}`}>{pct(m.funding8h, 4)}</td>
                  <td className={`r num hide-sm ${m.fundingApr >= 0 ? 'up' : 'down'}`}>{pct(m.fundingApr, 1)}</td>
                  <td className="r num hide-sm">{m.maxLeverage ? `${m.maxLeverage}×` : '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {!rows.length ? <Empty>No market matches that search.</Empty> : null}
        </div>
        <Pager page={pg.page} pages={pg.pages} total={pg.total} onPage={setPage} unit="markets" />
      </Panel>
    </>
  );
}
