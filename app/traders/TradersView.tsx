'use client';
import { Loader } from '@/components/Brand';
import Link from 'next/link';
import { useState } from 'react';
import { CatBars, Donut, PALETTE, UP, DOWN } from '@/components/Chart';
import { CountUp } from '@/components/CountUp';
import { Addr, Empty, Kpi, Panel, Seg, Skeleton } from '@/components/ui';
import { useApi } from '@/components/useApi';
import { ago, num, pct, short, signedUsd, usd } from '@/lib/fmt';
import { LeaderboardView } from '../leaderboard/LeaderboardView';

type Top = { user: string; value: number; equity: number };
type Acct = { user: string; equity: number; exposure: number; upnl: number; positions: number; long: number; short: number; lev: number; top: string | null; topSide: 'long' | 'short' | null };
type Resp = {
  stats: { at: string; accounts: number; equity: number; active1d: number; active7d: number; active30d: number; inProfit7d: number; inLoss7d: number; inProfitAll: number; inLossAll: number; volume7d: Top[]; pnl7d: Top[]; pnlAll: Top[]; value: Top[]; losers7d: Top[] };
  scan: { ready: false; progress: number; target: number } | { ready: true; at: string; scanned: number; openAccounts: number; longOi: number; shortOi: number; longPositions: number; shortPositions: number; lev: { bucket: string; long: number; short: number }[]; byExposure: Acct[]; byUpnl: Acct[] };
};

export function TradersView() {
  const { data, error } = useApi<Resp>('/api/traders', { every: 60000 });
  const [board, setBoard] = useState<'pnl7d' | 'pnlAll' | 'volume7d' | 'value' | 'losers7d'>('pnl7d');
  const [acct, setAcct] = useState<'byExposure' | 'byUpnl'>('byExposure');
  if (!data) return <Panel title="Traders">{error ? <Empty>{error}</Empty> : <Skeleton rows={8} />}</Panel>;
  const s = data.stats, sc = data.scan;
  const BL = { pnl7d: 'Profit · 7d', pnlAll: 'Profit · all time', volume7d: 'Volume · 7d', value: 'Account value', losers7d: 'Biggest losses · 7d' };
  const list = s[board];
  return (
    <>
      <div className="hero"><div><h2>Traders</h2><p>Everyone trading on Phoenix: how many are active, how many are winning, who leads on profit, volume and size, how leveraged open positions are, and the full leaderboard.</p></div></div>
      <div className="grid g-kpi">
        <Kpi label="Accounts" tip="Phoenix accounts on the public leaderboard." value={<CountUp value={s.accounts} format={(v) => num(Math.round(v), 0)} />} />
        <Kpi label="Active · 24h" tip="Accounts that traded in the last 24 hours." value={<CountUp value={s.active1d} format={(v) => num(Math.round(v), 0)} />} />
        <Kpi label="Active · 7d" tip="Accounts that traded in the last 7 days." value={<CountUp value={s.active7d} format={(v) => num(Math.round(v), 0)} />} />
        <Kpi label="Active · 30d" tip="Accounts that traded in the last 30 days." value={<CountUp value={s.active30d} format={(v) => num(Math.round(v), 0)} />} />
        <Kpi label="Winning this week" tip="Share of accounts active in the last 7 days that are in profit over those 7 days." value={pct((s.inProfit7d / Math.max(1, s.inProfit7d + s.inLoss7d)) * 100, 1, false)} sub={`${num(s.inProfit7d, 0)} of ${num(s.inProfit7d + s.inLoss7d, 0)}`} />
        <Kpi label="Account equity" tip="Sum of account values across all leaderboard accounts." value={usd(s.equity)} />
        <Kpi label="With open positions" tip="Accounts with open positions among the largest scanned." value={sc.ready ? num(sc.openAccounts, 0) : 'scanning…'} sub={sc.ready ? `of ${num(sc.scanned, 0)} scanned · ${ago(sc.at)}` : `${sc.progress}/${sc.target}`} />
      </div>
      <div className="grid g-3e">
        <Panel title="Activity funnel" tip="Accounts on the leaderboard and how many traded in each window." pad>
          <CatBars height={260} fmt={(v) => num(v, 0)} data={[{ name: 'All', value: s.accounts }, { name: '30d', value: s.active30d }, { name: '7d', value: s.active7d }, { name: '24h', value: s.active1d }]} colorBy={(_, i) => PALETTE[i]} />
        </Panel>
        <Panel title="Profitability" tip="Accounts in profit versus in loss, this week (active traders) and all time." pad>
          <Donut height={200} fmt={(v) => num(v, 0)} center={pct((s.inProfitAll / Math.max(1, s.inProfitAll + s.inLossAll)) * 100, 0, false)} sub="profitable all-time"
            data={[{ name: 'In profit all-time', value: s.inProfitAll, color: UP }, { name: 'In loss all-time', value: s.inLossAll, color: DOWN }]} />
          <div className="split" style={{ marginTop: 12 }} title="This week"><span style={{ width: `${(s.inProfit7d / Math.max(1, s.inProfit7d + s.inLoss7d)) * 100}%`, background: UP }} /><span style={{ flex: 1, background: DOWN }} /></div>
          <div className="muted" style={{ fontSize: 12, marginTop: 4 }}>This week: {num(s.inProfit7d, 0)} up · {num(s.inLoss7d, 0)} down</div>
        </Panel>
        <Panel title="Leverage by side" tip="Value of open positions at each leverage level, longs versus shorts, from the largest scanned accounts." pad>
          {sc.ready ? <CatBars height={260} fmt={(v) => usd(v)} data={sc.lev.map((l) => ({ name: l.bucket, long: l.long, short: l.short }))} series={[{ key: 'long', name: 'Long', color: UP }, { key: 'short', name: 'Short', color: DOWN }]} /> : <Loader label="Scanning the largest accounts…" height={300} />}
        </Panel>
      </div>
      <div className="grid g-2">
        <Panel title={`Leaders · ${BL[board]}`} expandable pad tip="Top 10 accounts on each measure from the Phoenix leaderboard. Click a bar's wallet below to open it."
          toolbar={<Seg label="Measure" value={board} onChange={setBoard} options={[{ v: 'pnl7d', l: '7d profit' }, { v: 'pnlAll', l: 'All-time' }, { v: 'volume7d', l: '7d volume' }, { v: 'value', l: 'Size' }, { v: 'losers7d', l: 'Losers' }]} />}>
          <CatBars horizontal height={320} fmt={(v) => usd(v)} data={list.map((x) => ({ name: short(x.user, 4, 4), value: x.value }))} colorBy={(r) => (Number(r.value) < 0 ? DOWN : board.startsWith('pnl') ? UP : PALETTE[0])} />
          <div className="chips" style={{ marginTop: 8 }}>
            {list.map((x, i) => <Link key={x.user} href={`/trader/${x.user}`} className="badge">#{i + 1} {short(x.user)}</Link>)}
          </div>
        </Panel>
        <Panel title={acct === 'byExposure' ? 'Biggest open books' : 'Most open profit'} expandable tip="Largest scanned accounts by open position value, or by unrealised profit right now."
          right={<Seg label="Sort" value={acct} onChange={setAcct} options={[{ v: 'byExposure', l: 'Size' }, { v: 'byUpnl', l: 'Open PnL' }]} />}>
          {sc.ready ? (
            <div className="tbl-wrap">
              <table className="tbl">
                <thead><tr><th>Trader</th><th className="r">Equity</th><th className="r">Positions</th><th className="r hide-sm">Long / short</th><th className="r">Lev</th><th className="r">Open PnL</th><th className="hide-sm">Biggest</th></tr></thead>
                <tbody>
                  {sc[acct].map((a) => (
                    <tr key={a.user}>
                      <td><Addr address={a.user} /></td>
                      <td className="r num">{usd(a.equity)}</td>
                      <td className="r num">{usd(a.exposure)} <small className="muted">({a.positions})</small></td>
                      <td className="r hide-sm"><div className="split" style={{ width: 80, marginLeft: 'auto' }}><span style={{ width: `${(a.long / Math.max(1, a.long + a.short)) * 100}%`, background: UP }} /><span style={{ flex: 1, background: DOWN }} /></div></td>
                      <td className="r num">{a.lev.toFixed(1)}×</td>
                      <td className={`r num ${a.upnl >= 0 ? 'up' : 'down'}`}>{signedUsd(a.upnl)}</td>
                      <td className="hide-sm">{a.top ? <Link href={`/markets/${a.top}`} className={a.topSide === 'long' ? 'up' : 'down'}>{a.top} {a.topSide}</Link> : '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : <Loader label="Scanning the largest accounts…" height={300} />}
        </Panel>
      </div>
      <LeaderboardView embedded />
    </>
  );
}
