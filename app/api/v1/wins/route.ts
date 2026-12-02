import { getWins } from '@/lib/server/board';
import { CATEGORIES, type WinMetric } from '@/lib/boardTypes';
import { v1error, v1json } from '@/lib/server/v1';
export const dynamic = 'force-dynamic';

const METRICS: WinMetric[] = ['fundLong', 'fundShort', 'spread', 'oi', 'volume'];
export async function GET(req: Request) {
  const q = new URL(req.url).searchParams;
  const category = q.get('category');
  const metric = q.get('metric') as WinMetric | null;
  const top = q.get('top') === '3' ? 3 : 1;
  const limit = Math.min(200, Math.max(1, Number(q.get('limit')) || 50));
  const offset = Math.max(0, Number(q.get('offset')) || 0);
  if (category && !(CATEGORIES as readonly string[]).includes(category)) return v1error(`category must be one of ${CATEGORIES.join(', ')}`);
  if (metric && !METRICS.includes(metric)) return v1error(`metric must be one of ${METRICS.join(', ')}`);
  try {
    const w = await getWins();
    let rows = w.rows.filter((r) => (!category || r.category === category) && (metric ? (() => { const k = r.ranks[metric]; return !!k && k.rank <= top && (top === 1 || k.rank < k.of); })() : top === 1 ? r.wins > 0 : r.top3 > 0));
    const total = rows.length;
    rows = rows.slice(offset, offset + limit);
    return v1json(req, {
      version: 1, updatedAt: new Date(w.at).toISOString(), venues: w.venueCount, filter: { category, metric, top }, total, offset, limit,
      note: 'Ranks: 1 is best. fundLong = cheapest funding for longs, fundShort = best funding for shorts. spread is measured only on the busiest markets (spreadMarkets). oi ranks leave out venues with no bulk open-interest feed.',
      spreadMarkets: w.spreadMarkets,
      markets: rows.map((r) => ({ symbol: r.symbol, name: r.name, category: r.category, venuesListing: r.venueCount, wins: r.wins, top3: r.top3, ranks: r.ranks, leaders: r.leaders, phoenix: r.phoenix })),
    }, 60);
  } catch { return v1error('Venue data is not available right now. Try again shortly.', 502); }
}
