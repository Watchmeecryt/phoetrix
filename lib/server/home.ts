import 'server-only';
import { getLeaderboard, getPulse } from './phoenix';
import { getTraderStats } from './extra';
import { getLiquidations } from './liqs';

import type { HomeMetrics } from '@/lib/homeTypes';
export type { HomeMetrics };

export async function getHome(): Promise<HomeMetrics> {
  const [pulse, traders] = await Promise.all([
    getPulse().catch(() => null),
    getTraderStats().catch(() => null),
  ]);
  const liq = getLiquidations();
  let topTrader: HomeMetrics['topTrader'] = null;
  try {
    const lb = await getLeaderboard({ window: '1d', sort: 'pnl', page: 1, size: 1 });
    const r = lb.rows[0];
    if (r) topTrader = { user: r.user, pnl: r.pnl['1d'] };
  } catch { /* leave null */ }
  return {
    volume24h: pulse?.kpis.volume24h ?? null,
    oiUsd: pulse?.kpis.oiUsd ?? null,
    marketCount: pulse?.kpis.activeCount ?? pulse?.kpis.marketCount ?? null,
    activeTraders: traders?.active1d ?? null,
    liquidations24h: liq.ready ? liq.total : null,
    topTrader,
    hourly: pulse?.volume.hourly ?? [],
    movers: (pulse?.gainers ?? []).slice(0, 3).map((m) => ({ symbol: m.symbol, logo: m.logo, change24h: m.change24h })),
    at: Date.now(),
  };
}
