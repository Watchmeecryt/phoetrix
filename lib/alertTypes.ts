export type AlertType = 'gap' | 'discount' | 'bestLong' | 'bestShort' | 'rank1';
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
export const ALERT_TYPES: { id: AlertType; label: string; hint: string; unit?: string; min?: number; max?: number; step?: number; def?: number }[] = [
  { id: 'gap', label: 'Funding gap', hint: 'Phoenix funding differs from another venue by at least this much per year.', unit: '% / year', min: 0.5, max: 500, step: 0.5, def: 10 },
  { id: 'discount', label: 'Cheapest price', hint: 'Phoenix has the lowest price of all venues, at least this far below the next-lowest.', unit: 'bps', min: 0.5, max: 500, step: 0.5, def: 5 },
  { id: 'bestLong', label: 'Best funding for longs', hint: 'Phoenix becomes the cheapest venue to hold a long position.' },
  { id: 'bestShort', label: 'Best funding for shorts', hint: 'Phoenix becomes the best venue to hold a short position.' },
  { id: 'rank1', label: 'Phoenix becomes #1', hint: 'Phoenix moves into first place for spread, open interest or volume.' },
];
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
