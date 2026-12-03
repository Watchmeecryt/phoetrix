import type { VenueId } from './venues';

export type FeeInfo = { makerBps: number; takerBps: number; source: string };
export type BookMetrics = {
  mid: number;
  spreadBps: number;
  /** Notional within ±10/25/50 bps of mid; null where the venue publishes no order book (quote-based venues). */
  depth10: number | null;
  depth25: number | null;
  depth50: number | null;
  slip10k: number | null;
  slip100k: number | null;
  slip1m: number | null;
};
export type VenueMarket = {
  venue: VenueId;
  native: string;
  mark: number;
  volume24h: number;
  oiUsd: number;
  fundingHourly: number | null;
  fundingYearly: number | null;
  fees: FeeInfo | null;
  /** Long and short open interest in USD, where the venue reports the split. */
  longOiUsd?: number | null;
  shortOiUsd?: number | null;
  book?: BookMetrics | null;
  /** Short plain note about how this venue's book or quotes should be read. */
  bookNote?: string | null;
};
export type SharedMarket = {
  symbol: string;
  name?: string;
  logo?: string | null;
  sector?: string;
  venues: VenueId[];
};
export type VenueSummary = {
  venue: VenueId;
  volume24h: number;
  oiUsd: number | null;
  marketCount: number;
  rwaCount: number | null;
  fees: FeeInfo | null;
};
export type Lead = { metric: string; venue: VenueId; value: string; detail: string };
export type FundingGap = {
  symbol: string;
  name?: string;
  logo?: string | null;
  phoenixYearly: number;
  otherVenue: VenueId;
  otherYearly: number;
  longVenue: VenueId;
  shortVenue: VenueId;
  gapYearly: number;
};
export type ComparePayload = {
  at: number;
  /** all = totals across every market; token = one selected market. */
  scope?: 'all' | 'token';
  venues: VenueSummary[];
  markets: SharedMarket[];
  selected: string;
  rows: VenueMarket[];
  leads: Lead[];
  /** Venues whose data loaded but that do not list the selected market. */
  notListed: VenueId[];
  /** Assets where Phoenix's yearly funding differs most from another venue's. */
  gaps: FundingGap[];
};

