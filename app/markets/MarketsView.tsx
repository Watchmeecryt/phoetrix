'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useState } from 'react';
import { CatBars, Donut, PALETTE, Spark, UP, DOWN } from '@/components/Chart';
import { CountUp } from '@/components/CountUp';
import { Chips, Empty, Kpi, Pager, Panel, Seg, Skeleton, SortTh, Sym, paginate } from '@/components/ui';
import { useApi } from '@/components/useApi';
import { MarketExtras } from '@/components/GrowthPanels';
import { pct, price, usd } from '@/lib/fmt';
import type { MarketRow } from '@/lib/types';

type Key = 'symbol' | 'mark' | 'change24h' | 'volume24h' | 'oiUsd' | 'funding8h' | 'fundingApr' | 'maxLeverage' | 'util' | 'sector';
export const RWA_SECTORS = ['Stocks', 'ETF', 'Commodities', 'FX'];
const SECTOR_COLOR: Record<string, string> = { L1: PALETTE[0], DeFi: PALETTE[1], Meme: PALETTE[3], Solana: PALETTE[5], Crypto: PALETTE[8], Stocks: PALETTE[2], ETF: PALETTE[6], Commodities: PALETTE[4], FX: PALETTE[7] };
export const sectorColor = (s: string) => SECTOR_COLOR[s] ?? PALETTE[9];

export function UtilBar({ v }: { v: number | null }) {
  if (v == null) return <span className="muted">—</span>;
  return (
    <span className="util">
      <span className="bar-track"><span className="bar-fill" style={{ display: 'block', width: `${Math.min(100, v)}%`, background: v > 80 ? 'var(--down)' : v > 50 ? '#f59e0b' : 'var(--primary)' }} /></span>
      <span className="num">{v.toFixed(0)}%</span>
    </span>
  );
}

export function MarketsView({ initial, scope = 'all' }: { initial?: MarketRow[]; scope?: 'all' | 'rwa' }) {
  const router = useRouter();
  const { data, error } = useApi<MarketRow[]>('/api/markets', { initial, every: 5000 });
  const [q, setQ] = useState('');
  const [sectors, setSectors] = useState<string[]>([]);
  const [sort, setSort] = useState<Key>('volume24h');
  const [dir, setDir] = useState<1 | -1>(-1);
  const [page, setPage] = useState(1);
  const [size, setSize] = useState<'15' | '30' | '100'>('15');
  const [split, setSplit] = useState<'oi' | 'vol'>('vol');
  const layoutKey = `phoetrix-markets-layout:${scope}`;
  const [layout, setLayout] = useState<'table' | 'cards'>('cards');
  const [layoutReady, setLayoutReady] = useState(false);
  useEffect(() => {
    try {
      const saved = localStorage.getItem(layoutKey);
      if (saved === 'table' || saved === 'cards') setLayout(saved);
    } catch { /* ignore */ }
    setLayoutReady(true);
  }, [layoutKey]);
  useEffect(() => {
    if (!layoutReady) return;
    try { localStorage.setItem(layoutKey, layout); } catch { /* ignore */ }
  }, [layout, layoutReady, layoutKey]);

  const base = useMemo(() => (data ?? []).filter((m) => scope === 'all' || RWA_SECTORS.includes(m.sector)), [data, scope]);
  const allSectors = useMemo(() => [...new Set(base.map((m) => m.sector))].sort(), [base]);
  const rows = useMemo(() => {
    let r = base;
    if (sectors.length) r = r.filter((m) => sectors.includes(m.sector));
    if (q) r = r.filter((m) => (m.symbol + ' ' + m.name).toLowerCase().includes(q.toLowerCase()));
    return [...r].sort((a, b) => {
      const x = a[sort] ?? -Infinity, y = b[sort] ?? -Infinity;
      return (typeof x === 'string' ? String(x).localeCompare(String(y)) : (x as number) - (y as number)) * dir;
    });
  }, [base, q, sectors, sort, dir]);
  const pg = paginate(rows, page, Number(size));
  const onSort = (k: Key) => {
    if (k === sort) setDir((d) => (d === -1 ? 1 : -1));
    else { setSort(k); setDir(k === 'symbol' || k === 'sector' ? 1 : -1); }
    setPage(1);
  };
  const bySector = useMemo(() => {
    const m = new Map<string, { name: string; vol: number; oi: number; n: number; chg: number }>();
    for (const r of base) {
      const s = m.get(r.sector) ?? { name: r.sector, vol: 0, oi: 0, n: 0, chg: 0 };
      s.vol += r.volume24h; s.oi += r.oiUsd; s.n++; s.chg += r.change24h;
      m.set(r.sector, s);
    }
    return [...m.values()].map((s) => ({ ...s, chg: s.chg / s.n })).sort((a, b) => b.vol - a.vol);
  }, [base]);

  if (!data) return <Panel title="Markets">{error ? <Empty>{error}</Empty> : <Skeleton rows={8} />}</Panel>;
  const vol = base.reduce((s, m) => s + m.volume24h, 0);
  const oi = base.reduce((s, m) => s + m.oiUsd, 0);
  const allVol = data.reduce((s, m) => s + m.volume24h, 0) || 1;
  const up = base.filter((m) => m.change24h > 0).length;
  const topOi = [...base].sort((a, b) => b.oiUsd - a.oiUsd).slice(0, 12);
  const avgUtil = base.filter((m) => m.util != null);
  return (
    <>
      <div className="hero">
        <div>
          <h2>{scope === 'rwa' ? 'Stocks, ETFs, commodities and FX' : 'Perp markets'}</h2>
          <p>{scope === 'rwa' ? 'Phoenix perps on real-world assets: equities, index ETFs, metals, energy and currencies, trading 24/7 on Solana.' : 'Every Phoenix perp in one screener: sector, price, volume, open interest, cap usage and funding. Click any market for its full page.'}</p>
        </div>
      </div>
      <div className="grid g-kpi">
        <Kpi label="Markets" tip="Markets listed in this view, and how many are trading." value={<CountUp value={base.length} format={(v) => String(Math.round(v))} />} sub={`${base.filter((m) => m.status === 'active').length} trading now`} />
        <Kpi label="24h volume" tip="Value traded in these markets in the last 24 hours." value={<CountUp value={vol} format={(v) => usd(v)} />} sub={scope === 'rwa' ? `${pct((vol / allVol) * 100, 1, false)} of all Phoenix volume` : `${bySector.length} sectors`} />
        <Kpi label="Open interest" tip="Value of open positions in these markets." value={<CountUp value={oi} format={(v) => usd(v)} />} />
        <Kpi label="Up / down 24h" tip="How many markets rose versus fell over 24 hours." value={<><span className="up">{up}</span> / <span className="down">{base.length - up}</span></>} />
        <Kpi label="Avg cap used" tip="Average share of each market's open-interest cap that's in use." value={avgUtil.length ? pct(avgUtil.reduce((s, m) => s + (m.util ?? 0), 0) / avgUtil.length, 1, false) : '—'} />
        {bySector.slice(0, 3).map((s) => (
          <Kpi key={s.name} label={`${s.name} · 24h`} tip={`Volume and average 24h move across ${s.name} markets.`} value={usd(s.vol)} sub={<><span className={s.chg >= 0 ? 'up' : 'down'}>{pct(s.chg, 2)}</span> avg · {s.n} markets</>} />
        ))}
      </div>

      <div className="grid g-3e">
        <Panel title={split === 'vol' ? 'Volume by sector' : 'Open interest by sector'} tip="How 24h volume or open interest splits across sectors, from Phoenix's market classifications." pad right={<Seg label="Metric" value={split} onChange={setSplit} options={[{ v: 'vol', l: 'Volume' }, { v: 'oi', l: 'OI' }]} />}>
          <Donut height={240} fmt={(v) => usd(v)} center={usd(split === 'vol' ? vol : oi)} sub={split === 'vol' ? '24h volume' : 'open interest'}
            data={bySector.map((s) => ({ name: s.name, value: split === 'vol' ? s.vol : s.oi, color: sectorColor(s.name) }))} />
        </Panel>
        <Panel title="Sector comparison" tip="24h volume and open interest per sector side by side." pad expandable>
          <CatBars height={280} fmt={(v) => usd(v)} data={bySector.map((s) => ({ name: s.name, vol: s.vol, oi: s.oi }))} series={[{ key: 'vol', name: '24h volume', color: PALETTE[0] }, { key: 'oi', name: 'Open interest', color: PALETTE[1] }]} />
        </Panel>
        <Panel title="Top open interest" tip="Markets with the most open position value." pad expandable>
          <CatBars horizontal height={300} fmt={(v) => usd(v)} data={topOi.map((m) => ({ name: m.symbol, value: m.oiUsd, sector: m.sector }))} colorBy={(r) => sectorColor(String(r.sector))} />
        </Panel>
      </div>

      <Panel
        title={scope === 'rwa' ? 'Real-world asset markets' : 'All markets'}
        note={`${rows.length} shown`}
        expandable
        toolbar={
          <>
            <Chips value={sectors} onToggle={(s) => { setSectors((c) => (c.includes(s) ? c.filter((x) => x !== s) : [...c, s])); setPage(1); }} options={allSectors.map((s) => ({ v: s, l: s, color: sectorColor(s) }))} />
            <span className="sp" />
            <input className="input" placeholder="Search market" value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} aria-label="Search market" />
            <Seg label="Layout" value={layout} onChange={setLayout} options={[{ v: 'table', l: 'Table' }, { v: 'cards', l: 'Cards' }]} />
            <Seg label="Rows" value={size} onChange={(v) => { setSize(v); setPage(1); }} options={[{ v: '15', l: '15' }, { v: '30', l: '30' }, { v: '100', l: 'All' }]} />
          </>
        }
      >
        {layout === 'table' ? (
          <div className="tbl-wrap">
            <table className="tbl">
              <thead>
                <tr>
                  <SortTh k="symbol" label="Market" sort={sort} dir={dir} onSort={onSort} right={false} />
                  <SortTh k="sector" label="Sector" sort={sort} dir={dir} onSort={onSort} right={false} className="hide-sm" />
                  <SortTh k="mark" label="Price" sort={sort} dir={dir} onSort={onSort} />
                  <SortTh k="change24h" label="24h" sort={sort} dir={dir} onSort={onSort} />
                  <th className="hide-sm">Last 24h</th>
                  <SortTh k="volume24h" label="24h volume" sort={sort} dir={dir} onSort={onSort} />
                  <SortTh k="oiUsd" label="Open interest" sort={sort} dir={dir} onSort={onSort} className="hide-sm" />
                  <SortTh k="util" label="Cap used" sort={sort} dir={dir} onSort={onSort} className="hide-sm" />
                  <SortTh k="fundingApr" label="Funding APR" sort={sort} dir={dir} onSort={onSort} className="hide-sm" />
                  <SortTh k="maxLeverage" label="Max lev" sort={sort} dir={dir} onSort={onSort} className="hide-sm" />
                </tr>
              </thead>
              <tbody>
                {pg.rows.map((m) => (
                  <tr key={m.symbol} className="click" onClick={() => router.push(`/markets/${m.symbol}`)}>
                    <td><Sym symbol={m.symbol} logo={m.logo} name={m.name} href={`/markets/${m.symbol}`} /></td>
                    <td className="hide-sm"><span className="tag" style={{ color: sectorColor(m.sector), borderColor: sectorColor(m.sector) }}>{m.sector}</span></td>
                    <td className="r num">{price(m.mark)}</td>
                    <td className={`r num ${m.change24h >= 0 ? 'up' : 'down'}`}>{pct(m.change24h)}</td>
                    <td className="hide-sm"><Spark values={m.spark} color={m.change24h >= 0 ? UP : DOWN} /></td>
                    <td className="r num">{usd(m.volume24h)}</td>
                    <td className="r num hide-sm">{usd(m.oiUsd)}</td>
                    <td className="r hide-sm"><UtilBar v={m.util} /></td>
                    <td className={`r num hide-sm ${m.fundingApr >= 0 ? 'up' : 'down'}`}>{pct(m.fundingApr, 1)}</td>
                    <td className="r num hide-sm">{m.maxLeverage}×</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!pg.total ? <Empty>No market matches.</Empty> : null}
          </div>
        ) : (
          <div className="cards">
            {pg.rows.map((m) => (
              <Link key={m.symbol} href={`/markets/${m.symbol}`} className="mcard">
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <Sym symbol={m.symbol} logo={m.logo} name={m.name} />
                  <span className="sp" style={{ flex: 1 }} />
                  <span className="tag" style={{ color: sectorColor(m.sector), borderColor: sectorColor(m.sector) }}>{m.sector}</span>
                </div>
                <div style={{ display: 'flex', alignItems: 'baseline', gap: 8 }}>
                  <b className="num" style={{ fontSize: 20 }}>{price(m.mark)}</b>
                  <span className={`num ${m.change24h >= 0 ? 'up' : 'down'}`}>{pct(m.change24h)}</span>
                </div>
                <Spark values={m.spark} w={230} h={36} color={m.change24h >= 0 ? UP : DOWN} />
                <div className="row">
                  <div><small>24h volume</small><span className="num">{usd(m.volume24h)}</span></div>
                  <div><small>Open interest</small><span className="num">{usd(m.oiUsd)}</span></div>
                  <div><small>Funding APR</small><span className={`num ${m.fundingApr >= 0 ? 'up' : 'down'}`}>{pct(m.fundingApr, 1)}</span></div>
                  <div><small>Cap used</small><UtilBar v={m.util} /></div>
                </div>
              </Link>
            ))}
          </div>
        )}
        <Pager page={pg.page} pages={pg.pages} total={pg.total} onPage={setPage} unit="markets" />
      </Panel>
      <MarketExtras />
    </>
  );
}
