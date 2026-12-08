'use client';
import { ThemeToggle } from '@/components/ThemeToggle';
import { useApi } from '@/components/useApi';
import { num, pct, usd } from '@/lib/fmt';
import type { HomeMetrics } from '@/lib/homeTypes';
import Link from 'next/link';

import { SilkGrid } from './SilkGrid';

function HourBars({ points }: { points: { t: number; v: number }[] }) {
  const max = Math.max(...points.map((p) => p.v), 1);
  if (!points.length) return <div className="land-bars empty">Volume by hour loading…</div>;
  return (
    <div className="land-bars" role="img" aria-label="Phoenix 24-hour volume by hour">
      {points.map((p) => (
        <span key={p.t} title={`${new Date(p.t).toISOString().slice(11, 16)} UTC · ${usd(p.v)}`}>
          <i style={{ height: `${Math.max(6, (p.v / max) * 100)}%` }} />
        </span>
      ))}
    </div>
  );
}

export function Landing({ initial }: { initial: HomeMetrics }) {
  const { data } = useApi<HomeMetrics>('/api/home', { initial, every: 30000 });
  const h = data ?? initial;
  const { data: dep } = useApi<{ indexed: number; total: number; last30: { net: number } }>('/api/deposits', { every: 300000 });

  const metrics = [
    { label: '24h volume', value: usd(h.volume24h) },
    { label: 'Open interest', value: usd(h.oiUsd) },
    { label: 'Active traders', value: h.activeTraders == null ? '—' : num(h.activeTraders, 0) },
    { label: '24h liquidations', value: usd(h.liquidations24h) },
    ...(dep && dep.indexed > 0 ? [{ label: 'Net deposits · 30d', value: usd(dep.last30.net), href: '/accounts' }] : []),
  ] as { label: string; value: string; href?: string }[];

  return (
    <div className="landing">
      <SilkGrid />
      <div className="landing-top">
        <img src="/logo.png" alt="" width={28} height={28} />
        <strong>Phoetrix</strong>
        <span className="sp" />
        <ThemeToggle />
      </div>
      <div className="landing-main">
        <div className="landing-board">
          <div className="land-hero">
            <img src="/logo.png" alt="Phoetrix" className="land-flame" width={132} height={132} />
            <div className="land-hero-mid">
              <div className="l">24h volume by hour</div>
              <HourBars points={h.hourly} />
            </div>
            <div className="land-movers">
              <div className="l">Top movers</div>
              {h.movers.length ? h.movers.map((m) => (
                <Link key={m.symbol} href={`/markets/${m.symbol}`} className="land-move">
                  {m.logo ? <img src={m.logo} alt="" width={18} height={18} /> : <span className="dot" />}
                  <b>{m.symbol}</b>
                  <span className={m.change24h >= 0 ? 'up' : 'down'}>{pct(m.change24h)}</span>
                </Link>
              )) : <div className="s">Waiting on markets…</div>}
            </div>
          </div>
          <div className="landing-actions">
            <Link href="/dashboard" className="land-tile land-go">
              <div className="l">Go</div>
              <div className="v">Enter dashboard</div>
              <span className="land-arrow" aria-hidden="true">→</span>
            </Link>
            <a className="land-tile land-trade" href="https://www.phoenix.trade" target="_blank" rel="noreferrer">
              <div className="l">Phoenix</div>
              <div className="v">Trade on Phoenix</div>
              <span className="land-arrow" aria-hidden="true">↗</span>
            </a>
          </div>
        </div>
        <div className="landing-metrics">
          {metrics.map((c) => c.href ? (
            <Link key={c.label} href={c.href} className="land-tile land-metric" title="Deposits minus withdrawals over the last 30 days. Opens Accounts & deposits.">
              <div className="l">{c.label}</div>
              <div className="v">{c.value}</div>
              <span className="land-arrow" aria-hidden="true">↗</span>
            </Link>
          ) : (
            <div key={c.label} className="land-tile land-metric">
              <div className="l">{c.label}</div>
              <div className="v">{c.value}</div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
