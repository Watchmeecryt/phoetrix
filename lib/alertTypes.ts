export type AlertType = 'gap' | 'discount' | 'bestLong' | 'bestShort' | 'rank1' | 'move' | 'flip' | 'oiJump' | 'liq' | 'whale' | 'oiCap';
export type RankMetric = 'spread' | 'oi' | 'volume';
export type PublicRule = { id: string; type: AlertType; symbol: string; threshold?: number; metric?: RankMetric; cooldownMin: number; lastSentAt?: number };
export type PublicConfig = {
  id: string;
  bot: { username: string; name: string };
  chat: { id: string; name: string } | null;
  active: boolean;
  rules: PublicRule[];
  lastError?: string;
};
export const ALERT_TYPES: { id: AlertType; group: 'venues' | 'market'; label: string; hint: string; unit?: string; min?: number; max?: number; step?: number; def?: number }[] = [
  { id: 'gap', group: 'venues', label: 'Funding gap', hint: 'Phoenix funding differs from another venue by at least this much per year.', unit: '% / year', min: 0.5, max: 500, step: 0.5, def: 10 },
  { id: 'discount', group: 'venues', label: 'Cheapest price', hint: 'Phoenix has the lowest price of all venues, at least this far below the next-lowest.', unit: 'bps', min: 0.5, max: 500, step: 0.5, def: 5 },
  { id: 'bestLong', group: 'venues', label: 'Best funding for longs', hint: 'Phoenix becomes the cheapest venue to hold a long position.' },
  { id: 'bestShort', group: 'venues', label: 'Best funding for shorts', hint: 'Phoenix becomes the best venue to hold a short position.' },
  { id: 'rank1', group: 'venues', label: 'Phoenix becomes #1', hint: 'Phoenix moves into first place for spread, open interest or volume.' },
  { id: 'move', group: 'market', label: 'Big price move', hint: 'The Phoenix price moves up or down by more than this in one hour.', unit: '% in 1 hour', min: 0.1, max: 100, step: 0.1, def: 3 },
  { id: 'flip', group: 'market', label: 'Funding flip', hint: 'Phoenix funding changes sign: longs start getting paid instead of paying, or the other way round.' },
  { id: 'oiJump', group: 'market', label: 'Open interest jump', hint: 'Open interest on Phoenix grows by more than this in one hour.', unit: '% in 1 hour', min: 0.1, max: 1000, step: 0.5, def: 10 },
  { id: 'liq', group: 'market', label: 'Liquidation spike', hint: 'More than this much is liquidated on the market within one hour.', unit: '$ in 1 hour', min: 100, max: 1_000_000_000, step: 1000, def: 50000 },
  { id: 'whale', group: 'market', label: 'Whale trade', hint: 'A single fill bigger than this is traded on the market.', unit: '$ in one fill', min: 1000, max: 1_000_000_000, step: 1000, def: 100000 },
  { id: 'oiCap', group: 'market', label: 'Near the open-interest cap', hint: 'Open interest on the market is above this share of Phoenix’s cap for it.', unit: '% of cap', min: 1, max: 100, step: 1, def: 90 },
];
export const ALERT_GROUPS = { venues: 'Phoenix against other venues', market: 'Phoenix market activity' } as const;
export const RANK_METRICS: { id: RankMetric; label: string }[] = [
  { id: 'spread', label: 'Tightest spread' },
  { id: 'oi', label: 'Open interest' },
  { id: 'volume', label: 'Volume' },
];
export const COOLDOWNS = [
  { v: 15, l: '15 minutes' },
  { v: 60, l: '1 hour' },
  { v: 360, l: '6 hours' },
  { v: 1440, l: '24 hours' },
];
export const MAX_RULES = 10;
