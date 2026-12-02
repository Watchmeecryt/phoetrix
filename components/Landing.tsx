'use client';
import { ThemeToggle } from '@/components/ThemeToggle';
import { useApi } from '@/components/useApi';
import { num, signedUsd, usd } from '@/lib/fmt';
import type { HomeMetrics } from '@/lib/homeTypes';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { SilkGrid } from './SilkGrid';

function shortAddr(a: string) {
  return a.length > 10 ? `${a.slice(0, 4)}…${a.slice(-4)}` : a;
}

export function Landing({ initial }: { initial: HomeMetrics }) {
  const { data } = useApi<HomeMetrics>('/api/home', { initial, every: 30000 });
  const h = data ?? initial;

  const cards: { label: string; value: string; sub?: ReactNode }[] = [
    { label: '24h volume', value: usd(h.volume24h) },
    { label: 'Open interest', value: usd(h.oiUsd) },
    { label: 'Active traders', value: h.activeTraders == null ? '—' : num(h.activeTraders, 0), sub: 'traded in the last 24 hours' },
    { label: '24h liquidations', value: usd(h.liquidations24h) },
    {
      label: 'Markets live',
      value: h.marketCount == null ? '—' : num(h.marketCount, 0),
      sub: h.topTrader ? (
        <>
          <img className="av" src={`/api/avatar/${h.topTrader.user}`} alt="" width={28} height={28} />
          Top trader {shortAddr(h.topTrader.user)} · {signedUsd(h.topTrader.pnl)} today
        </>
      ) : 'Phoenix perps',
    },
  ];

  return (
    <div className="landing">
      <SilkGrid />
      <div className="landing-top">
        <img src="/logo.png" alt="" width={28} height={28} />
        <strong>Phoetrix</strong>
        <span className="sp" />
        <ThemeToggle />
        <a className="btn primary hide-sm" href="https://www.phoenix.trade" target="_blank" rel="noreferrer">Trade ↗</a>
      </div>
      <div className="landing-main">
        <div className="landing-brand">
          <img src="/logo.png" alt="Phoetrix" width={72} height={72} />
          <h1>Phoenix perps, clearly.</h1>
          <p>Live volume, open interest, funding, risk and traders across every Phoenix market on Solana.</p>
        </div>
        <div className="landing-metrics">
          {cards.map((c) => (
            <div key={c.label} className="lm-card">
              <div className="l">{c.label}</div>
              <div className="v">{c.value}</div>
              {c.sub ? <div className="s">{c.sub}</div> : <div className="s">&nbsp;</div>}
            </div>
          ))}
        </div>
        <Link href="/dashboard" className="landing-go">Open dashboard</Link>
      </div>
    </div>
  );
}
