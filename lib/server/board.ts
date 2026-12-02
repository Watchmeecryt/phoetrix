import 'server-only';
import { cached, peek } from './cache';
import { getCompare, loadGrouped, type Listed } from './compare';
import { rankIn } from '@/lib/rank';
import type { Category, WinMetric, WinRow, WinsPayload } from '@/lib/boardTypes';
import type { VenueId } from '@/lib/venues';

export function categoryOf(sector: string | undefined): Category {
  switch (sector) {
    case 'Stocks': return 'Stocks';
    case 'ETF': return 'ETFs';
    case 'Commodities': return 'Commodities';
    case 'FX': return 'FX';
    default: return 'Crypto';
  }
}

const livePerp = (m: Listed) => m.fundingYearly != null && Number.isFinite(m.fundingYearly) && (m.extra?.oiPending ? true : m.oiUsd >= 10_000);

type SpreadMap = Record<string, { rank: number; of: number; leader: VenueId; bps: number }>;
const SPREAD_MARKETS = 12;

/** Live spread ranks for the busiest markets (needs one order book per venue, so only a few markets). */
export async function getSpreadRanks(): Promise<SpreadMap> {
  return cached('board:spreads2', 5 * 60_000, async () => {
    const g = await loadGrouped();
    const top = [...g.byCanon.entries()]
      .filter(([sym, list]) => list.some((m) => m.venue === 'phoenix') && new Set(list.map((m) => m.venue)).size >= 4)
      .map(([sym, list]) => ({ sym, vol: list.reduce((s, m) => s + m.volume24h, 0) }))
      .sort((a, b) => b.vol - a.vol)
      .slice(0, SPREAD_MARKETS);
    const out: SpreadMap = {};
    for (const { sym } of top) {
      try {
        const c = await getCompare(sym);
        const r = rankIn(c.rows.map((x) => ({ venue: x.venue, x: x.book?.spreadBps })), 'phoenix', 'asc');
        if (r) out[sym] = { rank: r.rank, of: r.of, leader: r.leader, bps: r.value };
      } catch (e) { console.error('[spreads]', sym, e instanceof Error ? e.message : e); }
    }
    if (!Object.keys(out).length) throw new Error('no spreads yet'); // never keep an empty result
    return out;
  }, 6 * 3600_000);
}

export async function getWins(): Promise<WinsPayload> {
  return cached('board:wins', 60_000, async () => {
    const g = await loadGrouped();
    const spreads = peek<SpreadMap>('board:spreads2')?.value ?? {};
    void getSpreadRanks().catch(() => {});
    const rows: WinRow[] = [];
    const byMetric: Record<WinMetric, number> = { fundLong: 0, fundShort: 0, spread: 0, oi: 0, volume: 0 };
    for (const [symbol, list] of g.byCanon) {
      const ph = list.find((m) => m.venue === 'phoenix');
      if (!ph || ph.mark <= 0) continue;
      const venues = new Set(list.map((m) => m.venue));
      if (venues.size < 3) continue;
      const fl = list.filter(livePerp).map((m) => ({ venue: m.venue, x: m.fundingYearly }));
      const oi = list.filter((m) => !m.extra?.oiPending && m.oiUsd > 0).map((m) => ({ venue: m.venue, x: m.oiUsd }));
      const vol = list.filter((m) => m.volume24h > 0).map((m) => ({ venue: m.venue, x: m.volume24h }));
      const ranks: WinRow['ranks'] = {};
      const leaders: WinRow['leaders'] = {};
      const put = (k: WinMetric, r: ReturnType<typeof rankIn>) => { if (r && r.of >= 3) { ranks[k] = { rank: r.rank, of: r.of }; leaders[k] = r.leader; } };
      if (livePerp(ph)) { put('fundLong', rankIn(fl, 'phoenix', 'asc')); put('fundShort', rankIn(fl, 'phoenix', 'desc')); }
      put('oi', rankIn(oi, 'phoenix', 'desc'));
      put('volume', rankIn(vol, 'phoenix', 'desc'));
      const sp = spreads[symbol];
      if (sp && sp.of >= 3) { ranks.spread = { rank: sp.rank, of: sp.of }; leaders.spread = sp.leader; }
      const rk = Object.values(ranks);
      const wins = rk.filter((r) => r.rank === 1).length;
      const top3 = rk.filter((r) => r.rank <= 3 && r.rank < r.of).length;
      for (const k of Object.keys(ranks) as WinMetric[]) if (ranks[k]!.rank === 1) byMetric[k]++;
      if (!top3) continue;
      rows.push({
        symbol, name: g.logos.get(symbol)?.name, logo: g.logos.get(symbol)?.logo, category: categoryOf(g.logos.get(symbol)?.sector),
        venueCount: venues.size,
        phoenix: { mark: ph.mark, oiUsd: ph.oiUsd, volume24h: ph.volume24h, fundingYearly: ph.fundingYearly, spreadBps: sp?.bps ?? null },
        ranks, leaders, wins, top3,
      });
    }
    rows.sort((a, b) => b.wins - a.wins || b.top3 - a.top3 || b.phoenix.volume24h - a.phoenix.volume24h);
    return {
      at: Date.now(), venueCount: g.packs.filter((p) => p && p.length).length,
      totals: { markets: rows.length, wins: rows.filter((r) => r.wins > 0).length, byMetric },
      spreadMarkets: Object.keys(spreads), rows,
    };
  }, 6 * 3600_000);
}
