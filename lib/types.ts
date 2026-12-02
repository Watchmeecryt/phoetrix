export type MarketRow = {
  symbol: string;
  name: string;
  logo: string | null;
  assetClass: string;
  status: string;
  mark: number;
  oracle: number | null;
  prevDay: number;
  change24h: number; // percent
  volume24h: number; // USD
  oiBase: number;
  oiUsd: number;
  fundingHourly: number; // percent per hour
  funding8h: number; // percent per 8h
  fundingApr: number; // percent per year
  maxLeverage: number;
  takerFee: number;
  makerFee: number;
};

export type Fill = {
  symbol: string;
  side: 'buy' | 'sell';
  size: number;
  price: number;
  notional: number;
  time: string;
  sig: string;
  kind: string; // Phoenix instruction type, e.g. PlaceMarketOrder
};

export type Book = { symbol: string; bids: [number, number][]; asks: [number, number][]; mid: number | null; slot?: number };

export type VolumeSeries = {
  ready: boolean;
  updatedAt: string | null;
  startMs: number;
  marketsLoaded: number;
  marketCount: number;
  daily: { t: number; v: number }[];
  hourly: { t: number; v: number }[];
  bySymbol: Record<string, number>; // all-time per market
  total: number;
};

export type LeaderEntry = {
  rank: number;
  user: string;
  value: number;
  pnl: Record<Window, number>;
  roi: Record<Window, number>;
  vol: Record<Window, number>;
};
export type Window = '1d' | '7d' | '30d' | 'all';
