import 'server-only';
import { cached, phoenixBg, phoenixGet } from './cache';
import { ensureHub, hubStats, normalizeFill, seedTape, hubTape, hubBook, type RawStats } from './hub';
import type { Book, Fill, LeaderEntry, MarketRow, VolumeSeries, Window } from '../types';
import { distancePct, positionsFromState, type StateResp } from './risk';

ensureHub();

type CatalogMarket = {
  symbol: string;
  marketStatus: string;
  baseLotsDecimals: number;
  takerFee: number;
  makerFee: number;
  leverageTiers?: { maxLeverage: number }[];
  metadata?: { name?: string; assetClass?: string; logoUri?: string | null };
};

export async function getCatalog(): Promise<CatalogMarket[]> {
  return cached('catalog', 5 * 60_000, () => phoenixGet<CatalogMarket[]>('/v1/view/exchange/markets'));
}

type RestStats = {
  symbol: string;
  mark_price: string;
  oracle_price?: string;
  prev_day_mark_price: string;
  open_interest: string;
  day_volume_usd: string;
  current_funding_rate: string;
  eight_hour_funding_rate: string;
  annualized_funding_rate: string;
};

async function getStatsMap(): Promise<Map<string, RawStats>> {
  const live = hubStats();
  if (live) return live;
  return cached('stats-rest', 8_000, async () => {
    const r = await phoenixGet<{ markets: RestStats[] }>('/v1/markets/stats/latest');
    const m = new Map<string, RawStats>();
    for (const s of r.markets) {
      m.set(s.symbol, {
        symbol: s.symbol,
        timestamp: Date.now(),
        openInterest: Number(s.open_interest),
        markPrice: Number(s.mark_price),
        oraclePrice: s.oracle_price ? Number(s.oracle_price) : undefined,
        prevDayMarkPrice: Number(s.prev_day_mark_price),
        dayVolumeUsd: Number(s.day_volume_usd),
        // Phoenix funding rates (REST and WS) are already percentages
        currentFundingRate: Number(s.current_funding_rate),
        eightHourFundingRate: Number(s.eight_hour_funding_rate),
        annualizedFundingRate: Number(s.annualized_funding_rate),
      });
    }
    return m;
  });
}

export async function getMarkets(): Promise<MarketRow[]> {
  const [catalog, stats] = await Promise.all([getCatalog(), getStatsMap()]);
  const rows: MarketRow[] = [];
  for (const c of catalog) {
    const s = stats.get(c.symbol);
    const mark = s?.markPrice ?? 0;
    const prev = s?.prevDayMarkPrice ?? 0;
    rows.push({
      symbol: c.symbol,
      name: c.metadata?.name || c.symbol,
      logo: c.metadata?.logoUri || null,
      assetClass: c.metadata?.assetClass || 'other',
      status: c.marketStatus,
      mark,
      oracle: s?.oraclePrice ?? null,
      prevDay: prev,
      change24h: prev > 0 ? ((mark - prev) / prev) * 100 : 0,
      volume24h: s?.dayVolumeUsd ?? 0,
      oiBase: s?.openInterest ?? 0,
      oiUsd: (s?.openInterest ?? 0) * mark,
      fundingHourly: s?.currentFundingRate ?? 0,
      funding8h: s?.eightHourFundingRate ?? 0,
      fundingApr: s?.annualizedFundingRate ?? 0,
      maxLeverage: c.leverageTiers?.[0]?.maxLeverage ?? 0,
      takerFee: c.takerFee,
      makerFee: c.makerFee,
    });
  }
  rows.sort((a, b) => b.volume24h - a.volume24h);
  return rows;
}

export async function getStatus() {
  return cached('status', 30_000, () =>
    phoenixGet<{ active: boolean; runningState: string; gated: boolean; withdrawalsAvailable: boolean }>('/v1/view/exchange/status'),
  ).catch(() => null);
}

/* ---------------- Volume history job (server-side, rate-limit friendly) ---------------- */

const TRACK_START = Date.UTC(2025, 10, 19); // 19 Nov 2025, Phoenix perps launch window
type VolState = VolumeSeries & { running: boolean; perSymbolDaily: Map<string, Map<number, number>>; perSymbolHourly: Map<string, Map<number, number>> };
const gv = globalThis as unknown as { __esVol?: VolState };
const vol: VolState = (gv.__esVol ??= {
  ready: false,
  running: false,
  updatedAt: null,
  startMs: TRACK_START,
  marketsLoaded: 0,
  marketCount: 0,
  daily: [],
  bySymbol: {},
  total: 0,
  perSymbolDaily: new Map(),
  perSymbolHourly: new Map(),
  hourly: [],
});

function rebuildVolume() {
  const byDay = new Map<number, number>();
  const bySymbol: Record<string, number> = {};
  let total = 0;
  for (const [sym, days] of vol.perSymbolDaily) {
    let s = 0;
    for (const [t, v] of days) {
      if (t < TRACK_START) continue;
      byDay.set(t, (byDay.get(t) ?? 0) + v);
      s += v;
    }
    bySymbol[sym] = s;
    total += s;
  }
  const byHour = new Map<number, number>();
  const cutoff = Date.now() - 24 * 3600_000 - 3600_000;
  for (const hours of vol.perSymbolHourly.values()) for (const [t, v] of hours) if (t >= cutoff) byHour.set(t, (byHour.get(t) ?? 0) + v);
  vol.hourly = [...byHour.entries()].sort((a, b) => a[0] - b[0]).slice(-24).map(([t, v]) => ({ t, v }));
  vol.daily = [...byDay.entries()].sort((a, b) => a[0] - b[0]).map(([t, v]) => ({ t, v }));
  vol.bySymbol = bySymbol;
  vol.total = total;
}

async function runVolumeJob() {
  if (vol.running) return;
  vol.running = true;
  try {
    const markets = await getMarkets();
    vol.marketCount = markets.length;
    let loaded = 0;
    for (const m of markets) {
      try {
        const candles = await phoenixBg<{ time: number; volumeQuote?: number }[]>(
          `/v1/candles/${encodeURIComponent(m.symbol)}?timeframe=1d&limit=500`,
        );
        const days = new Map<number, number>();
        for (const c of candles) days.set(c.time, Number(c.volumeQuote ?? 0));
        vol.perSymbolDaily.set(m.symbol, days);
        await new Promise((r) => setTimeout(r, 1100));
        const hc = await phoenixBg<{ time: number; volumeQuote?: number }[]>(`/v1/candles/${encodeURIComponent(m.symbol)}?timeframe=1h&limit=26`);
        const hours = new Map<number, number>();
        for (const c of hc) hours.set(c.time, Number(c.volumeQuote ?? 0));
        vol.perSymbolHourly.set(m.symbol, hours);
        loaded++;
        vol.marketsLoaded = Math.max(vol.marketsLoaded, loaded);
        if (loaded % 10 === 0) rebuildVolume();
      } catch {
        /* skip a market on error; next run retries */
      }
      await new Promise((r) => setTimeout(r, 1100));
    }
    rebuildVolume();
    vol.ready = true;
    vol.updatedAt = new Date().toISOString();
  } finally {
    vol.running = false;
  }
}

const gj = globalThis as unknown as { __esVolTimer?: NodeJS.Timeout };
export function startVolumeJob() {
  if (gj.__esVolTimer) return;
  void runVolumeJob();
  gj.__esVolTimer = setInterval(() => void runVolumeJob(), 60 * 60_000);
}

export function getVolume(): VolumeSeries {
  startVolumeJob();
  const { perSymbolDaily: _p, perSymbolHourly: _h, running: _r, ...rest } = vol;
  return rest;
}

/* ---------------- Pulse (first page) ---------------- */

export async function getPulse() {
  const [rows, status] = await Promise.all([getMarkets(), getStatus()]);
  const volume = getVolume();
  const live = rows.filter((r) => r.mark > 0);
  const volume24h = live.reduce((s, r) => s + r.volume24h, 0);
  const oiUsd = live.reduce((s, r) => s + r.oiUsd, 0);
  const byChange = live.filter((r) => r.volume24h > 0).sort((a, b) => b.change24h - a.change24h);
  return {
    kpis: {
      volume24h,
      oiUsd,
      cumulativeVolume: volume.total,
      cumulativeReady: volume.ready,
      cumulativeLoaded: volume.marketsLoaded,
      marketCount: rows.length,
      activeCount: rows.filter((r) => r.status === 'active').length,
      status: status ? (status.active && status.runningState?.toLowerCase() !== 'paused' ? 'Trading live' : status.runningState) : 'Unknown',
      longsPay: live.filter((r) => r.fundingApr > 0).length,
      shortsPay: live.filter((r) => r.fundingApr < 0).length,
    },
    volume: { daily: volume.daily, hourly: volume.hourly, ready: volume.ready, updatedAt: volume.updatedAt, startMs: volume.startMs },
    oiLeaders: [...live].sort((a, b) => b.oiUsd - a.oiUsd).slice(0, 8),
    gainers: byChange.slice(0, 5),
    losers: byChange.slice(-5).reverse(),
    heat: live.filter((r) => r.volume24h > 0).slice(0, 40),
    funding: [...live].filter((r) => r.oiUsd > 0).sort((a, b) => Math.abs(b.fundingApr) - Math.abs(a.fundingApr)).slice(0, 24),
    updatedAt: new Date().toISOString(),
  };
}

/* ---------------- Funding & candles ---------------- */

export async function getFundingHistory(symbol: string) {
  return cached(`funding:${symbol}`, 5 * 60_000, async () => {
    const r = await phoenixGet<{ points: { timestamp: number; fundingRate: string }[] }>(
      `/v1/funding/overview/${encodeURIComponent(symbol)}`,
    );
    // fundingRate here is in basis points per hour (= fundingAmountPerUnit / markPrice × 10,000); convert to %.
    return r.points.map((p) => ({ t: p.timestamp * 1000, rate: Number(p.fundingRate) / 100 }));
  });
}

export async function getCandles(symbol: string, timeframe: '1h' | '15m' | '1d' = '1h', limit = 168) {
  return cached(`candles:${symbol}:${timeframe}:${limit}`, 60_000, async () => {
    const r = await phoenixGet<{ time: number; open: number; high: number; low: number; close: number; volumeQuote?: number }[]>(
      `/v1/candles/${encodeURIComponent(symbol)}?timeframe=${timeframe}&limit=${limit}`,
    );
    return r.map((c) => ({ t: c.time, o: c.open, h: c.high, l: c.low, c: c.close, v: Number(c.volumeQuote ?? 0) }));
  });
}

export async function getTape(symbol?: string): Promise<Fill[]> {
  if (!symbol) return hubTape();
  const have = hubTape(symbol);
  if (have.length >= 20) return have;
  const r = await cached(`fills:${symbol}`, 15_000, () =>
    phoenixGet<{ data: Record<string, unknown>[] }>(`/v1/trades/${encodeURIComponent(symbol)}/fills?limit=40`),
  );
  seedTape(symbol, r.data.map(normalizeFill));
  return hubTape(symbol);
}

export async function getBook(symbol: string): Promise<Book> {
  const live = hubBook(symbol);
  if (live) return live;
  const r = await cached(`book:${symbol}`, 3_000, () =>
    phoenixGet<{ slot: number; bids: [number, number][]; asks: [number, number][] }>(`/v1/view/orderbook/${encodeURIComponent(symbol)}`),
  );
  const bids = r.bids.slice(0, 14);
  const asks = r.asks.slice(0, 14);
  return { symbol, bids, asks, mid: bids[0] && asks[0] ? (bids[0][0] + asks[0][0]) / 2 : null, slot: r.slot };
}

/* ---------------- Leaderboard ---------------- */

type RawUi = { ui: string };
type RawLeader = {
  rank: number;
  userPubkey: string;
  currentAccountValue: RawUi;
  pnl1d: RawUi; pnl7d: RawUi; pnl30d: RawUi; pnlLifetime: RawUi;
  roi1d: number; roi7d: number; roi30d: number; roiLifetime: number;
  volume1d: RawUi; volume7d: RawUi; volume30d: RawUi; volumeLifetime: RawUi;
};

async function loadLeaders(): Promise<{ at: string; entries: LeaderEntry[] }> {
  return cached('leaders', 10 * 60_000, async () => {
    const r = await phoenixGet<{ entries: RawLeader[] }>('/v1/exchange/leaderboard', 60000);
    const n = (x: RawUi | undefined) => Number(x?.ui ?? 0);
    const entries: LeaderEntry[] = r.entries.map((e) => ({
      rank: e.rank,
      user: e.userPubkey,
      value: n(e.currentAccountValue),
      pnl: { '1d': n(e.pnl1d), '7d': n(e.pnl7d), '30d': n(e.pnl30d), all: n(e.pnlLifetime) },
      roi: { '1d': e.roi1d ?? 0, '7d': e.roi7d ?? 0, '30d': e.roi30d ?? 0, all: e.roiLifetime ?? 0 },
      vol: { '1d': n(e.volume1d), '7d': n(e.volume7d), '30d': n(e.volume30d), all: n(e.volumeLifetime) },
    }));
    return { at: new Date().toISOString(), entries };
  });
}

export const loadLeadersPublic = loadLeaders;

const sortedMemo = new Map<string, { at: string; list: LeaderEntry[] }>();

export async function getLeaderboard(opts: { window: Window; sort: 'pnl' | 'roi' | 'vol'; page: number; size: number; q?: string }) {
  const { at, entries } = await loadLeaders();
  const key = `${opts.window}:${opts.sort}`;
  let memo = sortedMemo.get(key);
  if (!memo || memo.at !== at) {
    let list = entries;
    if (opts.sort === 'roi') list = entries.filter((e) => e.value >= 100 || e.vol[opts.window] >= 1000); // ignore dust accounts for ROI
    list = [...list].sort((a, b) => b[opts.sort][opts.window] - a[opts.sort][opts.window]);
    memo = { at, list };
    sortedMemo.set(key, memo);
  }
  let list = memo.list;
  if (opts.q) list = list.filter((e) => e.user.toLowerCase().startsWith(opts.q!.toLowerCase()));
  const total = list.length;
  const start = (opts.page - 1) * opts.size;
  const rows = list.slice(start, start + opts.size).map((e, i) => ({ ...e, place: start + i + 1 }));
  const inProfit = entries.filter((e) => e.pnl[opts.window] > 0).length;
  const active = entries.filter((e) => e.vol[opts.window] > 0).length;
  return { at, total, traders: entries.length, inProfit, active, rows };
}

export async function getLeaderEntry(user: string) {
  try {
    const { entries } = await loadLeaders();
    return entries.find((e) => e.user === user) ?? null;
  } catch {
    return null;
  }
}

export function warmLeaders() {
  void loadLeaders().catch(() => {});
}

/* ---------------- Traders ---------------- */

export async function getTrader(address: string) {
  return cached(`trader:${address}`, 15_000, async () => {
    const safe = <T,>(p: Promise<T>) => p.catch(() => null);
    const [state, pnl, trades, funding, liqs, totals, closed, catalog, markets, leader] = await Promise.all([
      phoenixGet<StateResp>(`/v1/trader/state/${address}`).catch((e) => {
        if ((e as { status?: number }).status === 404) return null;
        throw e;
      }),
      safe(phoenixGet<{ timestamp: number; cumulativePnl: number; unrealizedPnl: number }[]>(`/v1/users/${address}/pnl?resolution=1d&limit=120`)),
      safe(phoenixGet<{ data: Record<string, string | number | null>[] }>(`/v1/users/${address}/trades_v2?traderPdaIndex=0&limit=60`)),
      safe(phoenixGet<{ events: Record<string, string>[] }>(`/v1/trader/${address}/funding-history?limit=60`)),
      safe(phoenixGet<{ data: Record<string, unknown>[] }>(`/v1/users/${address}/liquidation-history?limit=50`)),
      safe(phoenixGet<{ totalDeposited: number; totalWithdrawn: number }>(`/v1/users/${address}/collateral-totals`)),
      safe(phoenixGet<{ data: Record<string, string | null>[] }>(`/v1/users/${address}/positions?traderPdaIndex=0`)),
      getCatalog(),
      getMarkets(),
      getLeaderEntry(address),
    ]);
    if (!state) return { found: false as const, address };
    const dec = new Map(catalog.map((c) => [c.symbol, c.baseLotsDecimals]));
    const mark = new Map(markets.map((m) => [m.symbol, m.mark]));
    const acct = positionsFromState(state, dec);
    const positions = acct.positions
      .map((p) => {
        const m = mark.get(p.symbol) ?? 0;
        return {
          symbol: p.symbol,
          side: p.side,
          size: p.size,
          entry: p.entry,
          mark: m,
          notional: p.size * m,
          upnl: (p.side === 'long' ? 1 : -1) * p.size * (m - p.entry),
          sub: p.sub,
          liq: p.liq,
          distance: distancePct(p.side, m, p.liq),
          leverage: p.leverage,
        };
      })
      .sort((a, b) => b.notional - a.notional);
    const equity = acct.equity;
    const upnl = acct.upnl;
    const risk = {
      tier: acct.tier,
      state: acct.riskState,
      maintenance: acct.maintenance,
      initial: acct.initial,
      leverage: equity > 0 ? acct.exposure / equity : null,
      bufferUsed: equity > 0 ? (acct.maintenance / equity) * 100 : null,
      nearest: positions.reduce<number | null>((a, p) => (p.distance == null ? a : a == null ? p.distance : Math.min(a, p.distance)), null),
    };
    const pnlSeries = (pnl ?? []).map((p) => ({ t: p.timestamp * 1000, v: Number(p.cumulativePnl) + Number(p.unrealizedPnl) }));
    return {
      found: true as const,
      address,
      equity,
      upnl,
      exposure: positions.reduce((s, p) => s + p.notional, 0),
      risk,
      deposited: totals?.totalDeposited ?? null,
      withdrawn: totals?.totalWithdrawn ?? null,
      leader,
      positions,
      pnlSeries,
      trades: (trades?.data ?? []).map((t) => ({
        symbol: String(t.marketSymbol),
        side: Number(t.baseLotsDelta) >= 0 ? 'buy' : 'sell',
        size: Math.abs(Number(t.baseLotsDelta)),
        price: Number(t.price),
        pnl: Number(t.realizedPnl ?? 0),
        fee: Number(t.fees ?? 0),
        role: String(t.liquidity ?? ''),
        time: String(t.timestamp),
        sig: String(t.signature),
      })),
      funding: (funding?.events ?? []).map((f) => ({
        symbol: f.symbol,
        amount: Number(f.fundingPayment),
        rate: Number(f.fundingRatePercentage),
        side: f.positionSide,
        time: f.timestamp,
      })),
      liquidations: (liqs?.data ?? []).map((l) => ({
        symbol: String(l.marketSymbol ?? l.symbol ?? ''),
        time: String(l.timestamp ?? ''),
        size: Number(l.baseLotsLiquidated ?? l.size ?? 0),
        price: Number(l.price ?? 0),
        sig: String(l.signature ?? l.transactionSignature ?? ''),
      })),
      history: (closed?.data ?? [])
        .filter((p) => p.status !== 'open')
        .slice(0, 60)
        .map((p) => ({
          symbol: String(p.marketSymbol),
          side: String(p.side),
          closedAt: String(p.closedAt ?? ''),
          entry: Number(p.avgEntryPrice),
          exit: Number(p.avgExitPrice),
          size: Number(p.peakSize),
          net: Number(p.netPnl),
        })),
    };
  });
}

export type TraderData = Awaited<ReturnType<typeof getTrader>>;
