// Keeps every page's data hot: prewarms at boot and refreshes on a schedule, all at
// background priority so user requests always go first.
import { runBg, type BgPrio } from './cache';
import { backfillFunding, getCandles, getCatalog, getFundingBoard, getFundingHistory, getMarkets, getPulse, getTrader, loadLeadersPublic, getLeaderboard } from './phoenix';
import { getCompare, getCompareAll, refreshOpenInterest } from './compare';
import { refreshVenueVolumes } from './venueVolume';
import { getSpreadRanks } from './board';
import { snapshotShare } from './shareHistory';
import { snapshotDaily, getVolumeShare, getOiShare, getMarketExtras } from './growth';
import { updateDeposits } from './deposits';
import { checkAlerts } from './alerts';
import { sampleMarkets } from './alertData';
import { getAnalytics, getExchangeStats, getGlobal, getLlama, getMarketVolumes, getTraderStats } from './extra';

const CANDLE_LIMIT = { '1h': 168, '15m': 192, '1d': 120 } as const;
const g = globalThis as unknown as { __ptWarm?: boolean };

function every(ms: number, delay: number, fn: () => Promise<unknown>, prio: BgPrio = 2) {
  let busy = false;
  const run = async () => {
    if (busy) return;
    busy = true;
    try { await runBg(fn, prio); } catch { /* next tick retries */ } finally { busy = false; }
  };
  setTimeout(() => { void run(); setInterval(() => void run(), ms).unref?.(); }, delay).unref?.();
}

async function bySymbolVolume() {
  const ms = await getMarkets();
  return [...ms].sort((a, b) => b.volume24h - a.volume24h).map((m) => m.symbol);
}

async function pool<T>(items: T[], n: number, fn: (x: T) => Promise<unknown>) {
  let i = 0;
  await Promise.all(Array.from({ length: n }, async () => { while (i < items.length) await fn(items[i++]).catch(() => {}); }));
}

export function startWarm() {
  if (g.__ptWarm) return;
  g.__ptWarm = true;

  // Default Funding history selection (top names by volume) + 1h candles/premium for the same set, first.
  every(3 * 60_000, 1_500, async () => {
    const syms = (await bySymbolVolume()).slice(0, 8);
    await pool(syms, 2, (s) => backfillFunding(s));
    await pool(syms, 2, (s) => getCandles(s, '1h', CANDLE_LIMIT['1h']));
  }, 1);
  // Page-level aggregates. getMarketVolumes also prewarms the Overview volume explorer (top 30 daily series for Top 30 / All).
  every(60_000, 1_000, () => Promise.allSettled([getCatalog(), getMarkets(), getPulse(), getExchangeStats(), getAnalytics(), getMarketVolumes(), getFundingBoard()]));
  // 5-minute closes for realised vol / correlation (top names + a few stocks) and the Compare board.
  every(5 * 60_000, 8_000, async () => {
    const all = await getMarkets();
    const byVol = [...all].filter((m) => m.volume24h > 0).sort((a, b) => b.volume24h - a.volume24h);
    const rwa = new Set(['Stocks', 'ETF', 'Commodities']);
    const mix = [...byVol.filter((m) => !rwa.has(m.sector)).slice(0, 5), ...byVol.filter((m) => rwa.has(m.sector)).slice(0, 3)];
    const seen = new Set<string>();
    const syms: string[] = [];
    for (const m of [...byVol.slice(0, 8), ...mix]) if (!seen.has(m.symbol)) { seen.add(m.symbol); syms.push(m.symbol); }
    await pool(syms, 2, (s) => getCandles(s, '5m', 600));
    await getAnalytics();
  });
  // Binance and Aster only publish OI per market; fill those totals in the background.
  every(60_000, 2_000, () => refreshOpenInterest());
  every(30 * 60_000, 20_000, () => refreshVenueVolumes(), 3);
  every(60_000, 8_000, () => getCompareAll());
  every(60_000, 12_000, () => getCompare('BTC'));
  // Phoenix's share of the compare venues, one point about every hour (kept on the volume).
  every(5 * 60_000, 25_000, () => snapshotShare());
  every(10 * 60_000, 45_000, () => getSpreadRanks(), 3);
  // Market-share history, daily account snapshot, market extras, and the deposits index (small batches).
  every(30 * 60_000, 50_000, () => Promise.allSettled([snapshotDaily(), getVolumeShare(), getOiShare(), getMarketExtras()]), 3);
  every(15 * 60_000, 90_000, () => updateDeposits(120), 3);
  // Telegram alerts: evaluate every active rule.
  every(2 * 60_000, 20_000, () => sampleMarkets());
  every(2 * 60_000, 60_000, () => checkAlerts());
  every(5 * 60_000, 4_000, () => Promise.allSettled([getLlama(), getGlobal(), getTraderStats()]));
  // Candles (price, volume, trade-vs-mark premium): the 30 busiest markets every 5 min,
  // every market every 30 min. Phoenix allows ~2 requests/s, so the budget is shared carefully.
  every(5 * 60_000, 6_000, async () => {
    const syms = (await bySymbolVolume()).slice(0, 30);
    await pool(syms.flatMap((s) => [[s, '1h'], [s, '15m']] as const), 2, ([s, tf]) => getCandles(s, tf, CANDLE_LIMIT[tf]));
  });
  every(30 * 60_000, 120_000, async () => {
    const syms = (await bySymbolVolume()).slice(30);
    await pool(syms.flatMap((s) => [[s, '1h'], [s, '15m']] as const), 2, ([s, tf]) => getCandles(s, tf, CANDLE_LIMIT[tf]));
  }, 3);
  every(30 * 60_000, 60_000, async () => {
    const syms = await bySymbolVolume();
    await pool(syms, 2, (s) => getCandles(s, '1d', CANDLE_LIMIT['1d']));
    await pool(syms, 2, (s) => backfillFunding(s));
  }, 3);
  // Leaderboard and its common sorts, then the top wallets for Versus / profiles.
  every(10 * 60_000, 10_000, async () => {
    await loadLeadersPublic();
    for (const sort of ['pnl', 'roi', 'vol'] as const) await getLeaderboard({ window: '7d', sort, page: 1, size: 25 });
    const { rows: a } = await getLeaderboard({ window: '7d', sort: 'pnl', page: 1, size: 10 });
    const { rows: b } = await getLeaderboard({ window: 'all', sort: 'pnl', page: 1, size: 4 });
    const users = [...new Set([...a, ...b].map((r) => r.user))];
    await pool(users, 1, (u) => getTrader(u, '1d'));
  });
}
