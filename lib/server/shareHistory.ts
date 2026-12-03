import 'server-only';
import { loadGrouped } from './compare';
import { getExchangeStats } from './extra';
import { readJson, writeJson } from './store';
import type { ShareHistory, SharePoint } from '@/lib/boardTypes';

const FILE = 'share-history.json';
export const SNAP_EVERY_MS = 60 * 60_000;
const KEEP = 24 * 120; // about 120 days of hourly points
type Saved = { startedAt: number | null; points: SharePoint[]; oiVenues: number; volumeVenues: number; allMarkets?: boolean };
const g = globalThis as unknown as { __ptShare?: Saved; __ptShareBusy?: boolean };
function state(): Saved {
  return (g.__ptShare ??= readJson<Saved>(FILE, { startedAt: null, points: [], oiVenues: 0, volumeVenues: 0 }));
}
const pct = (a: number, b: number) => (b > 0 ? (a / b) * 100 : null);

/** Take one snapshot now: Phoenix's share of open interest and volume across the compare venues. */
export async function snapshotShare(force = false): Promise<SharePoint | null> {
  const s = state();
  const last = s.points[s.points.length - 1];
  // Take a point now if we have not yet recorded every listed market.
  if (!force && s.allMarkets && last && Date.now() - last.t < SNAP_EVERY_MS - 3 * 60_000) return null;
  if (g.__ptShareBusy) return null;
  g.__ptShareBusy = true;
  try {
    const gr = await loadGrouped();
    const loaded = gr.packs.filter((p): p is NonNullable<typeof p> => !!p && p.length > 0);
    if (!loaded.some((p) => p[0].venue === 'phoenix')) return null;
    const vol = (list: typeof loaded[number]) => list.reduce((x, m) => x + m.volume24h, 0);
    const oiOf = (list: typeof loaded[number]) => list.reduce((x, m) => x + m.oiUsd, 0);
    const oiPacks = loaded.filter((p) => !p[0].extra?.oiPending);
    const phPack = loaded.find((p) => p[0].venue === 'phoenix')!;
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
      const oiList = l.filter((m) => !m.extra?.oiPending);
      markets[sym] = {
        oi: pct(ph.oiUsd, oiList.reduce((x, m) => x + m.oiUsd, 0)),
        volume: pct(ph.volume24h, l.reduce((x, m) => x + m.volume24h, 0)),
      };
    }
    const point: SharePoint = { t: Date.now(), oi: pct(oiOf(phPack), totalOi), volume: pct(vol(phPack), totalVol), markets };
    s.startedAt ??= point.t;
    s.oiVenues = oiPacks.length;
    s.volumeVenues = loaded.length;
    s.allMarkets = true;
    s.points.push(point);
    if (s.points.length > KEEP) s.points.splice(0, s.points.length - KEEP);
    writeJson(FILE, s);
    return point;
  } finally {
    g.__ptShareBusy = false;
  }
}

export async function getShareHistory(): Promise<ShareHistory> {
  const s = state();
  const stats = await getExchangeStats().catch(() => []);
  const symbols = recordedSymbols(s.points);
  return {
    startedAt: s.startedAt, everyMs: SNAP_EVERY_MS, oiVenues: s.oiVenues, volumeVenues: s.volumeVenues, symbols, points: s.points,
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
