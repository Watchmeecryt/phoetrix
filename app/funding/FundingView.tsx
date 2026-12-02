'use client';
import { useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useMemo, useState } from 'react';
import { Bubbles, CatBars, PALETTE, TSChart, UP, DOWN } from '@/components/Chart';
import { FundingCountdown, FundingDetail, rwaTag } from '@/components/FundingDetail';
import { Chips, Empty, Kpi, Pager, Panel, Seg, Skeleton, SortTh, Sym, inRange, paginate, type Range, clampRange, historyStartOf } from '@/components/ui';
import { useApi } from '@/components/useApi';
import { day, pct, usd } from '@/lib/fmt';
import type { MarketRow } from '@/lib/types';

const hourUtc = (t: number) => new Date(t).toLocaleString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'UTC' }) + ' UTC';

export type FundingRow = MarketRow & { avg24h: number | null; avg7d: number | null; historyFrom: number | null; historyTo: number | null };
type Key = 'symbol' | 'fundingHourly' | 'avg24h' | 'avg7d' | 'fundingApr' | 'nextFunding';
export type Cat = 'all' | 'crypto' | 'stocks' | 'fx' | 'other';
export const CATS: { v: Cat; l: string }[] = [
  { v: 'all', l: 'All' },
  { v: 'crypto', l: 'Crypto' },
  { v: 'stocks', l: 'Stocks / ETFs' },
  { v: 'fx', l: 'FX' },
  { v: 'other', l: 'Commodities / Other' },
];
const CRYPTO_SECTORS = new Set(['L1', 'DeFi', 'Meme', 'Solana', 'Crypto']);
export function inCat(m: { sector: string }, cat: Cat) {
  if (cat === 'all') return true;
  if (cat === 'crypto') return CRYPTO_SECTORS.has(m.sector);
  if (cat === 'stocks') return m.sector === 'Stocks' || m.sector === 'ETF';
  if (cat === 'fx') return m.sector === 'FX';
  return m.sector === 'Commodities' || (!CRYPTO_SECTORS.has(m.sector) && m.sector !== 'Stocks' && m.sector !== 'ETF' && m.sector !== 'FX');
}
const PICK_MAX = PALETTE.length; // 12 distinct line colours

export function FundingView({ initial }: { initial?: FundingRow[] | MarketRow[] }) {
  const sp = useSearchParams();
  const router = useRouter();
  const { data, error } = useApi<FundingRow[]>('/api/funding-board', { initial: initial as FundingRow[] | undefined, every: 10000 });
  const [who, setWho] = useState<'all' | 'longs' | 'shorts'>('all');
  const [asset, setAsset] = useState<Cat>('all');
  const [chipCat, setChipCat] = useState<Cat>('all');
  const [chipQ, setChipQ] = useState('');
  const [chipOpen, setChipOpen] = useState(false);
  const [limitHit, setLimitHit] = useState(false);
  const [sort, setSort] = useState<Key>('fundingApr');
  const [dir, setDir] = useState<1 | -1>(-1);
  const [page, setPage] = useState(1);
  const [mode, setMode] = useState<'apr' | 'hourly' | 'cum'>('apr');
  const [range, setRange] = useState<Range>('ALL');
  const [picked, setPicked] = useState<string[]>([]);
  const [focus, setFocus] = useState<string | null>(sp.get('m'));
  const listed = useMemo(() => (data ?? []).filter((m) => m.mark > 0), [data]);
  const live = useMemo(() => listed.filter((m) => m.oiUsd > 0), [listed]);
  useEffect(() => {
    if (picked.length || !listed.length) return;
    const m = sp.get('m');
    const top = [...listed].filter((x) => x.sector !== 'FX').sort((a, b) => b.volume24h - a.volume24h).slice(0, 4).map((x) => x.symbol);
    setPicked(m && !top.includes(m) ? [m, ...top.slice(0, 3)] : top);
    if (m) setFocus(m);
    else if (top[0]) setFocus(top[0]);
  }, [listed, picked.length, sp]);
  const { data: multi, error: mErr, loading: mLoad } = useApi<Record<string, { t: number; rate: number }[]>>(picked.length ? `/api/funding-multi?symbols=${picked.join(',')}` : null, { every: 300000, retry: true });
  const fundStart = historyStartOf(picked.flatMap((s) => multi?.[s] ?? []));
  const rangeC = clampRange(range, fundStart);
  const hist = useMemo(() => {
    const m = new Map<number, Record<string, number>>();
    const acc: Record<string, number> = {};
    for (const s of picked) for (const p of inRange(multi?.[s] ?? [], rangeC)) {
      const r = m.get(p.t) ?? { t: p.t };
      r[s] = mode === 'apr' ? p.rate * 24 * 365 : p.rate;
      m.set(p.t, r);
    }
    const rows = [...m.values()].sort((a, b) => a.t - b.t);
    if (mode === 'cum') return rows.map((r) => { const o: Record<string, number> = { t: r.t }; for (const s of picked) if (r[s] != null) o[s] = acc[s] = (acc[s] || 0) + r[s]; return o; });
    return rows;
  }, [multi, picked, rangeC, mode]);
  const histSpanDays = hist.length ? (hist[hist.length - 1].t - hist[0].t) / 86400000 : 0;
  const byCat = useMemo(() => listed.filter((m) => inCat(m, asset)), [listed, asset]);
  const rows = useMemo(() => {
    let r = byCat;
    if (who === 'longs') r = r.filter((m) => m.fundingApr > 0);
    if (who === 'shorts') r = r.filter((m) => m.fundingApr < 0);
    return [...r].sort((a, b) => {
      const x = a[sort] ?? 0, y = b[sort] ?? 0;
      return (typeof x === 'string' ? String(x).localeCompare(String(y)) : Number(x) - Number(y)) * dir;
    });
  }, [byCat, who, sort, dir]);
  const pg = paginate(rows, page, 8);
  const onSort = (k: Key) => { if (k === sort) setDir((d) => (d === -1 ? 1 : -1)); else { setSort(k); setDir(-1); } setPage(1); };
  const tryPick = (symbol: string, addToChart = true) => {
    setFocus(symbol);
    if (!addToChart) return;
    setPicked((c) => {
      if (c.includes(symbol)) return c;
      if (c.length >= PICK_MAX) { setLimitHit(true); return c; }
      setLimitHit(false);
      return [...c, symbol];
    });
  };
  const togglePick = (symbol: string) => {
    setFocus(symbol);
    setPicked((c) => {
      if (c.includes(symbol)) { setLimitHit(false); return c.filter((x) => x !== symbol); }
      if (c.length >= PICK_MAX) { setLimitHit(true); return c; }
      setLimitHit(false);
      return [...c, symbol];
    });
  };
  const pickTop8 = () => {
    const top = [...listed].filter((m) => inCat(m, chipCat)).sort((a, b) => b.volume24h - a.volume24h).slice(0, 8).map((m) => m.symbol);
    setPicked(top);
    setLimitHit(false);
    if (top[0]) setFocus(top[0]);
  };

  const q = chipQ.trim().toLowerCase();
  const chipPool = useMemo(() => {
    const inGroup = listed.filter((m) => inCat(m, chipCat)).sort((a, b) => b.volume24h - a.volume24h);
    const match = (m: FundingRow | MarketRow) => !q || `${m.symbol} ${m.name} ${m.sector}`.toLowerCase().includes(q);
    const pinned = picked.map((s) => listed.find((m) => m.symbol === s)).filter((m): m is FundingRow => !!m);
    const rest = inGroup.filter((m) => !picked.includes(m.symbol) && match(m));
    return { pinned, rest, total: inGroup.length };
  }, [listed, chipCat, picked, q]);

  if (!data) return <Panel title="Funding">{error ? <Empty>{error}</Empty> : <Skeleton rows={8} label="Loading funding across all markets…" />}</Panel>;
  const hi = [...live].sort((a, b) => b.fundingApr - a.fundingApr)[0];
  const lo = [...live].sort((a, b) => a.fundingApr - b.fundingApr)[0];
  const oiW = live.reduce((s, m) => s + m.oiUsd, 0) || 1;
  const avg = live.reduce((s, m) => s + m.fundingApr * m.oiUsd, 0) / oiW;
  const hourlyFlow = live.reduce((s, m) => s + (m.fundingHourly / 100) * m.oiUsd, 0);
  const next = live.find((m) => m.nextFunding)?.nextFunding ?? null;
  const signed = [...byCat].sort((a, b) => Math.abs(b.fundingApr) - Math.abs(a.fundingApr)).slice(0, 24).sort((a, b) => b.fundingApr - a.fundingApr);
  const ladder = [...listed].filter((m) => m.oiUsd > 10000).sort((a, b) => Math.abs(b.fundingApr) - Math.abs(a.fundingApr)).slice(0, 10);
  const fmtH = mode === 'apr' ? (v: number) => `${v.toFixed(1)}%` : mode === 'hourly' ? (v: number) => `${v.toFixed(4)}%` : (v: number) => `${v.toFixed(3)}%`;
  const focused = listed.find((m) => m.symbol === focus) ?? listed[0];
  const catLabel = CATS.find((c) => c.v === asset)?.l ?? 'All';

  return (
    <>
      <div className="hero"><div><h2>Funding and carry</h2><p>See the live 1-hour rate, how long until the next payment, and what a position would cost to hold — including stocks, ETFs, gold and oil. A positive rate means longs pay shorts; a negative rate means shorts pay longs. Know what you are paying before you size in.</p></div></div>
      <div className="grid g-kpi">
        <Kpi label="Highest yearly rate" tip="Market where longs pay the most, as a yearly rate." value={<span className="up">{pct(hi?.fundingApr, 1)}</span>} sub={hi ? `${hi.symbol} · longs pay` : ''} />
        <Kpi label="Lowest yearly rate" tip="Market where shorts pay the most, as a yearly rate." value={<span className="down">{pct(lo?.fundingApr, 1)}</span>} sub={lo ? `${lo.symbol} · shorts pay` : ''} />
        <Kpi label="Average, by OI" tip="Yearly funding averaged across markets, weighted by open interest." value={pct(avg, 1)} sub="weighted by position value" />
        <Kpi label="Paid per hour" tip="Funding changing hands each hour at current rates: rate × open interest, summed. Positive means longs pay overall." value={<span className={hourlyFlow >= 0 ? 'up' : 'down'}>{usd(Math.abs(hourlyFlow))}</span>} sub={hourlyFlow >= 0 ? 'net from longs to shorts' : 'net from shorts to longs'} />
        <Kpi label="Next payment" tip="Phoenix pays funding every hour. This is the time left until the next payment." value={<FundingCountdown to={next} compact />} sub="every hour, on the hour" />
        <Kpi label="Longs / shorts pay" tip="How many markets have longs paying versus shorts paying." value={<><span className="up">{live.filter((m) => m.fundingApr > 0).length}</span> / <span className="down">{live.filter((m) => m.fundingApr < 0).length}</span></>} sub="markets" />
      </div>

      <FundingDetail market={focused} note={focused ? <button type="button" className="btn" onClick={() => router.push(`/markets/${focused.symbol}`)}>Open {focused.symbol}</button> : null} />

      <Panel title="Funding history" expandable pad tip="Phoenix's hourly funding per market. Yearly = hourly × 24 × 365. Cumulative adds up every hourly payment over the range (what a long paid, as % of position). 24 hours, 7 days and 1 month use real payments from Phoenix; All is everything we have stored."
        toolbar={
          <>
            <Seg label="Units" value={mode} onChange={setMode} options={[{ v: 'apr', l: 'Yearly %' }, { v: 'hourly', l: 'Hourly %' }, { v: 'cum', l: 'Cumulative' }]} />
            <Seg label="Range" value={rangeC} onChange={setRange} options={[{ v: '1D', l: '24H' }, { v: '7D', l: '7D' }, { v: '30D', l: '1M' }, { v: 'ALL', l: 'All' }]} start={fundStart} />
          </>
        }>
        <div className="chip-picker">
          <div className="chip-picker-tools">
            <Seg label="Category" value={chipCat} onChange={setChipCat} options={CATS} />
            <input className="input" value={chipQ} onChange={(e) => setChipQ(e.target.value)} placeholder="Search markets" aria-label="Search markets" />
            <button type="button" className="btn" onClick={pickTop8}>Top 8 in this category</button>
            <span className="sp" />
            <span className="muted" style={{ fontSize: 12 }}>{picked.length} of {PICK_MAX} selected · {chipPool.total} in this category</span>
          </div>
          {limitHit || picked.length >= PICK_MAX ? <p className="chip-limit">You can chart up to {PICK_MAX} markets at a time. Remove one to add another.</p> : null}
          <div className={`chip-box ${chipOpen ? 'open' : ''}`}>
            {chipPool.pinned.length ? <Chips value={picked} onToggle={togglePick} options={chipPool.pinned.map((m) => ({ v: m.symbol, l: m.symbol, img: m.logo }))} /> : null}
            {chipPool.rest.length ? <Chips value={picked} onToggle={togglePick} options={chipPool.rest.map((m) => ({ v: m.symbol, l: m.symbol, img: m.logo }))} /> : null}
            {!chipPool.pinned.length && !chipPool.rest.length ? <p className="muted" style={{ margin: 0, fontSize: 12 }}>No markets match that search.</p> : null}
          </div>
          <div className="chip-meta">
            <button type="button" className="btn" onClick={() => setChipOpen((o) => !o)}>{chipOpen ? 'Show less' : 'Show all'}</button>
            {picked.length ? <button type="button" className="btn" onClick={() => { setPicked([]); setLimitHit(false); }}>Clear selection</button> : null}
          </div>
        </div>
        {range === '30D' && hist.length > 0 && histSpanDays < 25 ? <p className="muted" style={{ margin: '8px 0', fontSize: 12 }}>Loading older payments so the 1-month view can fill in…</p> : null}
        {picked.length ? <TSChart key={mode + range + picked.join()} data={hist} height={360}
          loading={!multi || mLoad ? (mErr ? 'Retrying funding history…' : 'Loading funding history…') : false}
          empty="Phoenix has no funding periods for these markets in this range."
          fmtX={range === '1D' ? hourUtc : day} fmtY={fmtH} zero brush
          series={picked.map((s, i) => ({ key: s, name: s, kind: 'line', color: PALETTE[i % PALETTE.length] }))} /> : <Empty>Pick markets above.</Empty>}
      </Panel>
      <div className="toolbar" style={{ margin: '0 0 -8px' }}>
        <Seg label="Category" value={asset} onChange={(v) => { setAsset(v); setPage(1); }} options={CATS} />
        <span className="muted" style={{ fontSize: 12 }}>{byCat.length} markets · {catLabel}</span>
      </div>
      <div className="grid g-2">
        <Panel title="Yearly funding by market" expandable pad tip="The markets with the strongest funding right now in this category, as yearly rates. Green: longs pay. Red: shorts pay.">
          {signed.length ? <CatBars height={320} fmt={(v) => `${v.toFixed(0)}%`} data={signed.map((m) => ({ name: m.symbol, value: m.fundingApr }))} colorBy={(r) => (Number(r.value) >= 0 ? UP : DOWN)} /> : <Empty>No markets in this category.</Empty>}
        </Panel>
        <Panel title="Funding pressure map" expandable pad tip="Each bubble is a market in this category: across = open interest (log scale), up = yearly funding, size = 24h volume. Top right: big markets with expensive longs.">
          {byCat.length ? <Bubbles height={320} xLabel="Open interest" yLabel="Yearly funding" fmtX={(v) => usd(v)} fmtY={(v) => `${v.toFixed(1)}%`}
            groups={[
              { name: 'Longs pay', color: UP, points: byCat.filter((m) => m.fundingApr >= 0).map((m) => ({ x: Math.max(1, m.oiUsd), y: m.fundingApr, z: m.volume24h, label: m.symbol })) },
              { name: 'Shorts pay', color: DOWN, points: byCat.filter((m) => m.fundingApr < 0).map((m) => ({ x: Math.max(1, m.oiUsd), y: m.fundingApr, z: m.volume24h, label: m.symbol })) },
            ]} /> : <Empty>No markets in this category.</Empty>}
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
      <Panel title="All markets" note="click a row to see its live rate and add it to the history chart" expandable
        toolbar={
          <>
            <Seg label="Category" value={asset} onChange={(v) => { setAsset(v); setPage(1); }} options={CATS} />
            <Seg label="Who pays" value={who} onChange={(v) => { setWho(v); setPage(1); }} options={[{ v: 'all', l: 'All' }, { v: 'longs', l: 'Longs pay' }, { v: 'shorts', l: 'Shorts pay' }]} />
          </>
        }>
        <div className="tbl-wrap">
          <table className="tbl slim">
            <thead>
              <tr>
                <SortTh k="symbol" label="Market" sort={sort} dir={dir} onSort={onSort} right={false} />
                <SortTh k="fundingHourly" label="1 hour" sort={sort} dir={dir} onSort={onSort} />
                <SortTh k="avg24h" label="24h avg" sort={sort} dir={dir} onSort={onSort} className="hide-sm" />
                <SortTh k="avg7d" label="7d avg" sort={sort} dir={dir} onSort={onSort} className="hide-sm" />
                <SortTh k="fundingApr" label="Yearly" sort={sort} dir={dir} onSort={onSort} />
                <SortTh k="nextFunding" label="Next payment" sort={sort} dir={dir} onSort={onSort} className="hide-sm" />
              </tr>
            </thead>
            <tbody>
              {pg.rows.map((m) => {
                const tag = rwaTag(m);
                return (
                  <tr key={m.symbol} className={`click ${focus === m.symbol ? 'me' : ''}`} onClick={() => tryPick(m.symbol)}>
                    <td>
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                        <Sym symbol={m.symbol} logo={m.logo} name={m.name} />
                        {tag ? <span className="tag rwa">{tag}</span> : null}
                      </span>
                    </td>
                    <td className={`r num ${m.fundingHourly >= 0 ? 'up' : 'down'}`}>{pct(m.fundingHourly, 5)}</td>
                    <td className={`r num hide-sm ${((m.avg24h ?? 0) >= 0) ? 'up' : 'down'}`}>{m.avg24h == null ? '—' : pct(m.avg24h, 5)}</td>
                    <td className={`r num hide-sm ${((m.avg7d ?? 0) >= 0) ? 'up' : 'down'}`}>{m.avg7d == null ? '—' : pct(m.avg7d, 5)}</td>
                    <td className={`r num ${m.fundingApr >= 0 ? 'up' : 'down'}`}>{pct(m.fundingApr, 1)}</td>
                    <td className="r num hide-sm"><FundingCountdown to={m.nextFunding} compact /></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {!pg.total ? <Empty>No markets match that filter.</Empty> : null}
        <Pager page={pg.page} pages={pg.pages} total={pg.total} onPage={setPage} unit="markets" />
      </Panel>
    </>
  );
}
