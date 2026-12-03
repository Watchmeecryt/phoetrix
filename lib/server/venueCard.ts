import 'server-only';
import { cached } from './cache';
import { loadGrouped, summariesFromPacks, type Listed } from './compare';
import { categoryOf } from './board';
import { rankIn } from '@/lib/rank';
import { VENUE_BY_ID, type VenueGroup, type VenueId } from '@/lib/venues';

export type VenueCardMarket = { symbol: string; value: number };
export type VenueCardCategory = { label: string; oiUsd: number };
export type VenueCardData = {
  venue: VenueId;
  name: string;
  color: string;
  group: VenueGroup;
  at: number;
  volume24h: number;
  oiUsd: number | null;
  marketCount: number;
  rwaCount: number | null;
  volumeRank: { rank: number; of: number } | null;
  oiRank: { rank: number; of: number } | null;
  volumeSharePct: number | null;
  oiSharePct: number | null;
  /** Top markets by open interest, or by 24h volume when the venue has no all-market OI. */
  top: { by: 'oi' | 'volume'; markets: VenueCardMarket[] };
  categories: VenueCardCategory[];
};

function packFor(packs: (Listed[] | null)[], venue: VenueId): Listed[] {
  return packs.find((p) => p && p[0]?.venue === venue) ?? [];
}

export async function getVenueCards(): Promise<VenueCardData[]> {
  return cached('compare:venue-cards', 20_000, async () => {
    const { packs, logos, byCanon } = await loadGrouped();
    const venues = summariesFromPacks(packs);
    const at = Date.now();
    const listedByVenue = new Map<VenueId, Listed[]>();
    for (const list of byCanon.values()) {
      for (const m of list) {
        const arr = listedByVenue.get(m.venue) ?? [];
        arr.push(m);
        listedByVenue.set(m.venue, arr);
      }
    }
    const volRankables = venues.map((v) => ({ venue: v.venue, x: v.volume24h > 0 ? v.volume24h : null }));
    const oiRankables = venues.map((v) => ({ venue: v.venue, x: v.oiUsd != null && v.oiUsd > 0 ? v.oiUsd : null }));
    const totalVol = venues.reduce((s, v) => s + (v.volume24h > 0 ? v.volume24h : 0), 0);
    const totalOi = venues.reduce((s, v) => s + (v.oiUsd != null && v.oiUsd > 0 ? v.oiUsd : 0), 0);

    return venues.map((v) => {
      const list = listedByVenue.get(v.venue) ?? packFor(packs, v.venue);
      const volumeRank = rankIn(volRankables, v.venue, 'desc');
      const oiRank = v.oiUsd != null ? rankIn(oiRankables, v.venue, 'desc') : null;
      const volumeSharePct = totalVol > 0 && v.volume24h > 0 ? (v.volume24h / totalVol) * 100 : null;
      const oiSharePct = totalOi > 0 && v.oiUsd != null && v.oiUsd > 0 ? (v.oiUsd / totalOi) * 100 : null;

      const topOi = list.filter((m) => m.oiUsd > 0 && !m.extra?.oiPending).sort((a, b) => b.oiUsd - a.oiUsd).slice(0, 5)
        .map((m) => ({ symbol: m.canon || m.native, value: m.oiUsd }));
      const topVol = list.filter((m) => m.volume24h > 0).sort((a, b) => b.volume24h - a.volume24h).slice(0, 5)
        .map((m) => ({ symbol: m.canon || m.native, value: m.volume24h }));
      const top = topOi.length ? { by: 'oi' as const, markets: topOi } : { by: 'volume' as const, markets: topVol };

      const cats = new Map<string, number>();
      let classified = 0;
      for (const m of list) {
        if (!(m.oiUsd > 0) || m.extra?.oiPending) continue;
        const sector = m.sector ?? logos.get(m.canon)?.sector;
        const label = sector ? categoryOf(sector) : (m.isRwa ? 'RWAs' : null);
        if (!label) continue;
        cats.set(label, (cats.get(label) ?? 0) + m.oiUsd);
        classified += m.oiUsd;
      }
      const categories = v.oiUsd && v.oiUsd > 0 && classified / v.oiUsd >= 0.5
        ? [...cats.entries()].filter(([, n]) => n > 0).sort((a, b) => b[1] - a[1]).map(([label, oiUsd]) => ({ label, oiUsd }))
        : [];

      const meta = VENUE_BY_ID[v.venue];
      return {
        venue: v.venue,
        name: meta.name,
        color: meta.color || '#FF7A00',
        group: meta.group,
        at,
        volume24h: v.volume24h,
        oiUsd: v.oiUsd,
        marketCount: v.marketCount,
        rwaCount: v.rwaCount,
        volumeRank: volumeRank ? { rank: volumeRank.rank, of: volumeRank.of } : null,
        oiRank: oiRank ? { rank: oiRank.rank, of: oiRank.of } : null,
        volumeSharePct,
        oiSharePct,
        top,
        categories,
      };
    });
  });
}

export async function getVenueCard(venue: VenueId): Promise<VenueCardData | null> {
  const all = await getVenueCards();
  return all.find((c) => c.venue === venue) ?? null;
}
