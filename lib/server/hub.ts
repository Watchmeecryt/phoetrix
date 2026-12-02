// One server-side WebSocket to Phoenix. Browsers never connect to Phoenix directly;
// they read our cache and our /api/stream SSE endpoint.
import type { Book, Fill } from '../types';

const WS_URL = process.env.PHOENIX_WS_URL || 'wss://perp-api.phoenix.trade/v1/ws';

export type RawStats = {
  symbol: string;
  timestamp: number;
  openInterest: number;
  markPrice: number;
  midPrice?: number;
  oraclePrice?: number;
  prevDayMarkPrice: number;
  dayVolumeUsd: number;
  currentFundingRate: number;
  eightHourFundingRate: number;
  annualizedFundingRate: number;
};

type Listener = (evt: { type: 'fill'; fill: Fill } | { type: 'book'; book: Book }) => void;

type Hub = {
  ws: WebSocket | null;
  started: boolean;
  connected: boolean;
  stats: Map<string, RawStats>;
  statsAt: number;
  tape: Fill[];
  tapeBySymbol: Map<string, Fill[]>;
  books: Map<string, Book>;
  bookSubs: Map<string, number>; // symbol -> listener count
  bookUnsubTimers: Map<string, NodeJS.Timeout>;
  listeners: Set<{ symbol: string | null; fn: Listener }>;
  lastBookPush: Map<string, number>;
  retry: number;
  kinds: Map<string, number>;
  fillHooks: Set<(f: Fill) => void>;
};

const g = globalThis as unknown as { __ptHub?: Hub };
const hub: Hub = (g.__ptHub ??= {
  ws: null,
  started: false,
  connected: false,
  stats: new Map(),
  statsAt: 0,
  tape: [],
  tapeBySymbol: new Map(),
  books: new Map(),
  bookSubs: new Map(),
  bookUnsubTimers: new Map(),
  listeners: new Set(),
  lastBookPush: new Map(),
  retry: 0,
  kinds: new Map(),
  fillHooks: new Set(),
});

function send(msg: unknown) {
  if (hub.ws && hub.ws.readyState === 1) hub.ws.send(JSON.stringify(msg));
}

export function normalizeFill(f: Record<string, unknown>): Fill {
  const base = Number(f.baseQty);
  const price = Number(f.price);
  return {
    symbol: String(f.marketSymbol ?? ''),
    side: base >= 0 ? 'buy' : 'sell',
    size: Math.abs(base),
    price,
    notional: Math.abs(base) * price,
    time: String(f.timestamp ?? ''),
    sig: String(f.transactionSignature ?? ''),
    kind: String(f.instructionType ?? ''),
  };
}

function pushFill(fill: Fill) {
  hub.kinds.set(fill.kind, (hub.kinds.get(fill.kind) ?? 0) + 1);
  for (const h of hub.fillHooks) h(fill);
  hub.tape.unshift(fill);
  if (hub.tape.length > 200) hub.tape.length = 200;
  const list = hub.tapeBySymbol.get(fill.symbol) ?? [];
  list.unshift(fill);
  if (list.length > 80) list.length = 80;
  hub.tapeBySymbol.set(fill.symbol, list);
  for (const l of hub.listeners) if (l.symbol === null || l.symbol === fill.symbol) l.fn({ type: 'fill', fill });
}

function onMessage(raw: string) {
  let m: Record<string, unknown>;
  try {
    m = JSON.parse(raw);
  } catch {
    return;
  }
  const ch = m.channel;
  if (ch === 'marketStatsV2' && Array.isArray(m.stats)) {
    for (const s of m.stats as RawStats[]) hub.stats.set(s.symbol, s);
    hub.statsAt = Date.now();
  } else if (ch === 'fills' && Array.isArray(m.fills)) {
    for (const f of (m.fills as Record<string, unknown>[]).slice().reverse()) pushFill(normalizeFill(f));
  } else if (ch === 'l2Book') {
    const symbol = String(m.coin);
    const bids = ((m.bids as [number, number][]) || []).slice(0, 14);
    const asks = ((m.asks as [number, number][]) || []).slice(0, 14);
    const mid = bids[0] && asks[0] ? (bids[0][0] + asks[0][0]) / 2 : null;
    const book: Book = { symbol, bids, asks, mid, slot: Number(m.slot) };
    hub.books.set(symbol, book);
    const last = hub.lastBookPush.get(symbol) ?? 0;
    if (Date.now() - last > 700) {
      hub.lastBookPush.set(symbol, Date.now());
      for (const l of hub.listeners) if (l.symbol === symbol) l.fn({ type: 'book', book });
    }
  }
}

function connect() {
  let ws: WebSocket;
  try {
    ws = new WebSocket(WS_URL);
  } catch {
    scheduleReconnect();
    return;
  }
  hub.ws = ws;
  ws.onopen = () => {
    hub.connected = true;
    hub.retry = 0;
    send({ type: 'subscribe', subscription: { channel: 'marketStatsV2' } });
    send({ type: 'subscribe', subscription: { channel: 'fills' } });
    for (const [symbol, n] of hub.bookSubs) if (n > 0) send({ type: 'subscribe', subscription: { channel: 'l2Book', coin: symbol } });
  };
  ws.onmessage = (e) => onMessage(typeof e.data === 'string' ? e.data : String(e.data));
  ws.onclose = () => {
    hub.connected = false;
    scheduleReconnect();
  };
  ws.onerror = () => {
    try {
      ws.close();
    } catch {}
  };
}

function scheduleReconnect() {
  hub.retry = Math.min(hub.retry + 1, 6);
  setTimeout(connect, Math.min(15000, 500 * 2 ** hub.retry));
}

export function ensureHub() {
  if (hub.started) return hub;
  hub.started = true;
  connect();
  return hub;
}

export function hubStats(maxAgeMs = 30000): Map<string, RawStats> | null {
  ensureHub();
  if (!hub.statsAt || Date.now() - hub.statsAt > maxAgeMs || hub.stats.size === 0) return null;
  return hub.stats;
}

export function hubTape(symbol?: string): Fill[] {
  ensureHub();
  return symbol ? hub.tapeBySymbol.get(symbol) ?? [] : hub.tape;
}

export function hubBook(symbol: string): Book | null {
  return hub.books.get(symbol) ?? null;
}

export function hubConnected() {
  return hub.connected;
}

export function seedTape(symbol: string, fills: Fill[]) {
  const have = hub.tapeBySymbol.get(symbol);
  if (have && have.length >= 20) return;
  const seen = new Set((have ?? []).map((f) => f.sig + f.price + f.size));
  const merged = [...(have ?? []), ...fills.filter((f) => !seen.has(f.sig + f.price + f.size))];
  merged.sort((a, b) => (a.time < b.time ? 1 : -1));
  hub.tapeBySymbol.set(symbol, merged.slice(0, 80));
}

export function subscribe(symbol: string | null, fn: Listener) {
  ensureHub();
  const entry = { symbol, fn };
  hub.listeners.add(entry);
  if (symbol) {
    const t = hub.bookUnsubTimers.get(symbol);
    if (t) {
      clearTimeout(t);
      hub.bookUnsubTimers.delete(symbol);
    }
    const n = hub.bookSubs.get(symbol) ?? 0;
    hub.bookSubs.set(symbol, n + 1);
    if (n === 0) send({ type: 'subscribe', subscription: { channel: 'l2Book', coin: symbol } });
  }
  return () => {
    hub.listeners.delete(entry);
    if (symbol) {
      const n = (hub.bookSubs.get(symbol) ?? 1) - 1;
      hub.bookSubs.set(symbol, n);
      if (n <= 0) {
        // keep the book warm for a minute in case the viewer comes back
        hub.bookUnsubTimers.set(
          symbol,
          setTimeout(() => {
            if ((hub.bookSubs.get(symbol) ?? 0) <= 0) {
              send({ type: 'unsubscribe', subscription: { channel: 'l2Book', coin: symbol } });
              hub.books.delete(symbol);
            }
          }, 60000),
        );
      }
    }
  };
}

export function hubKinds() {
  return Object.fromEntries(hub.kinds);
}

export function onFill(fn: (f: Fill) => void) {
  ensureHub();
  hub.fillHooks.add(fn);
}
