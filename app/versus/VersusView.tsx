'use client';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import { PnlPanel, tierLabel, type Trader } from '@/components/TraderParts';
import { Empty, Panel, Skeleton, Tip } from '@/components/ui';
import { useApi } from '@/components/useApi';
import { useWallet } from '@/components/Wallet';
import { pct, short, signedUsd, usd } from '@/lib/fmt';

type T = Extract<Trader, { found: true }>;
type Row = { label: string; tip: string; get: (t: T) => number | null; fmt: (v: number) => string; better: 'high' | 'low' | null };
const ROWS: Row[] = [
  { label: 'Account value', tip: 'Collateral plus open profit or loss.', get: (t) => t.equity, fmt: (v) => usd(v), better: 'high' },
  { label: 'Profit · 24h', tip: 'From the Phoenix leaderboard.', get: (t) => t.leader?.pnl['1d'] ?? null, fmt: signedUsd, better: 'high' },
  { label: 'Profit · 7d', tip: 'From the Phoenix leaderboard.', get: (t) => t.leader?.pnl['7d'] ?? null, fmt: signedUsd, better: 'high' },
  { label: 'Profit · 30d', tip: 'From the Phoenix leaderboard.', get: (t) => t.leader?.pnl['30d'] ?? null, fmt: signedUsd, better: 'high' },
  { label: 'Profit · all time', tip: 'From the Phoenix leaderboard.', get: (t) => t.leader?.pnl.all ?? null, fmt: signedUsd, better: 'high' },
  { label: 'Return · 7d', tip: 'Profit over 7 days divided by the account’s capital.', get: (t) => (t.leader ? t.leader.roi['7d'] * 100 : null), fmt: (v) => pct(v, 1), better: 'high' },
  { label: 'Volume · 7d', tip: 'Value traded over 7 days.', get: (t) => t.leader?.vol['7d'] ?? null, fmt: (v) => usd(v), better: 'high' },
  { label: 'Open profit', tip: 'Unrealised profit or loss right now.', get: (t) => t.upnl, fmt: signedUsd, better: 'high' },
  { label: 'Position value', tip: 'Total value of open positions.', get: (t) => t.exposure, fmt: (v) => usd(v), better: null },
  { label: 'Leverage', tip: 'Position value divided by collateral. Lower is safer.', get: (t) => t.risk.leverage, fmt: (v) => `${v.toFixed(2)}×`, better: 'low' },
  { label: 'Buffer used', tip: 'Maintenance margin as a share of collateral. Lower is safer.', get: (t) => t.risk.bufferUsed, fmt: (v) => pct(v, 1, false), better: 'low' },
  { label: 'Room to liquidation', tip: 'Price move left on the riskiest position. Higher is safer.', get: (t) => t.risk.nearest, fmt: (v) => pct(v, 1, false), better: 'high' },
];

export function VersusView() {
  const sp = useSearchParams();
  const router = useRouter();
  const { address: me } = useWallet();
  const a = sp.get('a') || '';
  const b = sp.get('b') || '';
  const [ia, setIa] = useState(a);
  const [ib, setIb] = useState(b);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => { setIa(a); setIb(b); }, [a, b]);
  const A = useApi<Trader>(a ? `/api/trader/${a}` : null, { every: 30000 });
  const B = useApi<Trader>(b ? `/api/trader/${b}` : null, { every: 30000 });

  async function resolve(v: string) {
    if (!v.trim()) return '';
    const r = await fetch(`/api/resolve?q=${encodeURIComponent(v.trim())}`);
    const j = await r.json();
    if (!r.ok) throw new Error(j.error);
    return j.address as string;
  }
  async function go(e: React.FormEvent) {
    e.preventDefault();
    setErr(null);
    try {
      const [x, y] = await Promise.all([resolve(ia), resolve(ib)]);
      router.push(`/versus?a=${x}&b=${y}`);
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Could not find one of those traders.');
    }
  }

  const ta = A.data?.found ? A.data : null;
  const tb = B.data?.found ? B.data : null;
  let winsA = 0, winsB = 0;
  const rows = ROWS.map((r) => {
    const va = ta ? r.get(ta) : null;
    const vb = tb ? r.get(tb) : null;
    let w: 'a' | 'b' | null = null;
    if (r.better && va != null && vb != null && va !== vb) {
      w = (r.better === 'high' ? va > vb : va < vb) ? 'a' : 'b';
      if (w === 'a') winsA++; else winsB++;
    }
    return { ...r, va, vb, w };
  });

  return (
    <>
      <div className="hero"><div><h2>Versus</h2><p>Put two Phoenix traders head to head: profit, returns, volume and how much risk each one is carrying. Refreshes every 30 seconds.</p></div></div>
      <Panel title="Pick two traders" pad>
        <form className="vs-form" onSubmit={go}>
          <input className="input" placeholder="Trader A · address or name.sol" value={ia} onChange={(e) => setIa(e.target.value)} aria-label="Trader A" />
          <span className="accent" style={{ fontWeight: 800, textAlign: 'center' }}>VS</span>
          <input className="input" placeholder="Trader B · address or name.sol" value={ib} onChange={(e) => setIb(e.target.value)} aria-label="Trader B" />
          <button className="btn primary" type="submit">Compare</button>
        </form>
        <div style={{ display: 'flex', gap: 8, marginTop: 10, flexWrap: 'wrap' }}>
          {me ? <button type="button" className="btn" onClick={() => setIa(me)}>Use my wallet as A</button> : null}
          <Link className="btn" href="/leaderboard">Pick from the leaderboard</Link>
        </div>
        {err ? <p className="down" style={{ margin: '10px 0 0' }}>{err}</p> : null}
      </Panel>
      {!a || !b ? (
        <Panel title="Head to head"><Empty>Enter two traders above, or press Versus on any leaderboard row.</Empty></Panel>
      ) : !A.data || !B.data ? (
        <Panel title="Head to head"><Skeleton rows={10} /></Panel>
      ) : !ta || !tb ? (
        <Panel title="Head to head"><Empty>{!ta ? `${short(a)} has no Phoenix account.` : `${short(b)} has no Phoenix account.`}</Empty></Panel>
      ) : (
        <>
          <section className="panel">
            <div className="vs-grid">
              <div className="panel-b" style={{ textAlign: 'right' }}>
                <Link href={`/trader/${a}`} className="mono accent" style={{ fontSize: 18, fontWeight: 700 }}>{short(a)}</Link>
                <div className="muted">{ta.leader ? `Daily rank #${ta.leader.rank.toLocaleString()}` : 'Unranked'} · <span className={tierLabel(ta.risk.tier).tone}>{tierLabel(ta.risk.tier).label}</span></div>
                <div className="num" style={{ fontSize: 28, fontWeight: 800 }}>{winsA}</div>
              </div>
              <div className="vs-mid">VS</div>
              <div className="panel-b">
                <Link href={`/trader/${b}`} className="mono" style={{ fontSize: 18, fontWeight: 700, color: '#60a5fa' }}>{short(b)}</Link>
                <div className="muted">{tb.leader ? `Daily rank #${tb.leader.rank.toLocaleString()}` : 'Unranked'} · <span className={tierLabel(tb.risk.tier).tone}>{tierLabel(tb.risk.tier).label}</span></div>
                <div className="num" style={{ fontSize: 28, fontWeight: 800 }}>{winsB}</div>
              </div>
            </div>
            <div style={{ borderTop: '1px solid var(--border)' }}>
              {rows.map((r) => (
                <div className="vs-row" key={r.label}>
                  <div className={`num ${r.w === 'a' ? 'win' : ''}`}>{r.va != null ? r.fmt(r.va) : '—'}</div>
                  <div className="lab">{r.label}<Tip text={r.tip} /></div>
                  <div className={`num ${r.w === 'b' ? 'win' : ''}`}>{r.vb != null ? r.fmt(r.vb) : '—'}</div>
                </div>
              ))}
            </div>
            <div className="pager"><span>Orange marks the leader on each row. The score counts rows won.</span></div>
          </section>
          <PnlPanel title="Profit and loss, side by side" series={[{ name: short(a), color: '#ff7a00', points: ta.pnlSeries }, { name: short(b), color: '#60a5fa', points: tb.pnlSeries }]} />
        </>
      )}
    </>
  );
}
