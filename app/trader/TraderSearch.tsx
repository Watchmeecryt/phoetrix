'use client';
import { Loader } from '@/components/Brand';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Addr, Empty, Panel, Skeleton } from '@/components/ui';
import { useApi } from '@/components/useApi';
import { useWallet } from '@/components/Wallet';
import { signedUsd, usd } from '@/lib/fmt';
import type { LeaderEntry } from '@/lib/types';
import { ISearch } from '@/components/icons';

export function TraderSearch() {
  const router = useRouter();
  const { address } = useWallet();
  const [q, setQ] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const { data } = useApi<{ rows: (LeaderEntry & { place: number })[] }>('/api/leaderboard?window=7d&sort=pnl&page=1');
  async function go(e: React.FormEvent) {
    e.preventDefault();
    if (!q.trim()) return;
    setBusy(true);
    setErr(null);
    try {
      const r = await fetch(`/api/resolve?q=${encodeURIComponent(q.trim())}`);
      const j = await r.json();
      if (!r.ok) throw new Error(j.error);
      router.push(`/trader/${j.address}`);
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Could not find that trader.');
      setBusy(false);
    }
  }
  return (
    <>
      <div className="hero"><div><h2>Traders</h2><p>Look up any Phoenix trader by wallet address or .sol name to see their positions, profit, risk and history.</p></div></div>
      <Panel title="Find a trader" pad>
        <form onSubmit={go} style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <input className="input" style={{ flex: 1, minWidth: 220 }} placeholder="Wallet address or name.sol" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Wallet address or .sol name" />
          <button className="btn primary" type="submit" disabled={busy}><ISearch /> {busy ? 'Looking…' : 'Look up'}</button>
          {address ? <Link className="btn" href={`/trader/${address}`}>My profile</Link> : null}
        </form>
        {err ? <p className="down" style={{ margin: '10px 0 0' }}>{err}</p> : null}
      </Panel>
      <Panel title="Top traders this week" right={<Link className="btn" href="/leaderboard">Full leaderboard</Link>}>
        {!data ? <Skeleton rows={8} /> : data.rows.length ? (
          <div className="tbl-wrap">
            <table className="tbl">
              <thead><tr><th>#</th><th>Trader</th><th className="r">Profit · 7d</th><th className="r hide-sm">Account value</th></tr></thead>
              <tbody>
                {data.rows.map((e) => (
                  <tr key={e.user} className="click" onClick={() => router.push(`/trader/${e.user}`)}>
                    <td className="num muted">#{e.place}</td>
                    <td><Addr address={e.user} /></td>
                    <td className={`r num ${e.pnl['7d'] >= 0 ? 'up' : 'down'}`}>{signedUsd(e.pnl['7d'])}</td>
                    <td className="r num hide-sm">{usd(e.value)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : <Loader label="Loading the leaderboard…" height={200} />}
      </Panel>
    </>
  );
}
