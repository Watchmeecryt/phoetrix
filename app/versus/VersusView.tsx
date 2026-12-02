'use client';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import { CatBars, Gauge } from '@/components/Chart';
import { Loader } from '@/components/Brand';
import { IRefresh } from '@/components/icons';
import { PnlPanel, tierLabel, type Res, type Trader } from '@/components/TraderParts';
import { Avatar, Empty, Pager, Panel, Seg, Switch, Tip, paginate } from '@/components/ui';
import { useApi } from '@/components/useApi';
import { useWallet } from '@/components/Wallet';
import { dateTime, explorerTx, num, pct, price, short, signedUsd, usd } from '@/lib/fmt';

type T = Extract<Trader, { found: true }>;
const CA = '#ff7a00';
const CB = '#60a5fa';
type Need = 'leader' | 'trades' | 'funding' | 'history' | 'pnl';
type Row = { label: string; tip: string; get: (t: T) => number | null; fmt: (v: number) => string; better: 'high' | 'low' | null; group: string; need?: Need };
const sum = (a: number[]) => a.reduce((s, x) => s + x, 0);
const NEED_MSG: Record<Need, [string, string]> = {
  // [when the request failed, when Phoenix has nothing on record]
  leader: ['The leaderboard is still loading on the server.', 'This wallet is not on Phoenix’s leaderboard, so windowed profit, return and volume are not published for it.'],
  trades: ['Phoenix’s fills endpoint did not answer; it is retried on the next refresh.', 'No fills on record for this wallet, so there are no fees to add up.'],
  funding: ['Phoenix’s funding endpoint did not answer; it is retried on the next refresh.', 'No funding payments on record for this wallet.'],
  history: ['Phoenix’s position history did not answer; it is retried on the next refresh.', 'No closed positions on record yet, so there is no win rate.'],
  pnl: ['Phoenix did not return profit history for this wallet.', 'Phoenix has no profit history for this wallet yet.'],
};
function why(r: Row, t: T | null): string {
  if (!t) return 'Loading this wallet…';
  if (!r.need) return 'Not applicable: this wallet has no open positions.';
  if (r.need === 'pnl' && t.wallet) return 'Not meaningful: the wallet started from zero or negative equity, so a return on start cannot be computed.';
  const failed = r.need === 'leader' ? false : (t.missing ?? []).includes(r.need);
  return NEED_MSG[r.need][failed ? 0 : 1];
}
function Cell({ r, v, t, win }: { r: Row; v: number | null; t: T | null; win: boolean }) {
  if (v != null) return <div className={`num ${win ? 'win' : ''}`}>{r.fmt(v)}</div>;
  if (!t) return <div className="num muted"><span className="dot-load" aria-label="Loading" /></div>;
  return <div className="num muted na" title={why(r, t)} tabIndex={0}>n/a<Tip text={why(r, t)} /></div>;
}
const ROWS: Row[] = [
  { group: 'Account', label: 'Account value', tip: 'Collateral plus open profit or loss.', get: (t) => t.equity, fmt: (v) => usd(v), better: 'high' },
  { group: 'Account', label: 'Collateral', tip: 'Cash deposited as margin across subaccounts.', get: (t) => t.collateral, fmt: (v) => usd(v), better: 'high' },
  { group: 'Account', label: 'Net deposits', tip: 'Total deposited minus total withdrawn.', get: (t) => (t.deposited != null ? t.deposited - (t.withdrawn ?? 0) : null), fmt: (v) => usd(v), better: null },
  { group: 'Account', label: 'Subaccounts', tip: 'Phoenix subaccounts (cross plus isolated) on this wallet.', get: (t) => t.subaccounts, fmt: (v) => num(v, 0), better: null },
  { group: 'Profit', need: 'pnl', label: 'Wallet PnL', tip: 'Realised cumulative PnL plus open PnL, from Phoenix’s PnL history.', get: (t) => t.wallet?.headline ?? null, fmt: signedUsd, better: 'high' },
  { group: 'Profit', need: 'pnl', label: 'Return on start', tip: 'Wallet PnL as a share of the equity it started with (equity minus PnL).', get: (t) => t.wallet?.pct ?? null, fmt: (v) => pct(v, 1), better: 'high' },
  { group: 'Profit', need: 'leader', label: 'Profit · 24h', tip: 'From the Phoenix leaderboard.', get: (t) => t.leader?.pnl['1d'] ?? null, fmt: signedUsd, better: 'high' },
  { group: 'Profit', need: 'leader', label: 'Profit · 7d', tip: 'From the Phoenix leaderboard.', get: (t) => t.leader?.pnl['7d'] ?? null, fmt: signedUsd, better: 'high' },
  { group: 'Profit', need: 'leader', label: 'Profit · 30d', tip: 'From the Phoenix leaderboard.', get: (t) => t.leader?.pnl['30d'] ?? null, fmt: signedUsd, better: 'high' },
  { group: 'Profit', need: 'leader', label: 'Profit · all time', tip: 'From the Phoenix leaderboard.', get: (t) => t.leader?.pnl.all ?? null, fmt: signedUsd, better: 'high' },
  { group: 'Profit', need: 'leader', label: 'Return · 7d', tip: 'Profit over 7 days divided by the account’s capital.', get: (t) => (t.leader ? t.leader.roi['7d'] * 100 : null), fmt: (v) => pct(v, 1), better: 'high' },
  { group: 'Profit', need: 'leader', label: 'Return · 30d', tip: 'Profit over 30 days divided by the account’s capital.', get: (t) => (t.leader ? t.leader.roi['30d'] * 100 : null), fmt: (v) => pct(v, 1), better: 'high' },
  { group: 'Activity', need: 'leader', label: 'Volume · 7d', tip: 'Value traded over 7 days.', get: (t) => t.leader?.vol['7d'] ?? null, fmt: (v) => usd(v), better: 'high' },
  { group: 'Activity', need: 'leader', label: 'Volume · all time', tip: 'Value traded since the account opened.', get: (t) => t.leader?.vol.all ?? null, fmt: (v) => usd(v), better: 'high' },
  { group: 'Activity', need: 'history', label: 'Win rate · closed', tip: 'Share of recently closed positions that ended in profit.', get: (t) => (t.history.length ? (t.history.filter((h) => h.net > 0).length / t.history.length) * 100 : null), fmt: (v) => pct(v, 0, false), better: 'high' },
  { group: 'Activity', label: 'Fees paid · recent', tip: 'Trading fees across the last 200 fills Phoenix returns for this wallet.', get: (t) => (t.trades.length ? sum(t.trades.map((x) => x.fee)) : null), fmt: (v) => usd(v), better: 'low', need: 'trades' },
  { group: 'Activity', label: 'Funding net · recent', tip: 'Funding received minus paid across the last 200 funding payments.', get: (t) => (t.funding.length ? sum(t.funding.map((f) => f.amount)) : null), fmt: signedUsd, better: 'high', need: 'funding' },
  { group: 'Risk', label: 'Open profit', tip: 'Unrealised profit or loss right now.', get: (t) => t.upnl, fmt: signedUsd, better: 'high' },
  { group: 'Risk', label: 'Position value', tip: 'Total value of open positions.', get: (t) => t.exposure, fmt: (v) => usd(v), better: null },
  { group: 'Risk', label: 'Open positions', tip: 'Number of open positions.', get: (t) => t.positions.length, fmt: (v) => num(v, 0), better: null },
  { group: 'Risk', label: 'Leverage', tip: 'Position value divided by account value. Lower is safer.', get: (t) => t.risk.leverage, fmt: (v) => `${v.toFixed(2)}×`, better: 'low' },
  { group: 'Risk', label: 'Buffer used', tip: 'Maintenance margin as a share of account value. Lower is safer.', get: (t) => t.risk.bufferUsed, fmt: (v) => pct(v, 1, false), better: 'low' },
  { group: 'Risk', label: 'Room to liquidation', tip: 'Price move left on the riskiest position. Higher is safer.', get: (t) => t.risk.nearest, fmt: (v) => pct(v, 1, false), better: 'high' },
  { group: 'Risk', label: 'Liquidations on record', tip: 'Times Phoenix liquidated this wallet. Fewer is better.', get: (t) => t.liquidations.length, fmt: (v) => num(v, 0), better: 'low' },
];

function Banner({ t, color, label }: { t: T; color: string; label: string }) {
  const w = t.wallet;
  return (
    <div className="panel-b" style={{ borderTop: `3px solid ${color}` }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
        <Avatar address={t.address} size={40} />
        <span className="badge" style={{ color, borderColor: color }}>{label}</span>
        <Link href={`/trader/${t.address}`} className="mono" style={{ fontWeight: 700, color }}>{short(t.address, 8, 8)}</Link>
        <span className="sp" style={{ flex: 1 }} />
        <span className={`badge ${tierLabel(t.risk.tier).tone === 'up' ? 'live' : 'warn'}`}>{tierLabel(t.risk.tier).label}</span>
        {t.leader ? <span className="badge">rank #{t.leader.rank.toLocaleString()}</span> : null}
      </div>
      <div className="muted" style={{ fontSize: 11, textTransform: 'uppercase', letterSpacing: '.08em', marginTop: 12 }}>Wallet PnL<Tip text="Realised cumulative PnL plus open PnL from Phoenix's PnL history. The % compares it with the equity the wallet started with." /></div>
      <div style={{ display: 'flex', alignItems: 'baseline', gap: 10, flexWrap: 'wrap' }}>
        <span className={`num ${w && w.headline >= 0 ? 'up' : 'down'}`} style={{ fontSize: 30, fontWeight: 800 }}>{w ? signedUsd(w.headline) : '—'}</span>
        {w?.pct != null ? <span className={`num ${w.pct >= 0 ? 'up' : 'down'}`}>{pct(w.pct, 1)} vs start</span> : null}
      </div>
      <div className="muted" style={{ fontSize: 12 }}>{w ? <>realised <b className={w.realized >= 0 ? 'up' : 'down'}>{signedUsd(w.realized)}</b> · open <b className={w.unrealized >= 0 ? 'up' : 'down'}>{signedUsd(w.unrealized)}</b></> : t.pnlError ?? 'No PnL history.'}</div>
      <div className="stat-pair" style={{ marginTop: 12, gridTemplateColumns: 'repeat(auto-fit, minmax(120px, 1fr))' }}>
        <div><div className="l">Portfolio</div><div className="v" style={{ fontSize: 14 }}>{t.subaccounts} subaccount{t.subaccounts === 1 ? '' : 's'}</div><div className="muted" style={{ fontSize: 11 }}>{t.activeSubaccounts} with positions · cross book</div></div>
        <div><div className="l">Equity</div><div className="v">{usd(t.equity)}</div><div className="muted" style={{ fontSize: 11 }}>{w?.started != null ? `started ${usd(w.started)}` : ' '}</div></div>
        <div><div className="l">Collateral</div><div className="v">{usd(t.collateral)}</div></div>
        <div><div className="l">Unrealised</div><div className={`v ${t.upnl >= 0 ? 'up' : 'down'}`}>{signedUsd(t.upnl)}</div></div>
        <div><div className="l">Notional</div><div className="v">{usd(t.exposure)}</div><div className="muted" style={{ fontSize: 11 }}>{t.risk.leverage != null ? `${t.risk.leverage.toFixed(2)}× leverage` : ' '}</div></div>
        <div><div className="l">Deposited / withdrawn</div><div className="v" style={{ fontSize: 14 }}>{usd(t.deposited)} / {usd(t.withdrawn)}</div></div>
      </div>
    </div>
  );
}

function Lists({ t, color }: { t: T; color: string }) {
  const [tab, setTab] = useState<'pos' | 'fills' | 'funding' | 'closed'>('pos');
  const [page, setPage] = useState(1);
  const lists = { pos: t.positions, fills: t.trades, funding: t.funding, closed: t.history } as const;
  const pg = paginate<unknown>(lists[tab] as unknown[], page, 8);
  return (
    <section className="panel" style={{ borderTop: `3px solid ${color}` }}>
      <div className="panel-h">
        <Avatar address={t.address} size={22} /><h2 className="mono" style={{ color }}>{short(t.address, 6, 6)}</h2>
        <span className="sp" />
        <Seg label="List" value={tab} onChange={(v) => { setTab(v); setPage(1); }} options={[{ v: 'pos', l: `Open (${t.positions.length})` }, { v: 'fills', l: 'Fills' }, { v: 'funding', l: 'Funding' }, { v: 'closed', l: 'Closed' }]} />
      </div>
      <div className="tbl-wrap fade" key={tab + page}>
        <table className="tbl">
          {tab === 'pos' ? (
            <>
              <thead><tr><th>Market</th><th>Side</th><th className="r">Size</th><th className="r">Notional</th><th className="r">uPnL</th><th className="r hide-sm">Room</th></tr></thead>
              <tbody>{(pg.rows as T['positions']).map((p) => (
                <tr key={p.symbol + p.sub}><td className="sym"><Link href={`/markets/${p.symbol}`}>{p.symbol}</Link></td><td><span className={`tag ${p.side === 'long' ? 'up' : 'down'}`}>{p.side}</span></td><td className="r num">{num(p.size, 4)}</td><td className="r num">{usd(p.notional)}</td><td className={`r num ${p.upnl >= 0 ? 'up' : 'down'}`}>{signedUsd(p.upnl)}</td><td className="r num hide-sm">{p.distance != null ? pct(p.distance, 1, false) : '—'}</td></tr>
              ))}</tbody>
            </>
          ) : tab === 'fills' ? (
            <>
              <thead><tr><th>Time</th><th>Market</th><th>Side</th><th className="r">Price</th><th className="r">Realised</th></tr></thead>
              <tbody>{(pg.rows as T['trades']).map((x, i) => (
                <tr key={x.sig + i}><td className="num muted"><a href={explorerTx(x.sig)} target="_blank" rel="noreferrer">{dateTime(x.time)}</a></td><td className="sym">{x.symbol}</td><td><span className={`tag ${x.side === 'buy' ? 'up' : 'down'}`}>{x.side}</span></td><td className="r num">{price(x.price)}</td><td className={`r num ${x.pnl > 0 ? 'up' : x.pnl < 0 ? 'down' : 'muted'}`}>{x.pnl ? signedUsd(x.pnl) : '—'}</td></tr>
              ))}</tbody>
            </>
          ) : tab === 'funding' ? (
            <>
              <thead><tr><th>Time</th><th>Market</th><th className="r">Payment</th></tr></thead>
              <tbody>{(pg.rows as T['funding']).map((f, i) => (
                <tr key={f.time + i}><td className="num muted">{dateTime(f.time)}</td><td className="sym">{f.symbol}</td><td className={`r num ${f.amount >= 0 ? 'up' : 'down'}`}>{signedUsd(f.amount)}</td></tr>
              ))}</tbody>
            </>
          ) : (
            <>
              <thead><tr><th>Closed</th><th>Market</th><th>Side</th><th className="r">Net</th></tr></thead>
              <tbody>{(pg.rows as T['history']).map((h, i) => (
                <tr key={h.closedAt + i}><td className="num muted">{h.closedAt ? dateTime(h.closedAt) : '—'}</td><td className="sym">{h.symbol}</td><td><span className={`tag ${h.side === 'long' ? 'up' : 'down'}`}>{h.side}</span></td><td className={`r num ${h.net >= 0 ? 'up' : 'down'}`}>{signedUsd(h.net)}</td></tr>
              ))}</tbody>
            </>
          )}
        </table>
        {!pg.total ? <Empty>{tab === 'pos' ? 'No open positions.' : 'Nothing on record.'}</Empty> : null}
      </div>
      <Pager page={pg.page} pages={pg.pages} total={pg.total} onPage={setPage} />
    </section>
  );
}

export function VersusView() {
  const sp = useSearchParams();
  const router = useRouter();
  const { address: me } = useWallet();
  const a = sp.get('a') || '';
  const b = sp.get('b') || '';
  const [ia, setIa] = useState(a);
  const [ib, setIb] = useState(b);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [auto, setAuto] = useState(true);
  const [res, setRes] = useState<Res>('1d');
  const [group, setGroup] = useState<'all' | 'Account' | 'Profit' | 'Activity' | 'Risk'>('all');
  useEffect(() => { setIa(a); setIb(b); }, [a, b]);
  const every = auto ? 30000 : undefined;
  const A = useApi<Trader>(a ? `/api/trader/${a}?res=${res}` : null, { every });
  const B = useApi<Trader>(b ? `/api/trader/${b}?res=${res}` : null, { every });
  const updating = (a && A.loading) || (b && B.loading);
  const updated = Math.max(A.updatedAt ?? 0, B.updatedAt ?? 0);

  async function resolve(v: string) {
    const r = await fetch(`/api/resolve?q=${encodeURIComponent(v.trim())}`);
    const j = await r.json();
    if (!r.ok) throw new Error(j.error || `Could not find ${v}.`);
    return j.address as string;
  }
  async function go(e?: React.FormEvent) {
    e?.preventDefault();
    setErr(null);
    if (!ia.trim() || !ib.trim()) return setErr('Enter both wallets to compare.');
    if (ia.trim() === ib.trim()) return setErr('Pick two different wallets.');
    setBusy(true);
    try {
      const [x, y] = await Promise.all([resolve(ia), resolve(ib)]);
      if (x === y) throw new Error('Both entries point to the same wallet.');
      router.push(`/versus?a=${x}&b=${y}`);
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Could not find one of those traders.');
    } finally {
      setBusy(false);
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
  const exposure = (() => {
    if (!ta || !tb) return [];
    const m = new Map<string, { name: string; A: number; B: number }>();
    for (const [k, t] of [['A', ta], ['B', tb]] as const) for (const p of t.positions) {
      const r = m.get(p.symbol) ?? { name: p.symbol, A: 0, B: 0 };
      r[k] += (p.side === 'long' ? 1 : -1) * p.notional;
      m.set(p.symbol, r);
    }
    return [...m.values()].sort((x, y) => Math.abs(y.A) + Math.abs(y.B) - Math.abs(x.A) - Math.abs(x.B)).slice(0, 14);
  })();
  const gap = (f: (t: T) => number | null | undefined) => (ta && tb ? (f(tb) ?? 0) - (f(ta) ?? 0) : null);
  const pnlGap = gap((t) => t.wallet?.headline);
  const eqGap = gap((t) => t.equity);

  return (
    <>
      <div className="hero"><div><h2>Versus</h2><p>Put two Phoenix wallets head to head: wallet PnL, portfolio, profit over every window, activity, risk, exposure by market, PnL over time and every open position, fill and funding payment.</p></div></div>
      <Panel title="Compare wallets" pad
        right={a && b ? (
          <div className="panel-tools">
            <span className={`badge ${updating ? 'warn' : 'live'}`}>{updating ? 'Updating…' : 'Live'}</span>
            {updated ? <span className="muted" style={{ fontSize: 12 }}>updated {new Date(updated).toLocaleTimeString('en-GB', { timeZone: 'UTC' })} UTC</span> : null}
            <Switch on={auto} onChange={setAuto} label="Auto 30s" />
            <button type="button" className="btn" onClick={() => { A.reload(); B.reload(); }} aria-label="Refresh now"><IRefresh className={updating ? 'spin' : ''} />Refresh</button>
          </div>
        ) : null}>
        <form className="vs-form" onSubmit={go}>
          <input className="input" placeholder="Wallet A · address or name.sol" value={ia} onChange={(e) => setIa(e.target.value)} aria-label="Wallet A" />
          <button type="button" className="btn" title="Swap A and B" onClick={() => { setIa(ib); setIb(ia); if (a && b) router.push(`/versus?a=${b}&b=${a}`); }}>⇄</button>
          <input className="input" placeholder="Wallet B · address or name.sol" value={ib} onChange={(e) => setIb(e.target.value)} aria-label="Wallet B" />
          <button className="btn primary" type="submit" disabled={busy}>{busy ? 'Comparing…' : 'Compare'}</button>
        </form>
        <div style={{ display: 'flex', gap: 8, marginTop: 10, flexWrap: 'wrap', alignItems: 'center' }}>
          {me ? <button type="button" className="btn" onClick={() => setIa(me)}>Use my wallet as A</button> : null}
          <Link className="btn" href="/traders">Pick from the leaderboard</Link>
          <span className="muted" style={{ fontSize: 12 }}>Press Enter to compare.</span>
        </div>
        {err ? <p className="down" style={{ margin: '10px 0 0' }} role="alert">{err}</p> : null}
        {ta?.pnlError || tb?.pnlError ? <p className="badge warn" style={{ marginTop: 10, display: 'inline-block' }}>{ta?.pnlError ? `A: ${ta.pnlError}` : ''} {tb?.pnlError ? `B: ${tb.pnlError}` : ''}</p> : null}
      </Panel>
      {!a || !b ? (
        <Panel title="Head to head"><Empty>Enter two wallets above, or press Versus on any trader.</Empty></Panel>
      ) : (A.data && !A.data.found) || (B.data && !B.data.found) ? (
        <Panel title="Head to head"><Empty>{A.data && !A.data.found ? `${short(a)} has no Phoenix account.` : `${short(b)} has no Phoenix account.`}</Empty></Panel>
      ) : (
        <>
          <section className="panel">
            <div className="vs-grid">
              {ta ? <Banner t={ta} color={CA} label="Wallet A" /> : <Loader label={A.error ? `Wallet A: ${A.error}` : 'Loading wallet A…'} height={260} />}
              <div className="vs-mid" style={{ flexDirection: 'column', gap: 6, padding: '10px 4px' }}>
                <span>VS</span>
                <span style={{ fontSize: 14 }}>{winsA}–{winsB}</span>
              </div>
              {tb ? <Banner t={tb} color={CB} label="Wallet B" /> : <Loader label={B.error ? `Wallet B: ${B.error}` : 'Loading wallet B…'} height={260} />}
            </div>
            <div className="grid g-3e" style={{ gap: 0, borderTop: '1px solid var(--border)' }}>
              <div className="panel-b" style={{ textAlign: 'center' }}><div className="muted" style={{ fontSize: 11, textTransform: 'uppercase', letterSpacing: '.08em' }}>PnL gap (B − A)<Tip text="Wallet B's PnL minus wallet A's." /></div><div className={`num ${pnlGap != null && pnlGap >= 0 ? 'up' : 'down'}`} style={{ fontSize: 22, fontWeight: 800 }}>{pnlGap != null ? signedUsd(pnlGap) : '—'}</div></div>
              <div className="panel-b" style={{ textAlign: 'center', borderLeft: '1px solid var(--border)' }}><div className="muted" style={{ fontSize: 11, textTransform: 'uppercase', letterSpacing: '.08em' }}>Equity gap (B − A)</div><div className={`num ${eqGap != null && eqGap >= 0 ? 'up' : 'down'}`} style={{ fontSize: 22, fontWeight: 800 }}>{eqGap != null ? signedUsd(eqGap) : '—'}</div></div>
              <div className="panel-b" style={{ textAlign: 'center', borderLeft: '1px solid var(--border)' }}><div className="muted" style={{ fontSize: 11, textTransform: 'uppercase', letterSpacing: '.08em' }}>Rows won</div><div className="num" style={{ fontSize: 22, fontWeight: 800 }}><span style={{ color: CA }}>{winsA}</span> – <span style={{ color: CB }}>{winsB}</span></div></div>
            </div>
          </section>

          {ta || tb ? (
            <PnlPanel title="PnL over time, overlaid" res={res} onRes={setRes} traders={[...(ta ? [{ name: 'A', color: CA, parts: ta.pnlParts }] : []), ...(tb ? [{ name: 'B', color: CB, parts: tb.pnlParts }] : [])]} />
          ) : <Panel title="PnL over time, overlaid"><Loader label="Loading PnL history…" height={320} /></Panel>}

          <div className="grid g-3">
            <section className="panel">
              <div className="panel-h"><h2>Stat by stat</h2><span className="sp" /><Seg label="Group" value={group} onChange={setGroup} options={[{ v: 'all', l: 'All' }, { v: 'Account', l: 'Account' }, { v: 'Profit', l: 'Profit' }, { v: 'Activity', l: 'Activity' }, { v: 'Risk', l: 'Risk' }]} /></div>
              {rows.filter((r) => group === 'all' || r.group === group).map((r) => (
                <div className="vs-row" key={r.label}>
                  <Cell r={r} v={r.va} t={ta} win={r.w === 'a'} />
                  <div className="lab">{r.label}<Tip text={r.tip} /></div>
                  <Cell r={r} v={r.vb} t={tb} win={r.w === 'b'} />
                </div>
              ))}
              <div className="pager"><span>Orange marks the leader on each row; rows with no better side are not scored.</span></div>
            </section>
            <div className="grid" style={{ alignContent: 'start' }}>
              <Panel title="Risk side by side" tip="Buffer used: maintenance margin as a share of account value. At 100% Phoenix can liquidate." pad>
                <div className="grid g-2" style={{ gridTemplateColumns: '1fr 1fr' }}>
                  {[{ t: ta, c: CA, l: 'A' }, { t: tb, c: CB, l: 'B' }].map((x) => !x.t ? <Loader key={x.l} label={`Loading ${x.l}…`} height={160} /> : (
                    <div key={x.l} style={{ textAlign: 'center' }}>
                      <Gauge value={Math.min(100, x.t.risk.bufferUsed ?? 0)} label={`${x.l} · buffer used`} color={x.c} />
                      <div className="muted" style={{ fontSize: 12 }}>{x.t.risk.leverage != null ? `${x.t.risk.leverage.toFixed(2)}×` : '—'} lev · {x.t.risk.nearest != null ? `${pct(x.t.risk.nearest, 1, false)} room` : 'no positions'}</div>
                    </div>
                  ))}
                </div>
              </Panel>
              <Panel title="Exposure by market" tip="Net position value in each market for both wallets. Bars above zero are long, below zero short." pad expandable>
                {!ta || !tb ? <Loader label="Loading positions…" height={320} /> : exposure.length ? <CatBars height={320} fmt={(v) => usd(v)} data={exposure} series={[{ key: 'A', name: 'Wallet A', color: CA }, { key: 'B', name: 'Wallet B', color: CB }]} /> : <Empty>Neither wallet has open positions.</Empty>}
              </Panel>
            </div>
          </div>

          <div className="grid g-2 vs-cols">
            {ta ? <Lists t={ta} color={CA} /> : <Panel title="Wallet A"><Loader label="Loading positions, fills and funding…" height={300} /></Panel>}
            {tb ? <Lists t={tb} color={CB} /> : <Panel title="Wallet B"><Loader label="Loading positions, fills and funding…" height={300} /></Panel>}
          </div>
        </>
      )}
    </>
  );
}
