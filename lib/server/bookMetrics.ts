import type { BookMetrics } from '@/lib/compareTypes';

export type Lvl = { px: number; qty: number };

export function bookMetrics(bids: Lvl[], asks: Lvl[]): BookMetrics | null {
  if (!bids.length || !asks.length) return null;
  bids = [...bids].sort((a, b) => b.px - a.px);
  asks = [...asks].sort((a, b) => a.px - b.px);
  const mid = (bids[0].px + asks[0].px) / 2;
  if (!(mid > 0)) return null;
  const spreadBps = ((asks[0].px - bids[0].px) / mid) * 10_000;
  const depth = (bps: number) => {
    const lo = mid * (1 - bps / 10_000);
    const hi = mid * (1 + bps / 10_000);
    let u = 0;
    for (const l of bids) { if (l.px < lo) break; u += l.px * l.qty; }
    for (const l of asks) { if (l.px > hi) break; u += l.px * l.qty; }
    return u;
  };
  const slip = (notional: number) => {
    let remain = notional;
    let cost = 0;
    let base = 0;
    for (const l of asks) {
      const level = l.px * l.qty;
      const take = Math.min(remain, level);
      cost += take;
      base += take / l.px;
      remain -= take;
      if (remain <= 1e-6) break;
    }
    if (remain > 1e-6 || base <= 0) return null;
    return ((cost / base - mid) / mid) * 10_000;
  };
  return { mid, spreadBps, depth10: depth(10), depth25: depth(25), depth50: depth(50), slip10k: slip(10_000), slip100k: slip(100_000), slip1m: slip(1_000_000) };
}
