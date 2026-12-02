import 'server-only';
import { phoenixGet } from './cache';
import { normalizeFill, onFill } from './hub';
import { getMarkets } from './phoenix';
import type { Fill } from '../types';

/* Liquidations straight from Phoenix's public trade feed: fills whose instruction type is a
 * liquidation (e.g. LiquidateViaMarketOrder). Backfilled from GET /v1/trades/{symbol}/fills,
 * then kept current from the live `fills` WebSocket channel. */

const isLiq = (kind: string) => /liquidat/i.test(kind);
const DAY = 24 * 3600_000;
const g = globalThis as unknown as { __esLiq?: { list: Fill[]; seen: Set<string>; started: boolean; backfilledAt: string | null; running: boolean } };
const L = (g.__esLiq ??= { list: [], seen: new Set(), started: false, backfilledAt: null, running: false });

function add(f: Fill) {
  const key = f.sig + ':' + f.symbol + ':' + f.price + ':' + f.size;
  if (L.seen.has(key)) return;
  L.seen.add(key);
  L.list.push(f);
}

function prune() {
  const cut = Date.now() - 2 * DAY;
  L.list = L.list.filter((f) => Date.parse(f.time) >= cut).sort((a, b) => (a.time < b.time ? 1 : -1));
  if (L.seen.size > 20000) L.seen = new Set(L.list.map((f) => f.sig + ':' + f.symbol + ':' + f.price + ':' + f.size));
}

async function backfill() {
  if (L.running) return;
  L.running = true;
  try {
    const markets = (await getMarkets()).filter((m) => m.volume24h > 0);
    const since = Date.now() - DAY;
    for (const m of markets) {
      let cursor: string | null = null;
      for (let page = 0; page < 6; page++) {
        try {
          const r: { data: Record<string, unknown>[]; nextCursor?: string | null; hasMore?: boolean } = await phoenixGet(
            `/v1/trades/${encodeURIComponent(m.symbol)}/fills?limit=500${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`,
          );
          let oldest = Infinity;
          for (const raw of r.data) {
            const f = normalizeFill(raw);
            oldest = Math.min(oldest, Date.parse(f.time));
            if (isLiq(f.kind) && Date.parse(f.time) >= since) add(f);
          }
          if (!r.hasMore || !r.nextCursor || oldest < since) break;
          cursor = r.nextCursor;
        } catch {
          break;
        }
        await new Promise((res) => setTimeout(res, 900));
      }
      await new Promise((res) => setTimeout(res, 900));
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
  onFill((f) => { if (isLiq(f.kind)) add(f); });
  setTimeout(() => void backfill(), 150_000); // after the volume history job has a head start
  setInterval(() => void backfill(), 60 * 60_000);
  setInterval(prune, 10 * 60_000);
}

export function getLiquidations() {
  startLiqJob();
  const since = Date.now() - DAY;
  const day = L.list.filter((f) => Date.parse(f.time) >= since).sort((a, b) => (a.time < b.time ? 1 : -1));
  const by = new Map<string, { symbol: string; value: number; count: number; longs: number; shorts: number }>();
  for (const f of day) {
    const a = by.get(f.symbol) ?? { symbol: f.symbol, value: 0, count: 0, longs: 0, shorts: 0 };
    a.value += f.notional;
    a.count++;
    // A liquidation sell closes a long; a liquidation buy closes a short.
    if (f.side === 'sell') a.longs += f.notional; else a.shorts += f.notional;
    by.set(f.symbol, a);
  }
  return {
    ready: !!L.backfilledAt,
    backfilledAt: L.backfilledAt,
    total: day.reduce((s, f) => s + f.notional, 0),
    count: day.length,
    longs: day.filter((f) => f.side === 'sell').reduce((s, f) => s + f.notional, 0),
    shorts: day.filter((f) => f.side === 'buy').reduce((s, f) => s + f.notional, 0),
    byMarket: [...by.values()].sort((a, b) => b.value - a.value),
    recent: day.slice(0, 80),
  };
}
