import type { VenueId } from './venues';

export type Rank = { rank: number; of: number };
export type WinMetric = 'fundLong' | 'fundShort' | 'spread' | 'oi' | 'volume';
export const WIN_METRICS: { id: WinMetric; label: string; short: string; tip: string }[] = [
  { id: 'fundLong', label: 'Cheapest funding for longs', short: 'Longs', tip: 'Rank of Phoenix by yearly funding, lowest first. #1 means a long position pays the least (or earns the most) on Phoenix.' },
  { id: 'fundShort', label: 'Best funding for shorts', short: 'Shorts', tip: 'Rank of Phoenix by yearly funding, highest first. #1 means a short position earns the most (or pays the least) on Phoenix.' },
  { id: 'spread', label: 'Tightest spread', short: 'Spread', tip: 'Rank of Phoenix by order-book spread, tightest first. Measured live on the busiest markets only.' },
  { id: 'oi', label: 'Open interest', short: 'OI', tip: 'Rank of Phoenix by open interest, largest first, among venues that publish open interest.' },
  { id: 'volume', label: 'Volume', short: 'Volume', tip: 'Rank of Phoenix by 24-hour volume, largest first.' },
];
export const CATEGORIES = ['Crypto', 'Stocks', 'ETFs', 'Commodities', 'FX'] as const;
export type Category = (typeof CATEGORIES)[number];

export type WinRow = {
  symbol: string;
  name?: string;
  logo?: string | null;
  category: Category;
  venueCount: number;
  phoenix: { mark: number; oiUsd: number; volume24h: number; fundingYearly: number | null; spreadBps: number | null };
  ranks: Partial<Record<WinMetric, Rank>>;
  /** Venue in first place for each metric (Phoenix itself when it leads). */
  leaders: Partial<Record<WinMetric, VenueId>>;
  /** Number of metrics where Phoenix is #1, and where it is in the top 3. */
  wins: number;
  top3: number;
};
export type WinsPayload = {
  at: number;
  venueCount: number;
  totals: { markets: number; wins: number; byMetric: Record<WinMetric, number> };
  spreadMarkets: string[];
  rows: WinRow[];
};

/** One point of Phoenix's share of the compare venues, in percent. */
export type SharePoint = { t: number; oi: number | null; volume: number | null; markets: Record<string, { oi: number | null; volume: number | null }> };
export type ShareHistory = {
  startedAt: number | null;
  everyMs: number;
  /** Venues in the live compare list (lib/venues). */
  venues: number;
  /** Venues counted in each total on the latest point. */
  oiVenues: number;
  volumeVenues: number;
  /** Display names of listed venues left out of the open-interest total. */
  oiOmitted: string[];
  symbols: string[];
  points: SharePoint[];
  /** Phoenix-only daily history from Phoenix's own exchange stats (not a share). */
  phoenixDaily: { t: number; volume: number; oi: number }[];
};

/** Funding gap between Phoenix and the venue whose funding is furthest from it, for one market. */
export type GapNow = {
  symbol: string;
  name?: string;
  phoenixYearly: number;
  otherVenue: VenueId;
  otherYearly: number;
  longVenue: VenueId;
  shortVenue: VenueId;
  gapYearly: number;
  venues: { venue: VenueId; yearly: number }[];
};
