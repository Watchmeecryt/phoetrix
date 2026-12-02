'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { CountUp } from '@/components/CountUp';
import { Addr, Empty, Kpi, Pager, Panel, Seg, Skeleton } from '@/components/ui';
import { useApi } from '@/components/useApi';
import { useWallet } from '@/components/Wallet';
import { pct, signedUsd, usd } from '@/lib/fmt';
import type { LeaderEntry, Window } from '@/lib/types';

type Resp = { at: string; total: number; traders: number; inProfit: number; active: number; rows: (LeaderEntry & { place: number })[] };
const WL: Record<Window, string> = { '1d': '24h', '7d': '7 days', '30d': '30 days', all: 'all time' };

export function LeaderboardView({ embedded = false }: { embedded?: boolean }) {
  const router = useRouter();
  const { address } = useWallet();
  const [window, setWindow] = useState<Window>('7d');
  const [sort, setSort] = useState<'pnl' | 'roi' | 'vol'>('pnl');
  const [page, setPage] = useState(1);
  const [q, setQ] = useState('');
  const [qd, setQd] = useState('');
  useEffect(() => { const t = setTimeout(() => { setQd(q.trim()); setPage(1); }, 300); return () => clearTimeout(t); }, [q]);
  const { data, error, loading } = useApi<Resp>(`/api/leaderboard?window=${window}&sort=${sort}&page=${page}${qd ? `&q=${encodeURIComponent(qd)}` : ''}`, { every: 60000 });
  const pages = data ? Math.max(1, Math.ceil(data.total / 8)) : 1;

  return (
    <>
      {embedded ? null : (
        <>
      <div className="hero"><div><h2>Leaderboard</h2><p>Who is winning on Phoenix. Rank every trader by profit, return or volume, then open a profile or put two traders head to head.</p></div></div>
      <div className="grid g-kpi">
        <Kpi label="Traders ranked" tip="Phoenix accounts on the official leaderboard." value={data ? <CountUp value={data.traders} format={(v) => Math.round(v).toLocaleString()} /> : '…'} />
        <Kpi label={`Active · ${WL[window]}`} tip="Accounts that traded in this period." value={data ? <CountUp value={data.active} format={(v) => Math.round(v).toLocaleString()} /> : '…'} />
        <Kpi label={`In profit · ${WL[window]}`} tip="Share of ranked accounts with a positive profit in this period." value={data ? pct((data.inProfit / Math.max(1, data.traders)) * 100, 1, false) : '…'} sub={data ? `${data.inProfit.toLocaleString()} accounts` : ''} />
        <Kpi label="Updated" tip="The leaderboard refreshes every 10 minutes." value={data ? new Date(data.at).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'UTC' }) + ' UTC' : '…'} />
        <Kpi label="Your rank" tip="Connect a wallet to see where you stand." value={address ? <Link className="accent" href={`/trader/${address}`}>My profile</Link> : '—'} />
      </div>
        </>
      )}
      <Panel
        title="Top traders"
        note={`by ${sort === 'pnl' ? 'profit' : sort === 'roi' ? 'return' : 'volume'} · ${WL[window]}`}
        tip="Profit includes open and closed positions. Return is profit divided by the account's capital. For return, very small accounts are left out."
        right={
          <>
            <Seg label="Period" value={window} onChange={(v) => { setWindow(v); setPage(1); }} options={[{ v: '1d', l: '24H' }, { v: '7d', l: '7D' }, { v: '30d', l: '30D' }, { v: 'all', l: 'All' }]} />
            <Seg label="Rank by" value={sort} onChange={(v) => { setSort(v); setPage(1); }} options={[{ v: 'pnl', l: 'Profit' }, { v: 'roi', l: 'Return' }, { v: 'vol', l: 'Volume' }]} />
            <input className="input" placeholder="Find a wallet" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Find a wallet" />
          </>
        }
      >
        {!data ? (error ? <Empty>{error}</Empty> : <Skeleton rows={8} />) : (
          <div className={`tbl-wrap ${loading ? '' : 'fade'}`} key={`${window}${sort}${page}${qd}`}>
            <table className="tbl">
              <thead>
                <tr>
                  <th>#</th>
                  <th>Trader</th>
                  <th className="r">Profit</th>
                  <th className="r hide-sm">Return</th>
                  <th className="r hide-sm">Volume</th>
                  <th className="r hide-sm">Account value</th>
                  <th className="r"></th>
                </tr>
              </thead>
              <tbody>
                {data.rows.map((e) => (
                  <tr key={e.user} className={`click ${e.user === address ? 'me' : ''}`} onClick={() => router.push(`/trader/${e.user}`)}>
                    <td className="num muted">{e.place <= 3 ? <span className="accent">#{e.place}</span> : `#${e.place}`}</td>
                    <td><Addr address={e.user} />{e.user === address ? <span className="tag" style={{ marginLeft: 8 }}>You</span> : null}</td>
                    <td className={`r num ${e.pnl[window] >= 0 ? 'up' : 'down'}`}>{signedUsd(e.pnl[window])}</td>
                    <td className={`r num hide-sm ${e.roi[window] >= 0 ? 'up' : 'down'}`}>{pct(e.roi[window] * 100, 1)}</td>
                    <td className="r num hide-sm">{usd(e.vol[window])}</td>
                    <td className="r num hide-sm">{usd(e.value)}</td>
                    <td className="r"><Link className="btn" href={`/versus?a=${e.user}${address && address !== e.user ? `&b=${address}` : ''}`} onClick={(ev) => ev.stopPropagation()}>Versus</Link></td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!data.rows.length ? <Empty>No trader matches that search.</Empty> : null}
          </div>
        )}
        {data ? <Pager page={page} pages={pages} total={data.total} onPage={setPage} unit="traders" /> : null}
      </Panel>
    </>
  );
}
