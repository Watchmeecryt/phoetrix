'use client';
import Link from 'next/link';
import { CountUp } from '@/components/CountUp';
import { useState } from 'react';
import { PnlPanel, RiskCard, TraderTabs, type Res, type Trader } from '@/components/TraderParts';
import { Empty, Kpi, Panel, Skeleton, Avatar } from '@/components/ui';
import { useApi } from '@/components/useApi';
import { useTrader } from '@/components/traderClient';
import { useWallet } from '@/components/Wallet';
import { explorerAddr, pct, short, signedUsd, usd } from '@/lib/fmt';

export function TraderView({ address }: { address: string }) {
  const { address: me } = useWallet();
  const [res, setRes] = useState<Res>('1d');
  const { data, error } = useTrader(address, res, 30000);
  const head = (
    <div className="hero" style={{ justifyContent: 'space-between' }}>
      <div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}><Avatar address={address} size={36} /><h2 className="mono" title={address}>{short(address, 6, 6)}</h2></div>
        <p>
          {data?.found && data.leader ? <>Rank <b className="accent">#{data.leader.rank.toLocaleString()}</b> on the daily leaderboard · </> : null}
          <a className="accent" href={explorerAddr(address)} target="_blank" rel="noreferrer">View wallet on Solscan ↗</a>
        </p>
      </div>
      <div style={{ display: 'flex', gap: 8 }}>
        <button className="btn" type="button" onClick={() => navigator.clipboard?.writeText(address)}>Copy address</button>
        <Link className="btn primary" href={`/versus?a=${address}${me && me !== address ? `&b=${me}` : ''}`}>Versus</Link>
      </div>
    </div>
  );
  if (!data) return <>{head}<Panel title="Trader">{error ? <Empty>{error}</Empty> : <Skeleton rows={8} />}</Panel></>;
  if (!data.found) return <>{head}<Panel title="Trader"><Empty>This wallet has no Phoenix trading account yet.</Empty></Panel></>;
  const t = data;
  const l = t.leader;
  return (
    <>
      {head}
      <div className="grid g-kpi">
        <Kpi label="Account value" tip="Collateral plus open profit or loss, as Phoenix counts it for margin." value={<CountUp value={t.equity} format={(v) => usd(v)} />} />
        <Kpi label="Open profit" tip="Unrealised profit or loss on open positions at the current mark price." value={<span className={t.upnl >= 0 ? 'up' : 'down'}><CountUp value={t.upnl} format={signedUsd} /></span>} />
        <Kpi label="Position value" tip="Total value of open positions at the mark price." value={usd(t.exposure)} sub={`${t.positions.length} open`} />
        <Kpi label="Profit · 7 days" tip="Profit over the last 7 days, from the Phoenix leaderboard." value={l ? <span className={l.pnl['7d'] >= 0 ? 'up' : 'down'}>{signedUsd(l.pnl['7d'])}</span> : '—'} sub={l ? `${pct(l.roi['7d'] * 100, 1)} return` : 'not on the leaderboard'} />
        <Kpi label="Profit · all time" tip="Lifetime profit from the Phoenix leaderboard." value={l ? <span className={l.pnl.all >= 0 ? 'up' : 'down'}>{signedUsd(l.pnl.all)}</span> : '—'} sub={t.deposited != null ? `deposited ${usd(t.deposited)} · withdrawn ${usd(t.withdrawn)}` : undefined} />
      </div>
      <RiskCard t={t} />
      <PnlPanel res={res} onRes={setRes} traders={[{ name: short(address), color: '#ff7a00', parts: t.pnlParts }]} />
      <TraderTabs t={t} />
    </>
  );
}
