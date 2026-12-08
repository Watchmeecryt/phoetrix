'use client';
import { useMemo, useState } from 'react';
import { TSChart, CatBars } from '@/components/Chart';
import { Chips, Empty, Kpi, Pager, Panel, Seg, Skeleton, paginate } from '@/components/ui';
import { useApi } from '@/components/useApi';
import { fmtSharePct, num, usd } from '@/lib/fmt';

const fmtD = (t: number) => new Date(t).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: '2-digit' });
const fmtM = (m: string) => new Date(m + '-01T00:00:00Z').toLocaleDateString('en-GB', { month: 'short', year: 'numeric', timeZone: 'UTC' });
type Venue = { id: string; name: string; group?: string };
type ShareResp = {
  volume: { venues: Venue[]; rows: Record<string, number>[]; source: string } | null;
  oi: { venues: Venue[]; rows: Record<string, number>[]; source: string } | null;
};

function ShareChart({ rows, venues, extra, height = 280 }: { rows: Record<string, number>[]; venues: Venue[]; extra?: { key: string; name: string }; height?: number }) {
  const all = [...(extra ? [extra] : []), ...venues.map((v) => ({ key: v.id, name: v.name }))];
  const [on, setOn] = useState<string[]>(all.map((a) => a.key));
  const toggle = (k: string) => setOn((c) => (c.includes(k) ? (c.length > 1 ? c.filter((x) => x !== k) : c) : [...c, k]));
  if (!rows.length) return <Empty>No history available right now.</Empty>;
  return (
    <>
      <Chips className="chips-compact" value={on} onToggle={toggle} options={all.map((a) => ({ v: a.key, l: a.name }))} />
      <TSChart data={rows} series={all.filter((a) => on.includes(a.key)).map((a) => ({ key: a.key, name: a.name, kind: 'line' as const }))} height={height} fmtY={(v) => fmtSharePct(v, 2)} fmtX={fmtD} zero brush legend />
    </>
  );
}

/** Market share over time vs other perp DEXs and the big centralized exchanges (Phoenix share page). */
export function VenueSharePanels() {
  const { data, error } = useApi<ShareResp>('/api/growth?part=share', { every: 600000, retry: true });
  const vol = data?.volume; const oi = data?.oi;
  const last = vol?.rows[vol.rows.length - 1]; const lastOi = oi?.rows[oi.rows.length - 1];
  const dex = vol?.venues.filter((v) => v.group === 'dex') ?? []; const cex = vol?.venues.filter((v) => v.group === 'cex') ?? [];
  const loading = !data ? (error ? <div className="empty">{error}</div> : <Skeleton rows={6} />) : null;
  return (
    <>
      <div className="grid g-kpi">
        <Kpi label="Weekly volume vs perp DEXs" tip="Phoenix’s volume over the last 7 days as a share of Phoenix plus Hyperliquid, Aster, Lighter and Variational combined." value={fmtSharePct(last?.dexCombined, 2)} sub={last ? `week to ${fmtD(last.t)}` : '—'} />
        <Kpi label="Weekly volume vs Binance" tip="Phoenix’s 7-day volume as a percentage of Binance futures’ 7-day volume." value={fmtSharePct(last?.binance, 3)} sub="7 days" />
        <Kpi label="Open interest vs perp DEXs" tip="Phoenix’s open interest as a share of Phoenix plus Hyperliquid, Aster, Lighter, Variational and Jupiter Perps, per DefiLlama." value={fmtSharePct(lastOi?.combined, 2)} sub={lastOi ? fmtD(lastOi.t) : '—'} />
      </div>
      <Panel title="Weekly volume vs perp DEXs" expandable note="Phoenix as % of each venue · trailing 7 days"
        tip="Each line is Phoenix’s volume over the last 7 days divided by that venue’s volume over the same days. “All combined” is Phoenix’s share of the total of Phoenix and these venues. Other venues’ volume is CoinGecko’s daily exchange volume." pad>
        {loading ?? (vol ? <ShareChart rows={vol.rows} venues={dex} extra={{ key: 'dexCombined', name: 'All combined' }} /> : <Empty>Venue volume history is not available right now.</Empty>)}
      </Panel>
      <Panel title="Weekly volume vs Binance, OKX and Bybit" expandable note="Phoenix as % of each exchange · trailing 7 days"
        tip="Phoenix’s volume over the last 7 days as a percentage of each exchange’s futures volume over the same days, from CoinGecko’s daily exchange volume." pad>
        {loading ?? (vol ? <ShareChart rows={vol.rows} venues={cex} height={240} /> : <Empty>Exchange volume history is not available right now.</Empty>)}
      </Panel>
      <Panel title="Open interest vs perp DEXs" expandable note={oi?.rows.length ? `daily since ${fmtD(oi.rows[0].t)}` : undefined}
        tip="Phoenix’s open interest as a percentage of each venue’s at the end of each day, using the figures each venue reports to DefiLlama. “All combined” is Phoenix’s share of the total. DefiLlama tracks Phoenix from 28 Mar 2026." pad>
        {loading ?? (oi ? <ShareChart rows={oi.rows} venues={oi.venues} extra={{ key: 'combined', name: 'All combined' }} /> : <Empty>Open interest history is not available right now.</Empty>)}
      </Panel>
    </>
  );
}

type MktResp = { top10: { t: number; share: number; markets: number }[]; volOi: { t: number; ratio: number }[]; listing: { month: string; listed: string[]; removed: string[] }[]; liveMarkets: number };

/** Market extras for the Perp markets page. */
export function MarketExtras() {
  const { data, error } = useApi<MktResp>('/api/growth?part=markets', { every: 600000, retry: true });
  const [page, setPage] = useState(1);
  if (!data) return <Panel title="Market concentration">{error ? <div className="empty">{error}</div> : <Skeleton rows={6} />}</Panel>;
  const pg = paginate(data.listing, page, 8);
  const lim = (xs: string[]) => (xs.length ? <span className="trunc" title={xs.join(', ')}>{xs.length} · {xs.slice(0, 6).join(', ')}{xs.length > 6 ? '…' : ''}</span> : <span className="muted">—</span>);
  return (
    <div className="grid g-2">
      <Panel title="Ten busiest markets’ share of volume" expandable tip="Each day, the volume of that day’s ten busiest Phoenix markets as a share of all Phoenix volume." pad>
        <TSChart data={data.top10.map((d) => ({ t: d.t, share: d.share }))} series={[{ key: 'share', name: 'Top 10 share', kind: 'line' }]} height={240} fmtY={(v) => `${v.toFixed(0)}%`} fmtX={fmtD} zero />
      </Panel>
      <Panel title="Volume to open interest" expandable tip="Average daily volume over the last 7 days divided by average open interest over the same days. Higher means positions turn over faster." pad>
        <TSChart data={data.volOi.map((d) => ({ t: d.t, ratio: d.ratio }))} series={[{ key: 'ratio', name: 'Volume ÷ open interest', kind: 'line' }]} height={240} fmtY={(v) => `${v.toFixed(2)}×`} fmtX={fmtD} zero />
      </Panel>
      <Panel title="Markets listed and removed" className="span-2" tip="New markets by the month they first traded, and markets that stopped trading and are no longer listed, by their last month of trading." pad>
        <div className="tbl-wrap"><table className="tbl">
          <thead><tr><th>Month</th><th>Listed</th><th>Removed</th></tr></thead>
          <tbody>{pg.rows.map((r) => <tr key={r.month}><td>{fmtM(r.month)}</td><td className="trunc-cell">{lim(r.listed)}</td><td className="trunc-cell">{lim(r.removed)}</td></tr>)}</tbody>
        </table></div>
        <Pager page={pg.page} pages={pg.pages} total={pg.total} onPage={setPage} unit="months" />
      </Panel>
    </div>
  );
}

type AccPoint = { t: number; top10: number; top100: number; top1000: number; total: number; holding: number; emptied: number; accounts: number; active30: number; vol30: number };
type AccResp = { now: AccPoint; history: AccPoint[] };
type DepResp = {
  indexed: number; total: number; updatedAt: number | null;
  months: { month: string; deposits: number; withdrawals: number; net: number; netNew: number; netReturning: number; firstFunded: number; depositors: number; withdrawers: number }[];
  cohorts: { month: string; accounts: number; active: number[] }[];
  daily: { t: number; deposits: number; withdrawals: number; net: number }[];
  last30: { deposits: number; withdrawals: number; net: number };
};

export function AccountsPanels() {
  const { data } = useApi<AccResp>('/api/growth?part=accounts', { every: 300000, retry: true });
  const n = data?.now;
  const share = (v?: number) => (n && v != null && n.total > 0 ? fmtSharePct((v / n.total) * 100, 1) : '—');
  const hist = (data?.history ?? []).map((p) => ({ t: p.t, top10: (p.top10 / p.total) * 100, top100: (p.top100 / p.total) * 100, top1000: (p.top1000 / p.total) * 100 }));
  const vpa = (data?.history ?? []).filter((p) => p.active30 > 0).map((p) => ({ t: p.t, v: p.vol30 / p.active30 }));
  return (
    <>
      <div className="grid g-kpi">
        <Kpi label="Largest 10 accounts" tip="Share of all account value on the Phoenix leaderboard held by the 10 largest accounts. Account value includes open profit and loss." value={share(n?.top10)} sub={n ? usd(n.top10) : '…'} />
        <Kpi label="Largest 100 accounts" tip="Share of leaderboard account value held by the 100 largest accounts." value={share(n?.top100)} sub={n ? usd(n.top100) : '…'} />
        <Kpi label="Largest 1,000 accounts" tip="Share of leaderboard account value held by the 1,000 largest accounts." value={share(n?.top1000)} sub={n ? `of ${usd(n.total)} total` : '…'} />
        <Kpi label="Holding a balance" tip="Leaderboard accounts with at least $1 of account value now. Emptied accounts have traded before and now hold under $1." value={n ? num(n.holding, 0) : '…'} sub={n ? `${num(n.emptied, 0)} emptied` : ''} />
        <Kpi label="Volume per active account" tip="Phoenix volume over the last 30 days divided by the accounts that traded in those 30 days." value={n && n.active30 ? usd(n.vol30 / n.active30) : '…'} sub={n ? `${num(n.active30, 0)} active in 30 days` : ''} />
      </div>
      <div className="grid g-2">
        <Panel title="Account value held by the largest accounts" expandable note={hist.length ? `daily since ${fmtD(hist[0].t)}` : 'recording daily'}
          tip="Share of leaderboard account value held by the largest 10, 100 and 1,000 accounts, recorded once a day from the day recording started. Earlier days are not filled in." pad>
          {hist.length < 2 ? <div className="collect"><b>Recording once a day</b><p>Today’s split is in the cards above. The chart draws once a second day is recorded.</p></div>
            : <TSChart data={hist} series={[{ key: 'top10', name: 'Largest 10', kind: 'line' }, { key: 'top100', name: 'Largest 100', kind: 'line' }, { key: 'top1000', name: 'Largest 1,000', kind: 'line' }]} height={240} fmtY={(v) => `${v.toFixed(0)}%`} fmtX={fmtD} legend />}
        </Panel>
        <Panel title="Accounts by state" tip="Every account on the Phoenix leaderboard: holding at least $1 now, or emptied (traded before, under $1 now)." pad>
          {n ? <CatBars data={[{ name: 'Holding a balance', value: n.holding }, { name: 'Emptied', value: n.emptied }]} height={200} fmt={(v) => num(v, 0)} horizontal /> : <Skeleton rows={4} />}
          {vpa.length >= 2 ? <TSChart data={vpa} series={[{ key: 'v', name: 'Volume per active account (30 days)', kind: 'line' }]} height={160} fmtY={(v) => usd(v)} fmtX={fmtD} /> : null}
        </Panel>
      </div>
    </>
  );
}

export function DepositsPanels() {
  const { data, error } = useApi<DepResp>('/api/deposits', { every: 300000, retry: true });
  const months = data?.months ?? [];
  const [pick, setPick] = useState<string>('');
  const [split, setSplit] = useState<'flows' | 'cohort'>('flows');
  const [page, setPage] = useState(1);
  const sel = months.find((m) => m.month === pick) ?? months[months.length - 1];
  const bars = useMemo(() => months.map((m) => ({ t: Date.parse(m.month + '-01T00:00:00Z'), deposits: m.deposits, withdrawals: -m.withdrawals, net: m.net, netNew: m.netNew, netReturning: m.netReturning })), [months]);
  const cohorts = [...(data?.cohorts ?? [])].reverse();
  const pg = paginate(cohorts, page, 8);
  const maxK = Math.min(12, Math.max(0, ...pg.rows.map((c) => c.active.length)));
  if (!data) return <Panel title="Deposits and withdrawals">{error ? <div className="empty">{error}</div> : <Skeleton rows={8} />}</Panel>;
  if (!data.indexed) return <Panel title="Deposits and withdrawals"><div className="collect"><b>Indexing has started</b><p>Deposits and withdrawals appear here as accounts are indexed.</p></div></Panel>;
  const partial = data.indexed < data.total;
  const note = partial ? `indexing ${num(data.indexed, 0)} of ${num(data.total, 0)} accounts` : `${num(data.indexed, 0)} accounts`;
  return (
    <>
      {partial ? <p className="src-note">Indexing {num(data.indexed, 0)} of {num(data.total, 0)} leaderboard accounts, busiest first. Totals cover indexed accounts only and grow as indexing continues.</p> : null}
      <div className="grid g-kpi">
        <Kpi label="Net deposits · 30 days" tip="Deposits minus withdrawals over the last 30 days, across indexed accounts." value={<span className={data.last30.net >= 0 ? 'up' : 'down'}>{usd(data.last30.net)}</span>} sub={`${usd(data.last30.deposits)} in · ${usd(data.last30.withdrawals)} out`} />
        <Kpi label={sel ? `Deposits · ${fmtM(sel.month)}` : 'Deposits'} value={sel ? usd(sel.deposits) : '—'} sub={sel ? `${num(sel.depositors, 0)} accounts` : ''} />
        <Kpi label={sel ? `Withdrawals · ${fmtM(sel.month)}` : 'Withdrawals'} value={sel ? usd(sel.withdrawals) : '—'} sub={sel ? `${num(sel.withdrawers, 0)} accounts` : ''} />
        <Kpi label={sel ? `Net · ${fmtM(sel.month)}` : 'Net'} tip="Net from accounts first funded that month (new) and from accounts funded earlier (returning)." value={sel ? <span className={sel.net >= 0 ? 'up' : 'down'}>{usd(sel.net)}</span> : '—'} sub={sel ? `new ${usd(sel.netNew)} · returning ${usd(sel.netReturning)}` : ''} />
      </div>
      <Panel title="Deposits and withdrawals by month" expandable note={note}
        tip="USDC and other collateral deposited to and withdrawn from Phoenix accounts each month, from Phoenix’s public per-account collateral history. Moves between an account’s own subaccounts are not counted. New accounts are those first funded that month."
        right={<Seg label="Split" value={split} onChange={setSplit} options={[{ v: 'flows', l: 'In and out' }, { v: 'cohort', l: 'New vs returning' }]} />} pad>
        <div className="row-gap"><label className="muted">Month for the cards above: <select className="sel" value={sel?.month ?? ''} onChange={(e) => setPick(e.target.value)}>{[...months].reverse().map((m) => <option key={m.month} value={m.month}>{fmtM(m.month)}</option>)}</select></label></div>
        <TSChart data={bars} height={280} fmtY={(v) => usd(v)} fmtX={(t) => fmtM(new Date(t).toISOString().slice(0, 7))} legend
          series={split === 'flows' ? [{ key: 'deposits', name: 'Deposits', kind: 'bar' }, { key: 'withdrawals', name: 'Withdrawals', kind: 'bar' }, { key: 'net', name: 'Net', kind: 'line' }]
            : [{ key: 'netNew', name: 'Net from new accounts', kind: 'bar' }, { key: 'netReturning', name: 'Net from returning accounts', kind: 'bar' }]} />
      </Panel>
      <div className="grid g-2">
        <Panel title="Accounts first funded" expandable note={note} tip="Accounts making their first deposit each month." pad>
          <CatBars data={months.map((m) => ({ name: fmtM(m.month), value: m.firstFunded }))} height={240} fmt={(v) => num(v, 0)} />
        </Panel>
        <Panel title="Daily net deposits · last 60 days" expandable note={note} tip="Deposits minus withdrawals per day, across indexed accounts." pad>
          <TSChart data={data.daily.map((d) => ({ t: d.t, net: d.net }))} series={[{ key: 'net', name: 'Net deposits', kind: 'bar' }]} height={240} fmtY={(v) => usd(v)} fmtX={fmtD} />
        </Panel>
      </div>
      <Panel title="Accounts still active, by month first funded" note={note} tip="Of the accounts first funded in each month, the share with any collateral movement (deposit, withdrawal, trade settlement or transfer) in each later month. Month 0 is the month they were first funded." pad>
        <div className="tbl-wrap"><table className="tbl">
          <thead><tr><th>First funded</th><th className="r">Accounts</th>{Array.from({ length: maxK }, (_, k) => <th key={k} className="r">M{k}</th>)}</tr></thead>
          <tbody>{pg.rows.map((c) => <tr key={c.month}><td>{fmtM(c.month)}</td><td className="r">{num(c.accounts, 0)}</td>{Array.from({ length: maxK }, (_, k) => {
            const v = c.active[k];
            return <td key={k} className="r" style={v != null ? { background: `color-mix(in srgb, var(--primary) ${Math.round(v * 0.6)}%, transparent)` } : undefined}>{v != null ? `${v.toFixed(0)}%` : ''}</td>;
          })}</tr>)}</tbody>
        </table></div>
        <Pager page={pg.page} pages={pg.pages} total={pg.total} onPage={setPage} unit="months" />
      </Panel>
    </>
  );
}
