'use client';
import Link from 'next/link';
import { useApi } from './useApi';
import type { MarketRow } from '@/lib/types';
import { pct, price } from '@/lib/fmt';

export function Ticker() {
  const { data } = useApi<MarketRow[]>('/api/markets', { every: 10000 });
  const rows = (data ?? []).filter((r) => r.mark > 0).slice(0, 24);
  if (!rows.length) return <div className="ticker" aria-hidden />;
  const items = [...rows, ...rows];
  return (
    <div className="ticker" aria-label="Market prices">
      <div className="ticker-track">
        {items.map((r, i) => (
          <Link key={i} href={`/markets/${r.symbol}`} tabIndex={i >= rows.length ? -1 : 0}>
            <b>{r.symbol}</b>
            <span className="mono">{price(r.mark)}</span>
            <span className={`mono ${r.change24h >= 0 ? 'up' : 'down'}`}>{pct(r.change24h)}</span>
          </Link>
        ))}
      </div>
    </div>
  );
}
