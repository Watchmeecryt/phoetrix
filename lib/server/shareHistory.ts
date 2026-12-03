import 'server-only';
import { loadGrouped } from './compare';
import { getExchangeStats } from './extra';
import { readJson, writeJson } from './store';
import type { ShareHistory, SharePoint } from '@/lib/boardTypes';
import { VENUES, VENUE_COUNT, venueHasOpenInterest, type VenueId } from '@/lib/venues';

const FILE = 'share-history.json';
export const SNAP_EVERY_MS = 60 * 60_000;
const KEEP = 24 * 120; // about 120 days of hourly points
type Saved = {
  startedAt: number | null;
  points: SharePoint[];
  oiVenues: number;
  volumeVenues: number;
  allMarkets?: boolean;
  oiOmitted?: string[];
};
const g = globalThis as unknown as { __ptShare?: Saved; __ptShareBusy?: boolean };
function state(): Saved {
  return (g.__ptShare ??= readJson<Saved>(FILE, { startedAt: null, points: [], oiVenues: 0, volumeVenues: 0 }));
}
const pct = (a: number, b: number) => (b > 0 ? (a / b) * 100 : null);

function packVenue(list: { venue: VenueId }[]) {
  return list[0].venue;
}
function oiPending(list: { extra?: { oiPending?: boolean } }[]) {
  return !!list[0]?.extra?.oiPending || list.some((m) => m.extra?.oiPending);
}

/** Take one snapshot now: Phoenix's share of open interest and volume across the compare venues. */
export async function snapshotShare(force = false): Promise<SharePoint | null> {
  const s = state();
  const last = s.points[s.points.length - 1];
  const grew = s.volumeVenues < VENUE_COUNT;
  // Take a point now if we have not yet recorded every listed market, or if the venue list has grown.
  if (!force && s.allMarkets && !grew && last && Date.now() - last.t < SNAP_EVERY_MS - 3 * 60_000) return null;
  if (g.__ptShareBusy) return null;
  g.__ptShareBusy = true;
  try {
    const gr = await loadGrouped();
    const loaded = gr.packs.filter((p): p is NonNullable<typeof p> => !!p && p.length > 0);
    if (!loaded.some((p) => packVenue(p) === 'phoenix')) return null;
    const loadedIds = new Set(loaded.map((p) => packVenue(p)));
    const missing = VENUES.filter((v) => !loadedIds.has(v.id));
    const oiBlockers = loaded.filter((p) => venueHasOpenInterest(packVenue(p)) && oiPending(p));
    const incomplete = missing.length > 0 || oiBlockers.length > 0;
    if (!force && incomplete) {
      const grewThisLoad = loaded.length > s.volumeVenues;
      const hourDue = !last || Date.now() - last.t >= SNAP_EVERY_MS - 3 * 60_000;
      // Wait for the full live list (and per-market open interest) to fill in; the warmer retries every 5 minutes.
      // After a full hour, record whatever is loaded so a missing venue cannot stall the series.
      if (!(hourDue && (grewThisLoad || !grew))) return null;
    }
    const vol = (list: typeof loaded[number]) => list.reduce((x, m) => x + m.volume24h, 0);
    const oiOf = (list: typeof loaded[number]) => list.reduce((x, m) => x + m.oiUsd, 0);
    const oiPacks = loaded.filter((p) => venueHasOpenInterest(packVenue(p)) && !oiPending(p));
    const phPack = loaded.find((p) => packVenue(p) === 'phoenix')!;
    const totalVol = loaded.reduce((x, p) => x + vol(p), 0);
    const totalOi = oiPacks.reduce((x, p) => x + oiOf(p), 0);
    // Every market Phoenix lists that at least one other venue also trades, busiest first.
    const listed = [...gr.byCanon.entries()]
      .filter(([, l]) => l.some((m) => m.venue === 'phoenix') && l.some((m) => m.venue !== 'phoenix'))
      .map(([sym, l]) => ({ sym, l, v: l.reduce((x, m) => x + m.volume24h, 0) }))
      .sort((a, b) => b.v - a.v);
    const markets: SharePoint['markets'] = {};
    for (const { sym, l } of listed) {
      const ph = l.find((m) => m.venue === 'phoenix')!;
      const oiList = l.filter((m) => venueHasOpenInterest(m.venue) && !m.extra?.oiPending);
      markets[sym] = {
        oi: pct(ph.oiUsd, oiList.reduce((x, m) => x + m.oiUsd, 0)),
        volume: pct(ph.volume24h, l.reduce((x, m) => x + m.volume24h, 0)),
      };
    }
    const point: SharePoint = { t: Date.now(), oi: pct(oiOf(phPack), totalOi), volume: pct(vol(phPack), totalVol), markets };
    const oiIds = new Set(oiPacks.map((p) => packVenue(p)));
    s.startedAt ??= point.t;
    s.oiVenues = oiPacks.length;
    s.volumeVenues = loaded.length;
    s.oiOmitted = VENUES.filter((v) => !oiIds.has(v.id)).map((v) => v.name);
    s.allMarkets = true;
    s.points.push(point);
    if (s.points.length > KEEP) s.points.splice(0, s.points.length - KEEP);
    writeJson(FILE, s);
    return point;
  } finally {
    g.__ptShareBusy = false;
  }
}

function omittedNames(s: Saved): string[] {
  // Older snapshots predate this field; fall back to venues that have no open-interest feed.
  if (s.oiOmitted && s.oiOmitted.length) return s.oiOmitted;
  return VENUES.filter((v) => !venueHasOpenInterest(v.id)).map((v) => v.name);
}

export async function getShareHistory(): Promise<ShareHistory> {
  const s = state();
  // If the live list is larger than the last point, try to record a new one now.
  if (s.volumeVenues < VENUE_COUNT) await snapshotShare();
  const latest = state();
  const stats = await getExchangeStats().catch(() => []);
  const symbols = recordedSymbols(latest.points);
  return {
    startedAt: latest.startedAt,
    everyMs: SNAP_EVERY_MS,
    venues: VENUE_COUNT,
    oiVenues: latest.oiVenues,
    volumeVenues: latest.volumeVenues,
    oiOmitted: omittedNames(latest),
    symbols,
    points: latest.points,
    phoenixDaily: stats.slice(-120).map((d) => ({ t: d.t, volume: d.volume, oi: d.oi })),
  };
}

/** Markets that have at least one recorded share, last snapshot first (busiest first), then any earlier-only names. */
function recordedSymbols(points: SharePoint[]): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  const has = (k: string) => points.some((p) => {
    const m = p.markets[k];
    return m != null && (m.oi != null || m.volume != null);
  });
  for (const p of [...points].reverse()) {
    for (const k of Object.keys(p.markets)) {
      if (!seen.has(k) && has(k)) { seen.add(k); out.push(k); }
    }
  }
  return out;
}
