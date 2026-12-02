import 'server-only';
import { phoenixBg, registerPersist } from './cache';
import { normalizeFill, onFill } from './hub';
import { getMarkets } from './phoenix';
import type { Fill } from '../types';

/* Every Phoenix fill of the last 24 hours, from Phoenix's public trade feed:
 * backfilled from GET /v1/trades/{symbol}/fills, then kept current from the live `fills`
 * WebSocket channel. Liquidations are the fills whose instruction type is a liquidation
 * (e.g. LiquidateViaMarketOrder); taker flow is every fill split by the taker's side. */

const isLiq = (kind: string) => /liquidat/i.test(kind);
const DAY = 24 * 3600_000;
type Lite = { t: number; s: string; b: boolean; n: number };
const g = globalThis as unknown as {
  __ptLiq?: { list: Fill[]; seen: Set<string>; started: boolean; backfilledAt: string | null; running: boolean; all: Lite[]; allSeen: Set<string>; progress: number; target: number };
};
const L = (g.__ptLiq ??= { list: [], seen: new Set(), started: false, backfilledAt: null, running: false, all: [], allSeen: new Set(), progress: 0, target: 0 });

let restoredMax = 0;
registerPersist('liqs', {
  get: () => ({ list: L.list, all: L.all, backfilledAt: L.backfilledAt }),
  set: (v) => {
    const x = v as { list: Fill[]; all: Lite[]; backfilledAt: string | null };
    if (L.list.length || L.all.length || !x) return;
    L.list = x.list ?? [];
    L.seen = new Set(L.list.map(keyOf));
    L.all = x.all ?? [];
    restoredMax = L.all.reduce((m, f) => Math.max(m, f.t), 0);
    L.backfilledAt = x.backfilledAt ?? null;
  },
});

const keyOf = (f: Fill) => f.sig + ':' + f.symbol + ':' + f.price + ':' + f.size;

function add(f: Fill) {
  const key = keyOf(f);
  if (!L.allSeen.has(key)) {
    L.allSeen.add(key);
    const t = Date.parse(f.time);
    if (Number.isFinite(t) && t > restoredMax && f.notional > 0) L.all.push({ t, s: f.symbol, b: f.side === 'buy', n: f.notional });
  }
  if (!isLiq(f.kind) || L.seen.has(key)) return;
  L.seen.add(key);
  L.list.push(f);
}

function prune() {
  const cut = Date.now() - DAY - 3600_000;
  L.list = L.list.filter((f) => Date.parse(f.time) >= cut - DAY).sort((a, b) => (a.time < b.time ? 1 : -1));
  L.all = L.all.filter((f) => f.t >= cut);
  if (L.seen.size > 20000) L.seen = new Set(L.list.map(keyOf));
  if (L.allSeen.size > 400000) L.allSeen = new Set();
}

async function backfill() {
  if (L.running) return;
  L.running = true;
  try {
    const markets = (await getMarkets()).filter((m) => m.volume24h > 0);
    const since = Date.now() - DAY;
    L.target = markets.length;
    L.progress = 0;
    for (const m of markets) {
      let cursor: string | null = null;
      for (let page = 0; page < 12; page++) {
        try {
          const r: { data: Record<string, unknown>[]; nextCursor?: string | null; hasMore?: boolean } = await phoenixBg(
            `/v1/trades/${encodeURIComponent(m.symbol)}/fills?limit=500${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`,
          );
          let oldest = Infinity;
          for (const raw of r.data) {
            const f = normalizeFill(raw);
            const t = Date.parse(f.time);
            oldest = Math.min(oldest, t);
            if (t >= since) add(f);
          }
          if (!r.hasMore || !r.nextCursor || oldest < since) break;
          cursor = r.nextCursor;
        } catch {
          break;
        }
      }
      L.progress++;
    }
    prune();
    L.backfilledAt = new Date().toISOString();
  } finally {
    L.running = false;
  }
}

export function startLiqJob() {
  if (L.started) return;
  L.started = true;
  onFill((f) => add(f));
  const fresh = L.backfilledAt && Date.now() - Date.parse(L.backfilledAt) < 60 * 60_000; // restored from the disk snapshot
  setTimeout(() => void backfill(), fresh ? 60 * 60_000 : 150_000); // after the volume history job has a head start
  setInterval(() => void backfill(), 60 * 60_000);
  setInterval(prune, 10 * 60_000);
}

export function getLiquidations() {
  startLiqJob();
  const since = Date.now() - DAY;
  const day = L.list.filter((f) => Date.parse(f.time) >= since).sort((a, b) => (a.time < b.time ? 1 : -1));
  const by = new Map<string, { symbol: string; value: number; count: number; longs: number; shorts: number }>();
  const hour0 = Math.floor(since / 3600_000) * 3600_000;
  const hourly = Array.from({ length: 25 }, (_, i) => ({ t: hour0 + i * 3600_000, longs: 0, shorts: 0 }));
  for (const f of day) {
    const a = by.get(f.symbol) ?? { symbol: f.symbol, value: 0, count: 0, longs: 0, shorts: 0 };
    a.value += f.notional;
    a.count++;
    // A liquidation sell closes a long; a liquidation buy closes a short.
    if (f.side === 'sell') a.longs += f.notional; else a.shorts += f.notional;
    by.set(f.symbol, a);
    const h = hourly[Math.floor((Date.parse(f.time) - hour0) / 3600_000)];
    if (h) { if (f.side === 'sell') h.longs += f.notional; else h.shorts += f.notional; }
  }
  return {
    ready: !!L.backfilledAt,
    progress: L.progress,
    target: L.target,
    backfilledAt: L.backfilledAt,
    total: day.reduce((s, f) => s + f.notional, 0),
    count: day.length,
    longs: day.filter((f) => f.side === 'sell').reduce((s, f) => s + f.notional, 0),
    shorts: day.filter((f) => f.side === 'buy').reduce((s, f) => s + f.notional, 0),
    byMarket: [...by.values()].sort((a, b) => b.value - a.value),
    hourly,
    recent: day.slice(0, 120),
  };
}

/** Taker flow over the last 24h: who crossed the spread, buyers or sellers, overall, per market and per hour. */
export function getFlows() {
  startLiqJob();
  const since = Date.now() - DAY;
  const hour0 = Math.floor(since / 3600_000) * 3600_000;
  const hourly = Array.from({ length: 25 }, (_, i) => ({ t: hour0 + i * 3600_000, buy: 0, sell: 0, trades: 0 }));
  const by = new Map<string, { symbol: string; buy: number; sell: number; trades: number }>();
  let buy = 0, sell = 0, trades = 0;
  for (const f of L.all) {
    if (f.t < since) continue;
    trades++;
    if (f.b) buy += f.n; else sell += f.n;
    const a = by.get(f.s) ?? { symbol: f.s, buy: 0, sell: 0, trades: 0 };
    if (f.b) a.buy += f.n; else a.sell += f.n;
    a.trades++;
    by.set(f.s, a);
    const h = hourly[Math.floor((f.t - hour0) / 3600_000)];
    if (h) { h.trades++; if (f.b) h.buy += f.n; else h.sell += f.n; }
  }
  return {
    ready: !!L.backfilledAt,
    buy,
    sell,
    trades,
    hourly,
    byMarket: [...by.values()].sort((a, b) => b.buy + b.sell - (a.buy + a.sell)).slice(0, 30),
  };
}

/** Liquidations on one market inside the last `ms` milliseconds (for alerts and their charts). */
export function liqWindow(symbol: string, ms: number) {
  startLiqJob();
  const cut = Date.now() - ms;
  const list = L.list.filter((f) => f.symbol === symbol && Date.parse(f.time) >= cut);
  let longs = 0, shorts = 0;
  for (const f of list) { if (f.side === 'sell') longs += f.notional; else shorts += f.notional; }
  return { ready: !!L.backfilledAt, value: longs + shorts, count: list.length, longs, shorts, list };
}

/** Fills on one market since a time, biggest first. `minN` keeps only fills of at least that many dollars. */
export function fillsSince(symbol: string, sinceT: number, minN = 0) {
  startLiqJob();
  return L.all.filter((f) => f.s === symbol && f.t > sinceT && f.n >= minN).sort((a, b) => b.n - a.n);
}
