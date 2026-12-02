import { getCompare } from '@/lib/server/compare';
import { rankIn } from '@/lib/rank';
import { v1error, v1json } from '@/lib/server/v1';
import { VENUE_BY_ID } from '@/lib/venues';
export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  const symbol = (new URL(req.url).searchParams.get('symbol') || 'BTC').trim().slice(0, 24);
  if (!/^[A-Za-z0-9._:-]+$/.test(symbol)) return v1error('symbol may only contain letters, digits and . _ : -');
  try {
    const c = await getCompare(symbol);
    const rows = c.rows;
    const pos = (f: (r: (typeof rows)[number]) => number | null | undefined, dir: 'asc' | 'desc') => {
      const r = rankIn(rows.map((x) => ({ venue: x.venue, x: f(x) })).filter((x) => x.x != null && x.x !== 0), 'phoenix', dir);
      return r ? { rank: r.rank, of: r.of, leader: r.leader } : null;
    };
    const f = rows.filter((r) => r.fundingYearly != null);
    const lo = f.length > 1 ? f.reduce((a, b) => (b.fundingYearly! < a.fundingYearly! ? b : a)) : null;
    const hi = f.length > 1 ? f.reduce((a, b) => (b.fundingYearly! > a.fundingYearly! ? b : a)) : null;
    return v1json(req, {
      version: 1,
      symbol: c.selected,
      requested: symbol,
      updatedAt: new Date(c.at).toISOString(),
      phoenixListed: rows.some((r) => r.venue === 'phoenix'),
      phoenixRanks: {
        openInterest: pos((r) => r.oiUsd, 'desc'),
        volume24h: pos((r) => r.volume24h, 'desc'),
        spread: pos((r) => r.book?.spreadBps, 'asc'),
        fundingCheapestForLongs: pos((r) => r.fundingYearly, 'asc'),
        fundingBestForShorts: pos((r) => r.fundingYearly, 'desc'),
      },
      fundingSpread: lo && hi ? { longVenue: lo.venue, shortVenue: hi.venue, gapYearlyPct: hi.fundingYearly! - lo.fundingYearly! } : null,
      venues: rows.map((r) => ({
        id: r.venue, name: VENUE_BY_ID[r.venue].name, nativeSymbol: r.native, markPrice: r.mark,
        volume24hUsd: r.volume24h, openInterestUsd: r.oiUsd, fundingYearlyPct: r.fundingYearly, fundingHourlyPct: r.fundingHourly,
        spreadBps: r.book?.spreadBps ?? null, takerFeeBps: r.fees?.takerBps ?? null, makerFeeBps: r.fees?.makerBps ?? null, feeSource: r.fees?.source ?? null, slippage100kBps: r.book?.slip100k ?? null, note: r.bookNote ?? null,
      })),
      notListedOn: c.notListed,
      markets: c.markets.map((m) => m.symbol),
    }, 20);
  } catch { return v1error('Venue data is not available right now. Try again shortly.', 502); }
}
