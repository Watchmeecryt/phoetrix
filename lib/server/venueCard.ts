import 'server-only';
import { cached } from './cache';
import { loadGrouped, summariesFromPacks, type Listed } from './compare';
import { getVenueVolume, peekVenueVolume, type DayBar } from './venueVolume';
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
  /** Change in the rolling 24h volume vs the prior 24h window, when we have it. */
  volumeChangePct: number | null;
  /** Last 15 UTC days of official venue volume; empty when history is not available. */
  daily: DayBar[];
};

function packFor(packs: (Listed[] | null)[], venue: VenueId): Listed[] {
  return packs.find((p) => p && p[0]?.venue === venue) ?? [];
}

export async function getVenueCards(): Promise<VenueCardData[]> {
  return cached('compare:venue-cards-v2', 20_000, async () => {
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
      for (const m of list) {
        if (!(m.oiUsd > 0) || m.extra?.oiPending) continue;
        const sector = m.sector ?? logos.get(m.canon)?.sector;
        let label = 'Crypto';
        if (sector === 'ETF') label = 'Index ETFs';
        else if (sector === 'Stocks') label = 'Stocks';
        else if (sector === 'Commodities') label = 'Commodities';
        else if (sector === 'FX') label = 'FX';
        else if (m.isRwa && !sector) label = 'RWAs';
        else if (!sector && !m.isRwa) label = 'Crypto';
        cats.set(label, (cats.get(label) ?? 0) + m.oiUsd);
      }
      const categories = [...cats.entries()].filter(([, n]) => n > 0).sort((a, b) => b[1] - a[1]).map(([label, oiUsd]) => ({ label, oiUsd }));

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
        volumeChangePct: null,
        daily: [],
      };
    });
  });
}

async function volumeFor(venue: VenueId) {
  const hit = peekVenueVolume(venue);
  if (hit) return hit;
  const pending = getVenueVolume(venue).catch((e) => {
    console.error('[vvol]', venue, e instanceof Error ? e.message : e);
    return null;
  });
  const raced = await Promise.race([
    pending,
    new Promise<null>((resolve) => setTimeout(() => resolve(null), 4000)),
  ]);
  return raced ?? peekVenueVolume(venue);
}

export async function getVenueCard(venue: VenueId): Promise<VenueCardData | null> {
  const all = await getVenueCards();
  const card = all.find((c) => c.venue === venue) ?? null;
  if (!card) return null;
  const vol = await volumeFor(venue);
  return { ...card, volumeChangePct: vol?.volumeChangePct ?? null, daily: vol?.days ?? [] };
}
