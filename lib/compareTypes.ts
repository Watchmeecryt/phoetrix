import type { VenueId } from './venues';

export type FeeInfo = { makerBps: number; takerBps: number; source: string };
export type BookMetrics = {
  mid: number;
  spreadBps: number;
  depth10: number;
  depth25: number;
  depth50: number;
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
  fees: FeeInfo;
  book?: BookMetrics | null;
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
  fees: FeeInfo;
};
export type Lead = { metric: string; venue: VenueId; value: string; detail: string };
export type ComparePayload = {
  at: number;
  venues: VenueSummary[];
  markets: SharedMarket[];
  selected: string;
  rows: VenueMarket[];
  leads: Lead[];
};

