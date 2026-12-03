import 'server-only';
import { cached, dropCache, extGet, peek, runBg } from './cache';
import { stripSymbol, type VenueId } from '@/lib/venues';
import type { FeeInfo } from '@/lib/compareTypes';
import type { Listed } from './compare';
import { bookMetrics, type Lvl } from './bookMetrics';
import type { BookMetrics } from '@/lib/compareTypes';

/**
 * Venues that publish a public API with per-market 24h volume, open interest and a mark/last price.
 * Every loader here is server-side and cached. Venues that only expose one market per call (Grvt, ApeX,
 * edgeX) are filled by a background job and never block a page: until the first fill finishes the
 * venue is simply absent, afterwards the last good copy is served while a refresh runs.
 */

const num = (v: unknown): number => {
  const n = typeof v === 'number' ? v : Number(v);
  return Number.isFinite(n) ? n : 0;
};

/** Halve a two-sided official OI figure so each position is counted once. */
const oneSided = (oi: number): number => (oi > 0 ? oi / 2 : 0);

function perInterval(rateFrac: number, hours: number) {
  if (!Number.isFinite(rateFrac) || !(hours > 0)) return { fundingHourly: null as number | null, fundingYearly: null as number | null };
  const hourly = (rateFrac / hours) * 100;
  return { fundingHourly: hourly, fundingYearly: hourly * 24 * 365 };
}
const NO_FUNDING = { fundingHourly: null as number | null, fundingYearly: null as number | null };

const fee = (makerBps: number, takerBps: number, source: string): FeeInfo => ({ makerBps, takerBps, source });
const POP_FEES = fee(1, 3.2, 'PopDEX docs, VIP 0 (under $3M 14-day volume)');
const DERIVE_FEES = fee(1, 3, 'Derive docs, base tier (takers also pay $0.01 per order)');
const GMX_FEES = fee(4, 6, 'GMX docs: 0.04% when the trade shrinks the long/short imbalance, 0.06% when it grows it (shown as maker / taker). Price impact is extra');
const APEX_FEES = fee(2, 5, 'ApeX Omni docs, base tier');
const GRVT_FEES = fee(-0.01, 4.5, 'Grvt help center, Level 1 ($0 30-day volume)');
const SODEX_FEES = fee(1.2, 4, 'SoDEX docs, perps tier 0 (14-day volume up to $5M)');
const QFEX_FEES: Record<string, FeeInfo | undefined> = {
  EQUITY: fee(5, 10, 'QFEX docs, Tier 5 (under $2M effective 30-day volume), single stocks'),
  INDEX: fee(2, 5, 'QFEX docs, Tier 5 (under $2M effective 30-day volume), indices'),
  COMMODITY: fee(2, 5, 'QFEX docs, Tier 5 (under $2M effective 30-day volume), commodities'),
};
// Vest docs: maker 0; taker 0.25 bps on index and commodity perps, 0.15 bps on FX, 1 bp everywhere else.
const vestFees = (asset: string | undefined): FeeInfo => {
  const a = (asset ?? '').toLowerCase();
  const taker = a === 'index' || a === 'commodity' ? 0.25 : a === 'fx' ? 0.15 : 1;
  return fee(0, taker, 'Vest docs: 0 maker; taker 0.25 bps index/commodity, 0.15 bps FX, 1 bp other markets');
};

const post = (body: unknown): RequestInit => ({ method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });

async function pool<T>(items: T[], n: number, fn: (x: T) => Promise<void>) {
  let i = 0;
  await Promise.all(Array.from({ length: Math.max(1, n) }, async () => {
    while (i < items.length) {
      const x = items[i++];
      try { await fn(x); } catch { /* one missed market must not stop the rest */ }
    }
  }));
}

/** Serve the last good copy at once; refresh in the background. Never waits on the network. */
function background(key: string, ttlMs: number, build: () => Promise<Listed[]>): Listed[] {
  const first = !peek<Listed[]>(key);
  void cached(key, ttlMs, async () => {
    const rows = await runBg(build, 3);
    if (!rows.length) throw new Error(`${key}: no rows`);
    if (first) {
      // The venue just appeared: let the grouped board, totals and venue cards pick it up.
      dropCache('compare:grouped');
      dropCache('compare:ALL');
      dropCache('compare:venue-cards-v2');
    }
    return rows;
  }).catch(() => {});
  return peek<Listed[]>(key)?.value ?? [];
}

const row = (venue: VenueId, native: string, mark: number, volume24h: number, oiUsd: number, fees: FeeInfo | null, isRwa: boolean, fund = NO_FUNDING, extra?: Record<string, unknown>): Listed => ({
  venue, canon: stripSymbol(native), native, mark, volume24h, oiUsd, ...fund, fees, isRwa, ...(extra ? { extra } : {}),
});

// ---------------------------------------------------------------------------------------------
// One bulk call (or a few)
// ---------------------------------------------------------------------------------------------

/** PopDEX: tickers (turnover in USD, OI in base units) plus the symbol config for each market's funding interval. */
export async function loadPopdex(): Promise<Listed[]> {
  return cached('compare:popdex-board', 60_000, async () => {
    const B = 'https://api.popdex.xyz/api/v1';
    const [t, cfg] = await Promise.all([
      extGet<{ data?: { symbol?: string; markPrice?: string; turnover24h?: string; openInterest?: string; fundingRate?: string; status?: string }[] }>(`${B}/public/market/tickers?category=Futures`),
      cached('compare:popdex-cfg', 600_000, () => extGet<{ data?: { symbol?: string; fundingInterval?: string }[] }>(`${B}/config/symbols?category=Futures`)).catch(() => null),
    ]);
    const hrs = new Map((cfg?.data ?? []).map((s) => [String(s.symbol), num(s.fundingInterval) || 1]));
    const out: Listed[] = [];
    for (const m of t.data ?? []) {
      const native = String(m.symbol ?? '');
      const mark = num(m.markPrice);
      if (!native || !(mark > 0) || (m.status && m.status !== 'Trading')) continue;
      out.push(row('popdex', native, mark, num(m.turnover24h), num(m.openInterest) * mark, POP_FEES, false,
        m.fundingRate != null ? perInterval(num(m.fundingRate), hrs.get(native) ?? 1) : NO_FUNDING));
    }
    return out;
  });
}

const JUP_MARKETS: { sym: string; mint: string }[] = [
  { sym: 'SOL', mint: 'So11111111111111111111111111111111111111112' },
  { sym: 'ETH', mint: '7vfCXTUXx5WJV5JADk17DUJ4ksgau7utNKj4b963voxs' },
  { sym: 'BTC', mint: '3NZ9JMVBmGAqocybic2c7LQCJScmgsAZ6vQqTDzcqmJh' },
];

/** Jupiter Perps: three markets. market-stats gives price and 24h volume; there is no open-interest field, so OI stays blank. */
export async function loadJupiter(): Promise<Listed[]> {
  return cached('compare:jup-board', 60_000, async () => {
    const out: Listed[] = [];
    await Promise.all(JUP_MARKETS.map(async ({ sym, mint }) => {
      try {
        const [r, pool] = await Promise.all([
          extGet<{ price?: string; volume?: string }>(`https://perps-api.jup.ag/v1/market-stats?mint=${mint}`, undefined, 10000),
          extGet<{ openFeePercent?: string }>(`https://perps-api.jup.ag/v1/pool-info?mint=${mint}`, undefined, 10000).catch(() => null),
        ]);
        const mark = num(r.price);
        // One flat fee on open and on close (Jupiter docs); the price-impact fee is extra and needs on-chain custody data.
        const bps = num(pool?.openFeePercent) * 100 || 6;
        if (mark > 0) out.push(row('jupiter', sym, mark, num(r.volume), 0, fee(bps, bps, 'Jupiter Perps API (pool-info openFeePercent), charged on open and close. Price-impact fee is extra'), false, NO_FUNDING, { oiPending: true }));
      } catch { /* the other markets still count */ }
    }));
    if (!out.length) throw new Error('jupiter: no markets');
    return out.sort((a, b) => b.volume24h - a.volume24h);
  });
}

/** Derive: one bulk call. v is 24h USD volume, oi is in base units, f is the hourly funding rate. */
export async function loadDerive(): Promise<Listed[]> {
  return cached('compare:derive-board', 60_000, async () => {
    const r = await extGet<{ result?: { tickers?: Record<string, { M?: string; f?: string; stats?: { v?: string; oi?: string } }> } }>(
      'https://api.derive.xyz/v3/public/get_tickers', post({ instrument_type: 'perp' }));
    const out: Listed[] = [];
    for (const [native, t] of Object.entries(r.result?.tickers ?? {})) {
      const mark = num(t.M);
      if (!native.endsWith('-PERP') || !(mark > 0)) continue;
      out.push(row('derive', native, mark, num(t.stats?.v), num(t.stats?.oi) * mark, DERIVE_FEES, false, t.f != null ? perInterval(num(t.f), 1) : NO_FUNDING));
    }
    return out;
  });
}

/** QFEX: /md/contracts lists every market with USD volume and USD open interest. Funding is per its own interval. */
export async function loadQfex(): Promise<Listed[]> {
  return cached('compare:qfex-board', 60_000, async () => {
    const [r, ref] = await Promise.all([
      extGet<{ data?: { ticker_id?: string; last_price?: string; target_volume?: string; open_interest_usd?: string; long_open_interest_usd?: string; funding_rate?: string; funding_interval_minutes?: number; product_type?: string }[] }>('https://api.qfex.com/md/contracts'),
      cached('compare:qfex-ref', 1_800_000, () => extGet<{ data?: { symbol?: string; product_category?: string }[] }>('https://api.qfex.com/refdata')).catch(() => null),
    ]);
    const cat = new Map((ref?.data ?? []).map((x) => [String(x.symbol), String(x.product_category ?? '')]));
    const out: Listed[] = [];
    for (const m of r.data ?? []) {
      const native = String(m.ticker_id ?? '');
      const mark = num(m.last_price);
      if (!native || !(mark > 0) || (m.product_type && m.product_type !== 'Perpetual')) continue;
      out.push(row('qfex', native, mark, num(m.target_volume), m.long_open_interest_usd != null ? num(m.long_open_interest_usd) : oneSided(num(m.open_interest_usd)), QFEX_FEES[cat.get(native) ?? ''] ?? null, true,
        m.funding_rate != null ? perInterval(num(m.funding_rate), (m.funding_interval_minutes ?? 60) / 60) : NO_FUNDING));
    }
    return out;
  });
}

/** Vest: latest (mark, hourly funding), 24hr (quote volume) and oi (long and short, base units). */
export async function loadVest(): Promise<Listed[]> {
  return cached('compare:vest-board', 60_000, async () => {
    const B = 'https://server-prod.hz.vestmarkets.com/v2';
    const [latest, day, oi, info] = await Promise.all([
      extGet<{ tickers?: { symbol?: string; markPrice?: string; oneHrFundingRate?: string; status?: string }[] }>(`${B}/ticker/latest`),
      extGet<{ tickers?: { symbol?: string; quoteVolume?: string }[] }>(`${B}/ticker/24hr`),
      extGet<{ ois?: { symbol?: string; longOi?: string; shortOi?: string }[] }>(`${B}/oi`),
      cached('compare:vest-info', 1_800_000, () => extGet<{ symbols?: { symbol?: string; asset?: string }[] }>(`${B}/exchangeInfo`)).catch(() => null),
    ]);
    const asset = new Map((info?.symbols ?? []).map((x) => [String(x.symbol), String(x.asset ?? '')]));
    const vol = new Map((day.tickers ?? []).map((t) => [String(t.symbol), num(t.quoteVolume)]));
    const oiBy = new Map((oi.ois ?? []).map((t) => [String(t.symbol), num(t.longOi) + num(t.shortOi)]));
    const out: Listed[] = [];
    for (const m of latest.tickers ?? []) {
      const native = String(m.symbol ?? '');
      const mark = num(m.markPrice);
      if (!native || !(mark > 0) || (m.status && m.status !== 'TRADING')) continue;
      out.push(row('vest', native, mark, vol.get(native) ?? 0, (oiBy.get(native) ?? 0) * mark, vestFees(asset.get(native)), (asset.get(native) ?? 'crypto') !== 'crypto',
        m.oneHrFundingRate != null ? perInterval(num(m.oneHrFundingRate), 1) : NO_FUNDING));
    }
    return out;
  });
}

/** Ondo Perps: /contracts has USD volume and USD open interest, and the fee rates. */
export async function loadOndo(): Promise<Listed[]> {
  return cached('compare:ondo-board', 60_000, async () => {
    const r = await extGet<{ result?: { baseCurrency?: string; indexPrice?: string; lastPrice?: string; usdVolume?: string; openInterestUsd?: string; fundingRate?: string; makerFee?: string; takerFee?: string; disabled?: boolean; isClosed?: boolean; productType?: string; tags?: string[] }[] }>('https://api.ondoperps.xyz/v1/perps/contracts');
    const out: Listed[] = [];
    for (const m of r.result ?? []) {
      const base = String(m.baseCurrency ?? '');
      const mark = num(m.indexPrice) || num(m.lastPrice);
      if (!base || !(mark > 0) || m.disabled || (m.productType && m.productType !== 'perpetual')) continue;
      const fees: FeeInfo | null = m.makerFee != null && m.takerFee != null ? { makerBps: num(m.makerFee) * 1e4, takerBps: num(m.takerFee) * 1e4, source: 'Ondo Perps API (published contract fee rates)' } : null;
      const rwa = (m.tags ?? []).some((t) => t && t.toLowerCase() !== 'crypto');
      out.push(row('ondo', `${base}-USD`, mark, num(m.usdVolume), num(m.openInterestUsd), fees, rwa, m.fundingRate != null ? perInterval(num(m.fundingRate), 1) : NO_FUNDING));
    }
    return out;
  });
}

/** GMX: the official pairs feed lists every pool. One base asset has several pools and chains, so volume and OI are summed per asset. */
export async function loadGmx(): Promise<Listed[]> {
  return cached('compare:gmx-board', 90_000, async () => {
    type Pair = { base_currency?: string; product_type?: string; last_price?: number; target_volume?: number; open_interest?: number };
    // Official feeds per network, including Solana. OI is long+short in USD, correct for a pool venue (each position once).
    const chains = ['arbitrum', 'avalanche', 'megaeth', 'solana'];
    const lists = await Promise.all(chains.map((c) => extGet<Pair[]>(`https://${c}.gmxapi.io/v1/pairs`, undefined, 25000).catch(() => null)));
    if (!lists[0]) throw new Error('gmx: arbitrum feed failed');
    const by = new Map<string, { mark: number; vol: number; oi: number }>();
    for (const list of lists) {
      for (const p of list ?? []) {
        const base = String(p.base_currency ?? '');
        if (p.product_type !== 'Perpetual' || !base) continue;
        const cur = by.get(base) ?? { mark: 0, vol: 0, oi: 0 };
        cur.vol += num(p.target_volume);
        cur.oi += num(p.open_interest);
        if (num(p.last_price) > 0) cur.mark = num(p.last_price);
        by.set(base, cur);
      }
    }
    return [...by.entries()].filter(([, v]) => v.mark > 0).map(([base, v]) => row('gmx', base, v.mark, v.vol, v.oi, GMX_FEES, false));
  });
}

/** Arcus: /markets has notional volume, base-unit OI, mark and the published base fees. Funding is hourly. */
export async function loadArcus(): Promise<Listed[]> {
  return cached('compare:arcus-board', 60_000, async () => {
    const r = await extGet<{ markets?: { marketDisplayName?: string; status?: string; type?: string; category?: string; markPrice?: string; volume24hNotional?: string; openInterest?: string; fundingRate?: string; baseMakerFeePpm?: number; baseTakerFeePpm?: number }[] }>('https://api.arcus.xyz/v1/markets');
    const out: Listed[] = [];
    for (const m of r.markets ?? []) {
      const native = String(m.marketDisplayName ?? '');
      const mark = num(m.markPrice);
      if (!native || !(mark > 0) || m.status !== 'ONLINE' || (m.type && m.type !== 'PERPETUAL')) continue;
      const fees: FeeInfo | null = m.baseMakerFeePpm != null && m.baseTakerFeePpm != null ? { makerBps: m.baseMakerFeePpm / 100, takerBps: m.baseTakerFeePpm / 100, source: 'Arcus API, base fee tier' } : null;
      out.push(row('arcus', native, mark, num(m.volume24hNotional), num(m.openInterest) * mark, fees, !!m.category && m.category !== 'CRYPTO',
        m.fundingRate != null ? perInterval(num(m.fundingRate), 1) : NO_FUNDING));
    }
    return out;
  });
}

/** SoDEX (SoSoValue perps): all-ticker call with USD volume, base-unit OI, mark and hourly funding. */
export async function loadSodex(): Promise<Listed[]> {
  return cached('compare:sodex-board', 60_000, async () => {
    const r = await extGet<{ data?: { symbol?: string; markPrice?: string; quoteVolume?: string; openInterest?: string; fundingRate?: string }[] }>('https://mainnet-gw.sodex.dev/api/v1/perps/markets/tickers');
    const out: Listed[] = [];
    for (const m of r.data ?? []) {
      const native = String(m.symbol ?? '');
      const mark = num(m.markPrice);
      if (!native || !(mark > 0)) continue;
      out.push(row('sodex', native, mark, num(m.quoteVolume), oneSided(num(m.openInterest) * mark), SODEX_FEES, false, m.fundingRate != null ? perInterval(num(m.fundingRate), 1) : NO_FUNDING));
    }
    return out;
  });
}

// ---------------------------------------------------------------------------------------------
// One call per market: filled in the background
// ---------------------------------------------------------------------------------------------

/** Grvt: every instrument has its own ticker call. Volume is buy plus sell quote volume, funding is a percent per 8h. */
export function loadGrvt(): Listed[] {
  return background('compare:grvt-board', 90_000, async () => {
    const MD = 'https://market-data.grvt.io/full/v1';
    const ins = await cached('compare:grvt-ins', 1_800_000, () => extGet<{ result?: { instrument?: string }[] }>(`${MD}/all_instruments`, post({ is_active: true, kinds: ['PERPETUAL'] })));
    const names = (ins.result ?? []).map((i) => String(i.instrument ?? '')).filter(Boolean);
    const out: Listed[] = [];
    await pool(names, 8, async (name) => {
      const t = (await extGet<{ result?: { mark_price?: string; buy_volume_24h_q?: string; sell_volume_24h_q?: string; open_interest?: string; funding_rate_8h_curr?: string; status?: string } }>(`${MD}/ticker`, post({ instrument: name }), 10000)).result;
      const mark = num(t?.mark_price);
      if (!t || !(mark > 0) || (t.status && t.status !== 'ACTIVE')) return;
      out.push(row('grvt', name, mark, num(t.buy_volume_24h_q) + num(t.sell_volume_24h_q), num(t.open_interest) * mark, GRVT_FEES, false,
        t.funding_rate_8h_curr != null ? perInterval(num(t.funding_rate_8h_curr) / 100, 8) : NO_FUNDING));
    });
    return out;
  });
}

/** ApeX: the symbol list is one call, tickers are one call per symbol. Turnover is USD, OI is in base units, funding is hourly. */
export function loadApex(): Listed[] {
  return background('compare:apex-board', 90_000, async () => {
    const B = 'https://omni.apex.exchange/api/v3';
    const syms = await cached('compare:apex-syms', 1_800_000, async () => {
      const r = await extGet<{ data?: { contractConfig?: { perpetualContract?: { crossSymbolName?: string; enableTrade?: boolean; isPrelaunch?: boolean }[] } } }>(`${B}/symbols`, undefined, 30000);
      return (r.data?.contractConfig?.perpetualContract ?? []).filter((c) => c.enableTrade && !c.isPrelaunch && c.crossSymbolName).map((c) => String(c.crossSymbolName));
    });
    const out: Listed[] = [];
    await pool(syms, 6, async (sym) => {
      const r = await extGet<{ data?: { markPrice?: string; lastPrice?: string; turnover24h?: string; openInterest?: string; fundingRate?: string }[] }>(`${B}/ticker?symbol=${encodeURIComponent(sym)}`, undefined, 10000);
      const t = r.data?.[0];
      const mark = num(t?.markPrice) || num(t?.lastPrice);
      if (!t || !(mark > 0)) return;
      out.push(row('apex', sym, mark, num(t.turnover24h), oneSided(num(t.openInterest) * mark), APEX_FEES, false, t.fundingRate != null ? perInterval(num(t.fundingRate), 1) : NO_FUNDING));
    });
    return out;
  });
}

/** edgeX: contract list is one call, tickers are one call per contract. Value is USD volume, OI is in base units, funding is per 4h. */
export function loadEdgex(): Listed[] {
  return background('compare:edgex-board', 90_000, async () => {
    const B = 'https://edgex-prod-v2.edgex.exchange/api/v2/public';
    const contracts = await cached('compare:edgex-meta2', 1_800_000, async () => {
      const r = await extGet<{ data?: { contractList?: { contractId?: string; contractName?: string; enableTrade?: boolean; enableDisplay?: boolean; fundingRateIntervalMin?: string; defaultMakerFeeRate?: string; defaultTakerFeeRate?: string }[] } }>(`${B}/meta/getMetaData`, undefined, 30000);
      return (r.data?.contractList ?? []).filter((c) => c.enableTrade && c.enableDisplay && c.contractId && c.contractName)
        .map((c) => ({ id: String(c.contractId), name: String(c.contractName), hours: (num(c.fundingRateIntervalMin) || 240) / 60, fees: c.defaultMakerFeeRate != null && c.defaultTakerFeeRate != null ? fee(num(c.defaultMakerFeeRate) * 1e4, num(c.defaultTakerFeeRate) * 1e4, 'edgeX API (contract default rates), Regular User tier') : null }));
    });
    const out: Listed[] = [];
    await pool(contracts, 8, async (c) => {
      const r = await extGet<{ data?: { markPrice?: string; lastPrice?: string; value?: string; openInterest?: string; fundingRate?: string }[] }>(`${B}/quote/getTicker?contractId=${c.id}`, undefined, 10000);
      const t = r.data?.[0];
      const mark = num(t?.markPrice) || num(t?.lastPrice);
      if (!t || !(mark > 0)) return;
      out.push(row('edgex', c.name, mark, num(t.value), num(t.openInterest) * mark, c.fees, false, t.fundingRate != null ? perInterval(num(t.fundingRate), c.hours) : NO_FUNDING, { contractId: c.id }));
    });
    return out;
  });
}

// ───────────────────────── Order books (spread, depth, slippage) ─────────────────────────
// Each venue's official public book endpoint, fetched in the background and cached for 8 s,
// then reduced with the same bookMetrics() the older venues use.

type Pair = [string, string];
const pairs = (a: Pair[] | undefined): Lvl[] => (a ?? []).map(([px, qty]) => ({ px: num(px), qty: num(qty) })).filter((l) => l.px > 0 && l.qty > 0);
const objs = (a: { price?: string; size?: string }[] | undefined): Lvl[] => (a ?? []).map((l) => ({ px: num(l.price), qty: num(l.size) })).filter((l) => l.px > 0 && l.qty > 0);

/** Derive publishes books on WebSocket only: open the public socket, take the first snapshot, close it. */
function deriveBook(instrument: string): Promise<BookMetrics | null> {
  const WS = (globalThis as { WebSocket?: typeof WebSocket }).WebSocket;
  if (!WS) return Promise.resolve(null);
  return new Promise((resolve) => {
    let done = false;
    const ws = new WS('wss://api.derive.xyz/v3/ws');
    const finish = (v: BookMetrics | null) => { if (done) return; done = true; clearTimeout(t); try { ws.close(); } catch { /* ignore */ } resolve(v); };
    const t = setTimeout(() => finish(null), 7000);
    ws.onopen = () => ws.send(JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'subscribe', params: { channels: [`orderbook.${instrument}.1.100`] } }));
    ws.onerror = () => finish(null);
    ws.onmessage = (ev) => {
      try {
        const d = JSON.parse(String(ev.data))?.params?.data;
        if (d?.bids) finish(bookMetrics(pairs(d.bids), pairs(d.asks)));
      } catch { /* ignore */ }
    };
  });
}

const BOOK_FETCH: Partial<Record<string, (m: Listed) => Promise<BookMetrics | null>>> = {
  popdex: async (m) => {
    const r = await extGet<{ data?: { bids?: Pair[]; asks?: Pair[] } }>(`https://api.popdex.xyz/api/v1/public/market/orderbook?category=Futures&symbol=${encodeURIComponent(m.native)}&limit=200`, undefined, 8000);
    return bookMetrics(pairs(r.data?.bids), pairs(r.data?.asks));
  },
  derive: (m) => deriveBook(m.native),
  qfex: async (m) => {
    const r = await extGet<{ bids?: Pair[]; asks?: Pair[] }>(`https://api.qfex.com/md/orderbook/${encodeURIComponent(m.native)}`, undefined, 8000);
    return bookMetrics(pairs(r.bids), pairs(r.asks));
  },
  edgex: async (m) => {
    const id = String(m.extra?.contractId ?? '');
    if (!id) return null;
    const r = await extGet<{ data?: { bids?: { price?: string; size?: string }[]; asks?: { price?: string; size?: string }[] }[] }>(`https://edgex-prod-v2.edgex.exchange/api/v2/public/quote/getDepth?contractId=${id}&level=200`, undefined, 8000);
    const b = r.data?.[0];
    return bookMetrics(objs(b?.bids), objs(b?.asks));
  },
  vest: async (m) => {
    const r = await extGet<{ bids?: Pair[]; asks?: Pair[] }>(`https://server-prod.hz.vestmarkets.com/v2/depth?symbol=${encodeURIComponent(m.native)}&limit=100`, undefined, 8000);
    return bookMetrics(pairs(r.bids), pairs(r.asks));
  },
  ondo: async (m) => {
    const r = await extGet<{ result?: { bids?: Pair[]; asks?: Pair[] } }>(`https://api.ondoperps.xyz/v1/perps/depth?market=${encodeURIComponent(`${m.native}.P`)}&depth=100`, undefined, 8000);
    return bookMetrics(pairs(r.result?.bids), pairs(r.result?.asks));
  },
  apex: async (m) => {
    const r = await extGet<{ data?: { a?: Pair[]; b?: Pair[] } }>(`https://omni.apex.exchange/api/v3/depth?symbol=${encodeURIComponent(m.native.replace('-', ''))}&limit=200`, undefined, 8000);
    return bookMetrics(pairs(r.data?.b), pairs(r.data?.a));
  },
  grvt: async (m) => {
    const r = await extGet<{ result?: { bids?: { price?: string; size?: string }[]; asks?: { price?: string; size?: string }[] } }>('https://market-data.grvt.io/full/v1/book', post({ instrument: m.native, depth: 100 }), 8000);
    return bookMetrics(objs(r.result?.bids), objs(r.result?.asks));
  },
  sodex: async (m) => {
    const r = await extGet<{ data?: { bids?: Pair[]; asks?: Pair[] } }>(`https://mainnet-gw.sodex.dev/api/v1/perps/markets/${encodeURIComponent(m.native)}/orderbook?limit=100`, undefined, 8000);
    return bookMetrics(pairs(r.data?.bids), pairs(r.data?.asks));
  },
  arcus: async (m) => {
    const r = await extGet<{ bids?: Pair[]; asks?: Pair[] }>(`https://api.arcus.xyz/v1/l2OrderBook/${encodeURIComponent(m.native)}?nLevels=100`, undefined, 8000);
    return bookMetrics(pairs(r.bids), pairs(r.asks));
  },
};

/** The cache key and fetcher for one market's book, or null when the venue has no book source. */
export function newVenueBook(m: Listed): { key: string; fn: () => Promise<BookMetrics | null> } | null {
  const f = BOOK_FETCH[m.venue];
  if (!f) return null;
  const key = `compare:book:${m.venue}:${m.native}`;
  return { key, fn: () => cached(key, 8_000, () => f(m)) };
}

/** Why a new venue can show a dash for the book columns. */
export const NEW_VENUE_BOOK_NOTE: Partial<Record<string, string>> = {
  jupiter: 'Jupiter Perps trades against the JLP pool, so there is no order book. The price-impact fee scale is only readable on-chain, so slippage is not shown.',
  gmx: 'GMX trades against liquidity pools, so there is no order book. Its price impact is set by on-chain parameters that GMX does not publish through its API, so slippage is not shown.',
  vest: 'Vest publishes only the top 20 levels, so the book is too shallow to size $10k+ trades.',
};
