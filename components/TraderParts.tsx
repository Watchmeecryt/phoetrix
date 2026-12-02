'use client';
import { useState } from 'react';
import { TSChart } from './Chart';
import { Empty, Kpi, Pager, Panel, Seg, Tip, paginate } from './ui';
import { dateTime, day, explorerTx, num, pct, price, signedUsd, usd } from '@/lib/fmt';

export type Trader = {
  found: true;
  address: string;
  resolution: string;
  collateral: number;
  subaccounts: number;
  activeSubaccounts: number;
  pnlParts: { t: number; realized: number; unrealized: number }[];
  wallet: { headline: number; realized: number; unrealized: number; started: number | null; pct: number | null } | null;
  pnlError: string | null;
  missing?: string[];
  equity: number;
  upnl: number;
  exposure: number;
  deposited: number | null;
  withdrawn: number | null;
  leader: { rank: number; value: number; pnl: Record<string, number>; roi: Record<string, number>; vol: Record<string, number> } | null;
  risk: { tier: string; state: string; maintenance: number; initial: number; leverage: number | null; bufferUsed: number | null; nearest: number | null };
  positions: { symbol: string; side: 'long' | 'short'; size: number; entry: number; mark: number; notional: number; upnl: number; sub: number; liq: number | null; distance: number | null; leverage: number }[];
  pnlSeries: { t: number; v: number }[];
  trades: { symbol: string; side: string; size: number; price: number; pnl: number; fee: number; role: string; time: string; sig: string }[];
  funding: { symbol: string; amount: number; rate: number; side: string; time: string }[];
  liquidations: { symbol: string; time: string; size: number; price: number; sig: string }[];
  history: { symbol: string; side: string; closedAt: string; entry: number; exit: number; size: number; net: number }[];
} | { found: false; address: string };

const TIER: Record<string, { label: string; tone: string }> = {
  safe: { label: 'Safe', tone: 'up' },
  atRisk: { label: 'At risk', tone: 'down' },
  cancellable: { label: 'Orders can be cancelled', tone: 'down' },
  liquidatable: { label: 'Can be liquidated', tone: 'down' },
  backstopLiquidatable: { label: 'Backstop liquidation', tone: 'down' },
  highRisk: { label: 'High risk', tone: 'down' },
};
export const tierLabel = (t: string) => TIER[t] ?? { label: t, tone: 'muted' };

export function RiskCard({ t }: { t: Extract<Trader, { found: true }> }) {
  const r = t.risk;
  const tl = tierLabel(r.tier);
  const used = r.bufferUsed ?? 0;
  return (
    <Panel title="Account risk" tip="From Phoenix's own margin numbers for this account. Liquidation starts when the account's collateral falls to its maintenance margin." pad>
      <div className="grid g-kpi" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 10 }}>
        <Kpi label="Health" tip="Phoenix's risk tier for this account." value={<span className={tl.tone}>{tl.label}</span>} />
        <Kpi label="Leverage" tip="Total position value divided by the account's collateral." value={r.leverage != null ? `${r.leverage.toFixed(2)}×` : '—'} />
        <Kpi label="Buffer used" tip="Maintenance margin as a share of collateral. At 100% the account can be liquidated." value={r.bufferUsed != null ? pct(used, 1, false) : '—'} sub={<span className="bar-track" style={{ display: 'block', marginTop: 6 }}><span className="bar-fill" style={{ display: 'block', width: `${Math.min(100, used)}%`, background: used > 80 ? 'var(--down)' : used > 50 ? '#f59e0b' : 'var(--up)' }} /></span>} />
        <Kpi label="Closest to liquidation" tip="How far the price must move against the riskiest position before Phoenix liquidates it." value={r.nearest != null ? pct(r.nearest, 1, false) : '—'} sub="price move left" />
        <Kpi label="Maintenance margin" tip="The minimum collateral Phoenix requires to keep these positions open." value={usd(r.maintenance)} />
      </div>
    </Panel>
  );
}

export const RES = [
  { v: '5m', l: '5m' },
  { v: '15m', l: '15m' },
  { v: '1h', l: '1h' },
  { v: '4h', l: '4h' },
  { v: '1d', l: '1d' },
] as const;
export type Res = (typeof RES)[number]['v'];
const fmtRes = (res: string) => (t: number) =>
  res === '1d' ? day(t) : new Date(t).toLocaleString('en-GB', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'UTC' });

/** PnL over time for one or more traders: total, realised and open parts, cumulative or per bucket, with zoom. */
export function PnlPanel({ traders, title = 'Profit and loss', res, onRes }: {
  traders: { name: string; color: string; parts: { t: number; realized: number; unrealized: number }[] }[];
  title?: string;
  res: Res;
  onRes: (r: Res) => void;
}) {
  const single = traders.length === 1;
  const [view, setView] = useState<'total' | 'realized' | 'unrealized' | 'split'>(single ? 'split' : 'total');
  const [mode, setMode] = useState<'cum' | 'bucket'>('cum');
  const keyOf = (i: number, k: string) => `${k}${i}`;
  const map = new Map<number, Record<string, number>>();
  traders.forEach((tr, i) => {
    let prev: { realized: number; unrealized: number } | null = null;
    for (const p of tr.parts) {
      const r = map.get(p.t) ?? { t: p.t };
      const tot = p.realized + p.unrealized;
      const val = (k: 'total' | 'realized' | 'unrealized') => {
        const cur = k === 'total' ? tot : p[k];
        if (mode === 'cum') return cur;
        if (!prev) return 0;
        const pv = k === 'total' ? prev.realized + prev.unrealized : prev[k];
        return cur - pv;
      };
      r[keyOf(i, 'total')] = val('total');
      r[keyOf(i, 'realized')] = val('realized');
      r[keyOf(i, 'unrealized')] = val('unrealized');
      map.set(p.t, r);
      prev = p;
    }
  });
  const data = [...map.values()].sort((a, b) => a.t - b.t);
  const kind = mode === 'bucket' ? ('bar' as const) : ('line' as const);
  const series = traders.flatMap((tr, i) => {
    if (view === 'split')
      return [
        { key: keyOf(i, 'total'), name: `${single ? 'Total' : tr.name + ' total'}`, color: tr.color, kind: single && mode === 'cum' ? ('area' as const) : kind },
        { key: keyOf(i, 'realized'), name: `${single ? '' : tr.name + ' '}Realised`, color: single ? '#60a5fa' : tr.color, kind: 'line' as const, dashed: !single },
        { key: keyOf(i, 'unrealized'), name: `${single ? '' : tr.name + ' '}Open`, color: single ? '#a78bfa' : tr.color, kind: 'line' as const, dashed: true },
      ];
    return [{ key: keyOf(i, view), name: tr.name, color: tr.color, kind: single && mode === 'cum' ? ('area' as const) : kind, signColor: single }];
  });
  return (
    <Panel
      title={title}
      expandable
      tip="From Phoenix's PnL history: realised is profit already booked, open is profit on positions still open, total is both. Per bucket shows the change in each period. Drag the bar under the chart to zoom."
      toolbar={
        <>
          <Seg label="Series" value={view} onChange={setView} options={[{ v: 'total', l: 'Total' }, { v: 'realized', l: 'Realised' }, { v: 'unrealized', l: 'Open' }, { v: 'split', l: 'All parts' }]} />
          <Seg label="Mode" value={mode} onChange={setMode} options={[{ v: 'cum', l: 'Cumulative' }, { v: 'bucket', l: 'Per bucket' }]} />
          <span className="sp" />
          <span className="muted" style={{ fontSize: 12 }}>PnL bucket</span>
          <Seg label="PnL bucket" value={res} onChange={onRes} options={RES.map((r) => ({ v: r.v, l: r.l }))} />
        </>
      }
      pad
    >
      <TSChart key={view + mode + res} data={data} series={series} zero height={320} fmtY={(v) => usd(v)} fmtX={fmtRes(res)} brush legend />
    </Panel>
  );
}

type Tab = 'positions' | 'trades' | 'funding' | 'closed' | 'liqs';
export function TraderTabs({ t }: { t: Extract<Trader, { found: true }> }) {
  const [tab, setTab] = useState<Tab>('positions');
  const [page, setPage] = useState(1);
  const go = (v: Tab) => { setTab(v); setPage(1); };
  const lists = { positions: t.positions, trades: t.trades, funding: t.funding, closed: t.history, liqs: t.liquidations };
  const pg = paginate<unknown>(lists[tab] as unknown[], page, 8);
  return (
    <Panel
      title="Activity"
      right={<Seg label="Section" value={tab} onChange={go} options={[{ v: 'positions', l: `Open (${t.positions.length})` }, { v: 'trades', l: 'Trades' }, { v: 'funding', l: 'Funding' }, { v: 'closed', l: 'Closed' }, { v: 'liqs', l: 'Liquidations' }]} />}
    >
      <div className="tbl-wrap fade" key={tab + page}>
        {tab === 'positions' ? (
          <table className="tbl">
            <thead><tr><th>Market</th><th>Side</th><th className="r">Size</th><th className="r hide-sm">Entry</th><th className="r hide-sm">Mark</th><th className="r">Value</th><th className="r">Open profit</th><th className="r hide-sm">Liquidation price<Tip text="Price at which Phoenix would liquidate this position, as reported by Phoenix." /></th><th className="r">Room left<Tip text="How far the price can move against this position before liquidation." /></th></tr></thead>
            <tbody>
              {(pg.rows as Extract<Trader, { found: true }>['positions']).map((p) => (
                <tr key={p.symbol + p.sub}>
                  <td className="sym">{p.symbol}{p.sub ? <small> · isolated</small> : null}</td>
                  <td><span className={`tag ${p.side === 'long' ? 'up' : 'down'}`}>{p.side === 'long' ? 'Long' : 'Short'}</span></td>
                  <td className="r num">{num(p.size, 4)}</td>
                  <td className="r num hide-sm">{price(p.entry)}</td>
                  <td className="r num hide-sm">{price(p.mark)}</td>
                  <td className="r num">{usd(p.notional)}</td>
                  <td className={`r num ${p.upnl >= 0 ? 'up' : 'down'}`}>{signedUsd(p.upnl)}</td>
                  <td className="r num hide-sm">{p.liq ? price(p.liq) : '—'}</td>
                  <td className={`r num ${p.distance != null && p.distance < 10 ? 'down' : ''}`}>{p.distance != null ? pct(p.distance, 1, false) : '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : tab === 'trades' ? (
          <table className="tbl">
            <thead><tr><th>Market</th><th>Side</th><th className="r">Size</th><th className="r">Price</th><th className="r hide-sm">Realised</th><th className="r hide-sm">Fee</th><th className="r">When</th></tr></thead>
            <tbody>
              {(pg.rows as Extract<Trader, { found: true }>['trades']).map((x, i) => (
                <tr key={x.sig + i}>
                  <td className="sym">{x.symbol}</td>
                  <td><span className={`tag ${x.side === 'buy' ? 'up' : 'down'}`}>{x.side === 'buy' ? 'Buy' : 'Sell'}</span></td>
                  <td className="r num">{num(x.size, 4)}</td>
                  <td className="r num">{price(x.price)}</td>
                  <td className={`r num hide-sm ${x.pnl > 0 ? 'up' : x.pnl < 0 ? 'down' : 'muted'}`}>{x.pnl ? signedUsd(x.pnl) : '—'}</td>
                  <td className="r num hide-sm">{usd(x.fee)}</td>
                  <td className="r num muted"><a href={explorerTx(x.sig)} target="_blank" rel="noreferrer">{dateTime(x.time)}</a></td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : tab === 'funding' ? (
          <table className="tbl">
            <thead><tr><th>Market</th><th>Side</th><th className="r">Paid / received</th><th className="r hide-sm">Rate</th><th className="r">When</th></tr></thead>
            <tbody>
              {(pg.rows as Extract<Trader, { found: true }>['funding']).map((f, i) => (
                <tr key={f.time + f.symbol + i}>
                  <td className="sym">{f.symbol}</td>
                  <td>{f.side}</td>
                  <td className={`r num ${f.amount >= 0 ? 'up' : 'down'}`}>{signedUsd(f.amount)}</td>
                  <td className="r num hide-sm">{pct(f.rate, 4)}</td>
                  <td className="r num muted">{dateTime(f.time)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : tab === 'closed' ? (
          <table className="tbl">
            <thead><tr><th>Market</th><th>Side</th><th className="r hide-sm">Entry</th><th className="r hide-sm">Exit</th><th className="r">Net result</th><th className="r">Closed</th></tr></thead>
            <tbody>
              {(pg.rows as Extract<Trader, { found: true }>['history']).map((h, i) => (
                <tr key={h.closedAt + h.symbol + i}>
                  <td className="sym">{h.symbol}</td>
                  <td><span className={`tag ${h.side === 'long' ? 'up' : 'down'}`}>{h.side}</span></td>
                  <td className="r num hide-sm">{price(h.entry)}</td>
                  <td className="r num hide-sm">{price(h.exit)}</td>
                  <td className={`r num ${h.net >= 0 ? 'up' : 'down'}`}>{signedUsd(h.net)}</td>
                  <td className="r num muted">{h.closedAt ? dateTime(h.closedAt) : '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <table className="tbl">
            <thead><tr><th>Market</th><th className="r">Size</th><th className="r">Price</th><th className="r">When</th></tr></thead>
            <tbody>
              {(pg.rows as Extract<Trader, { found: true }>['liquidations']).map((l, i) => (
                <tr key={l.sig + i}>
                  <td className="sym">{l.symbol}</td>
                  <td className="r num">{l.size ? num(l.size, 4) : '—'}</td>
                  <td className="r num">{price(l.price)}</td>
                  <td className="r num muted">{l.sig ? <a href={explorerTx(l.sig)} target="_blank" rel="noreferrer">{dateTime(l.time)}</a> : dateTime(l.time)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {!pg.total ? <Empty>{tab === 'positions' ? 'No open positions.' : tab === 'liqs' ? 'No liquidations on record.' : 'Nothing here yet.'}</Empty> : null}
      </div>
      <Pager page={pg.page} pages={pg.pages} total={pg.total} onPage={setPage} />
    </Panel>
  );
}
