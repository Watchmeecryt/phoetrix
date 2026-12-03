import 'server-only';
import { cached, dropCache, extGet, peek, phoenixGet, writeCache } from './cache';
import { getMarkets } from './phoenix';
import { NEW_VENUE_BOOK_NOTE, newVenueBook, loadApex, loadArcus, loadDerive, loadEdgex, loadGmx, loadGrvt, loadJupiter, loadOndo, loadPopdex, loadQfex, loadSodex, loadVest } from './compareMore';
import { bookMetrics, type Lvl } from './bookMetrics';
import { VENUES, venueOrder, buildSymbolResolver, stripSymbol, type VenueId } from '@/lib/venues';

import type { BookMetrics, ComparePayload, FeeInfo, FundingGap, Lead, SharedMarket, VenueMarket, VenueSummary } from '@/lib/compareTypes';
export type { BookMetrics, ComparePayload, FeeInfo, FundingGap, Lead, SharedMarket, VenueMarket, VenueSummary };

const HL = 'https://api.hyperliquid.xyz/info';
const LT = 'https://mainnet.zklighter.elliot.ai/api/v1';
const EX = 'https://api.starknet.extended.exchange/api/v1';
const VAR = 'https://omni-client-api.prod.ap-northeast-1.variational.io/metadata/v2/stats';
const RISE = 'https://api.rise.trade/v1/markets';
const RISE_BOOK = 'https://api.rise.trade/v1/orderbook';
const PAC_BOOK = 'https://api.pacifica.fi/api/v1/book';
const PDX_BOOK = 'https://api.prod.paradex.trade/v1/orderbook';
const PAC = 'https://api.pacifica.fi/api/v1/info/prices';
const BP = 'https://api.backpack.exchange/api/v1';
const AS = 'https://fapi.asterdex.com/fapi/v1';
const PDX = 'https://api.prod.paradex.trade/v1/markets/summary?market=ALL';
const YEAR_H = 24 * 365;
const RWA = new Set(['Stocks', 'ETF', 'Commodities']);
const PRIORITY = ['BTC', 'ETH', 'SOL', 'HYPE'];

const HL_FEES: FeeInfo = { makerBps: 1.5, takerBps: 4.5, source: 'Hyperliquid docs, base tier' };
const LT_FEES: FeeInfo = { makerBps: 0, takerBps: 0, source: 'Lighter API (matches official docs, standard account)' };

function canon(raw: string): string {
  return stripSymbol(raw);
}

/** Convert a funding rate quoted for a fixed interval (CEX default 8h, as a fraction) into hourly and yearly percent. */
function fromIntervalFrac(rateFrac: number, intervalHours = 8) {
  if (!Number.isFinite(rateFrac)) return { hourly: null as number | null, yearly: null as number | null };
  return { hourly: (rateFrac / intervalHours) * 100, yearly: rateFrac * (24 / intervalHours) * 365 * 100 };
}

const BN_FEES: FeeInfo = { makerBps: 2, takerBps: 5, source: 'Binance USD-M futures fee schedule, base tier (regular user)' };
const BB_FEES: FeeInfo = { makerBps: 2, takerBps: 5.5, source: 'Bybit trading fee structure, base tier (VIP 0)' };
const VAR_FEES: FeeInfo = { makerBps: 0, takerBps: 0, source: 'Variational docs: no trading fees; the liquidity provider earns the bid/ask spread instead' };
const RISE_FEES: FeeInfo = { makerBps: 1, takerBps: 3, source: 'RISEx docs, Tier 1 (rolling 14-day volume under $5M)' };
const PAC_FEES: FeeInfo = { makerBps: 1.5, takerBps: 4, source: 'Pacifica docs, Tier 1 perpetual fees ($0 volume)' };
const BP_FEES: FeeInfo = { makerBps: 2, takerBps: 5, source: 'Backpack docs, Tier 1 futures fees' };
const PDX_FEES: FeeInfo = { makerBps: 0, takerBps: 0, source: 'Paradex docs, Retail (web app) orders. API/Pro orders pay 0.5 bps maker and from 4.5 bps taker' };
const AS_GROUP_B = new Set(['AEONUSDT', 'ASTEROIDUSDT', 'AVLUSDT', 'BAYUSDT', 'BASECATUSDT', 'CARDSUSDT', 'CATEUSDT', 'DELTAUSDT', 'FONEUSDT', 'MEMEUSDT', 'MARSCOINUSDT', 'NESUSDT', 'OUSDT', 'OKBUSDT', 'PREDICTUSDT', 'PUNDIAIUSDT', 'RTXUSDT', '1000NEXUSDT', 'B3USDT', 'BLENDUSDT', 'PENGUINUSDT', 'SKHYNIXUSDT']);
function asterFees(native: string, rwa: boolean): FeeInfo {
  if (rwa) return { makerBps: 0, takerBps: 1.25, source: 'Aster docs, RWA perpetuals (flat 1.25 bps taker, 0 maker)' };
  if (AS_GROUP_B.has(native)) return { makerBps: 0, takerBps: 10, source: 'Aster docs, Crypto Group B, base VIP tier' };
  return { makerBps: 0, takerBps: 4, source: 'Aster docs, Crypto General, base VIP tier' };
}
const VAR_NOTE = 'Variational is quote-based (RFQ): it publishes bid and ask prices for $1k and $100k trades instead of an order book. The spread and $100k cost come from those quotes; depth and the $10k and $1M figures are not published.';
const PAC_NOTE = 'Pacifica’s public book shows only the 10 best levels on each side, so depth can read low, and a blank slippage means those levels could not fill the size.';
const OK_FEES: FeeInfo = { makerBps: 2, takerBps: 5, source: 'OKX fees, base tier (regular user)' };

function num(v: unknown): number {
  const n = typeof v === 'number' ? v : Number(v);
  return Number.isFinite(n) ? n : 0;
}

/** Bybit fallback only: official UI is single-counted since 11 June 2026; use when singleOpenInterestValue is absent. */
function oneSided(oi: number): number {
  return oi > 0 ? oi / 2 : 0;
}

async function safe<T>(p: Promise<T>): Promise<T | null> {
  try { return await p; } catch { return null; }
}

export type Listed = { venue: VenueId; canon: string; native: string; mark: number; volume24h: number; oiUsd: number; fundingHourly: number | null; fundingYearly: number | null; fees: FeeInfo | null; isRwa: boolean; name?: string; logo?: string | null; sector?: string; extra?: Record<string, unknown> };

async function loadPhoenix(): Promise<Listed[]> {
  const rows = await getMarkets();
  const out: Listed[] = [];
  for (const m of rows) {
    if (!(m.mark > 0)) continue;
    const hourly = m.fundingHourly;
    const yearly = m.fundingApr;
    out.push({
      venue: 'phoenix',
      canon: canon(m.symbol),
      native: m.symbol,
      mark: m.mark,
      volume24h: m.volume24h,
      oiUsd: m.oiUsd,
      fundingHourly: Number.isFinite(hourly) ? hourly : null,
      fundingYearly: Number.isFinite(yearly) ? yearly : null,
      fees: { makerBps: (m.makerFee ?? 0) * 10_000, takerBps: (m.takerFee ?? 0) * 10_000, source: 'Phoenix API' },
      isRwa: RWA.has(m.sector),
      name: m.name,
      logo: m.logo,
      sector: m.sector,
    });
  }
  return out;
}

async function hlPost<T>(body: unknown): Promise<T> {
  return extGet<T>(HL, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }, 20000);
}

async function loadHyperliquid(): Promise<Listed[]> {
  return cached('compare:hl-board', 60_000, async () => {
    const out: Listed[] = [];
    const ingest = (universe: { name: string; isDelisted?: boolean }[], ctxs: { markPx?: string; funding?: string; openInterest?: string; dayNtlVlm?: string }[], prefix: string, rwa: boolean) => {
      for (let i = 0; i < universe.length; i++) {
        const u = universe[i];
        if (!u || u.isDelisted) continue;
        const c = ctxs[i] ?? {};
        const mark = num(c.markPx);
        if (!(mark > 0)) continue;
        const native = prefix && !u.name.includes(':') ? `${prefix}:${u.name}` : u.name; // dex markets already come back as dex:NAME
        const fund = c.funding != null ? num(c.funding) : null; // fraction per hour
        const hourly = fund == null ? null : fund * 100;
        out.push({
          venue: 'hyperliquid',
          canon: canon(native),
          native,
          mark,
          volume24h: num(c.dayNtlVlm),
          // Official app displays openInterest (coin units) × mark, unhalved.
          oiUsd: num(c.openInterest) * mark,
          fundingHourly: hourly,
          fundingYearly: hourly == null ? null : hourly * 24 * 365,
          fees: HL_FEES,
          isRwa: rwa,
        });
      }
    };
    const main = await hlPost<[ { universe: { name: string; isDelisted?: boolean }[] }, { markPx?: string; funding?: string; openInterest?: string; dayNtlVlm?: string }[] ]>({ type: 'metaAndAssetCtxs' });
    if (Array.isArray(main) && main[0]?.universe && Array.isArray(main[1])) ingest(main[0].universe, main[1], '', false);
    const dexs = await safe(hlPost<(null | { name?: string })[]>({ type: 'perpDexs' }));
    const names = (dexs ?? []).map((d) => d?.name?.trim()).filter((n): n is string => !!n);
    const pieces = await Promise.all(names.map((name) => safe(hlPost<[ { universe: { name: string; isDelisted?: boolean }[] }, { markPx?: string; funding?: string; openInterest?: string; dayNtlVlm?: string }[] ]>({ type: 'metaAndAssetCtxs', dex: name }))));
    names.forEach((name, i) => {
      const piece = pieces[i];
      if (Array.isArray(piece) && piece[0]?.universe && Array.isArray(piece[1])) ingest(piece[0].universe, piece[1], name, true);
    });
    return out;
  });
}

type LtRow = {
  symbol?: string; market_id?: number; mark_price?: string | number;
  daily_quote_token_volume?: string | number; open_interest?: string | number;
  maker_fee?: string | number; taker_fee?: string | number;
  market_config?: { symbol?: string };
};

async function loadLighter(): Promise<Listed[]> {
  return cached('compare:lt-board', 60_000, async () => {
    const r = await extGet<{ order_book_details?: LtRow[] }>(`${LT}/orderBookDetails?filter=perp`);
    const out: Listed[] = [];
    for (const m of r.order_book_details ?? []) {
      const native = String(m.symbol || m.market_config?.symbol || '');
      const mark = num(m.mark_price);
      if (!native || !(mark > 0)) continue;
      const maker = num(m.maker_fee) * 10_000;
      const taker = num(m.taker_fee) * 10_000;
      const fees: FeeInfo = Number.isFinite(maker) || Number.isFinite(taker)
        ? { makerBps: maker, takerBps: taker, source: 'Lighter API (matches official docs, standard account)' }
        : LT_FEES;
      out.push({
        venue: 'lighter',
        canon: canon(native),
        native,
        mark,
        volume24h: num(m.daily_quote_token_volume),
        oiUsd: num(m.open_interest) * mark,
        fundingHourly: null,
        fundingYearly: null,
        fees,
        isRwa: false,
        extra: { marketId: m.market_id },
      });
    }
    return out;
  });
}

type ExMkt = {
  name?: string; category?: string; isRfq?: boolean; status?: string;
  marketStats?: { dailyVolume?: string | number; openInterest?: string | number; fundingRate?: string | number; lastPrice?: string | number; markPrice?: string | number };
  tradingConfig?: { isRfq?: boolean };
};

async function loadExtended(): Promise<Listed[]> {
  return cached('compare:ex-board', 60_000, async () => {
    const r = await extGet<{ markets?: ExMkt[]; data?: ExMkt[] } | ExMkt[]>(`${EX}/info/markets`);
    const list = Array.isArray(r) ? r : (r.data ?? r.markets ?? []);
    const out: Listed[] = [];
    for (const m of list) {
      const native = String(m.name ?? '');
      const typ = String((m as { type?: string }).type ?? 'PERPETUAL').toUpperCase();
      if (typ && typ !== 'PERPETUAL') continue;
      const st = m.marketStats ?? {};
      const mark = num(st.markPrice ?? st.lastPrice);
      if (!native || !(mark > 0)) continue;
      const isRfq = !!(m.isRfq || m.tradingConfig?.isRfq);
      const cat = String(m.category ?? '');
      const isRwa = /rwa|stock|equity|commodity|etf/i.test(cat);
      // Skip dated/levered contracts so they do not collide with a spot-named share.
      if (/_\d/.test(canon(native))) continue;
      const fund = st.fundingRate != null ? num(st.fundingRate) : null; // fraction per hour
      const hourly = fund == null ? null : fund * 100;
      const fees: FeeInfo = {
        makerBps: 0,
        takerBps: isRwa ? 1.5 : 3.5,
        source: 'Extended docs, tier 1',
      };
      out.push({
        venue: 'extended',
        canon: canon(native),
        native,
        mark,
        volume24h: num(st.dailyVolume),
        // Official marketStats.openInterest is USD; the venue publishes this figure as-is.
        oiUsd: num(st.openInterest),
        fundingHourly: hourly,
        fundingYearly: hourly == null ? null : hourly * 24 * 365,
        fees,
        isRwa,
        extra: { isRfq },
      });
    }
    return out;
  });
}

async function bookPhoenix(symbol: string): Promise<BookMetrics | null> {
  return cached(`compare-book:phoenix:${symbol}`, 8_000, async () => {
    const r = await phoenixGet<{ bids: [number, number][]; asks: [number, number][] }>(`/v1/view/orderbook/${encodeURIComponent(symbol)}`);
    const bids = (r.bids ?? []).map(([px, qty]) => ({ px, qty }));
    const asks = (r.asks ?? []).map(([px, qty]) => ({ px, qty }));
    return bookMetrics(bids, asks);
  });
}

async function bookHl(coin: string): Promise<BookMetrics | null> {
  return cached(`compare-book:hl:${coin}`, 8_000, async () => {
    const r = await hlPost<{ levels?: [{ px: string; sz: string }[], { px: string; sz: string }[]] }>({ type: 'l2Book', coin });
    const bids = (r.levels?.[0] ?? []).map((l) => ({ px: num(l.px), qty: num(l.sz) }));
    const asks = (r.levels?.[1] ?? []).map((l) => ({ px: num(l.px), qty: num(l.sz) }));
    return bookMetrics(bids, asks);
  });
}

async function bookLighter(marketId: number): Promise<BookMetrics | null> {
  return cached(`compare-book:lt:${marketId}`, 8_000, async () => {
    const r = await extGet<{ bids?: { price: string; remaining_base_amount: string }[]; asks?: { price: string; remaining_base_amount: string }[] }>(`${LT}/orderBookOrders?market_id=${marketId}&limit=250`);
    const agg = (side: { price: string; remaining_base_amount: string }[] | undefined) => {
      const m = new Map<number, number>();
      for (const o of side ?? []) {
        const px = num(o.price), qty = num(o.remaining_base_amount);
        if (px > 0 && qty > 0) m.set(px, (m.get(px) ?? 0) + qty);
      }
      return [...m.entries()].map(([px, qty]) => ({ px, qty }));
    };
    return bookMetrics(agg(r.bids), agg(r.asks));
  });
}

async function bookExtended(native: string): Promise<BookMetrics | null> {
  return cached(`compare-book:ex:${native}`, 8_000, async () => {
    const r = await extGet<{ bid?: { price: string | number; qty: string | number }[]; ask?: { price: string | number; qty: string | number }[]; data?: { bid?: { price: string | number; qty: string | number }[]; ask?: { price: string | number; qty: string | number }[] } }>(`${EX}/info/markets/${encodeURIComponent(native)}/orderbook`);
    const book = r.data ?? r;
    const bids = (book.bid ?? []).map((l) => ({ px: num(l.price), qty: num(l.qty) }));
    const asks = (book.ask ?? []).map((l) => ({ px: num(l.price), qty: num(l.qty) }));
    return bookMetrics(bids, asks);
  });
}

async function fundingLighter(marketId: number): Promise<{ hourly: number; yearly: number } | null> {
  return cached(`compare-fund:lt:${marketId}`, 60_000, async () => {
    const end = Date.now();
    const start = end - 8 * 3600_000;
    const r = await extGet<{ fundings?: { rate?: string; timestamp?: number }[] }>(`${LT}/fundings?market_id=${marketId}&resolution=1h&start_timestamp=${start}&end_timestamp=${end}&count_back=8`);
    const last = (r.fundings ?? []).at(-1);
    if (!last || last.rate == null) return null;
    const hourly = num(last.rate); // percent per hour
    if (!Number.isFinite(hourly)) return null;
    return { hourly, yearly: hourly * 24 * 365 };
  });
}


const BN_HOSTS = [
  'https://fapi.binance.com',
  'https://fapi1.binance.com',
  'https://fapi2.binance.com',
  'https://fapi3.binance.com',
];
let bnHost: string | null = null;

async function bnGet<T>(path: string): Promise<T> {
  const hosts = bnHost ? [bnHost, ...BN_HOSTS.filter((h) => h !== bnHost)] : BN_HOSTS;
  let last: unknown = null;
  for (const host of hosts) {
    try {
      const v = await extGet<T>(`${host}${path}`, undefined, 7000);
      bnHost = host;
      return v;
    } catch (e) { last = e; }
  }
  throw last instanceof Error ? last : new Error('Binance public API unreachable');
}

async function loadBinance(): Promise<Listed[]> {
  const rows = await cached('compare:bn-board', 60_000, async () => {
    const [info, tickers, prem] = await Promise.all([
      bnGet<{ symbols?: { symbol: string; status: string; contractType: string; quoteAsset: string }[] }>('/fapi/v1/exchangeInfo'),
      bnGet<{ symbol: string; quoteVolume?: string; lastPrice?: string }[] | { symbol: string; quoteVolume?: string; lastPrice?: string }>('/fapi/v1/ticker/24hr'),
      bnGet<{ symbol: string; markPrice?: string; lastFundingRate?: string }[] | { symbol: string; markPrice?: string; lastFundingRate?: string }>('/fapi/v1/premiumIndex'),
    ]);
    const tradable = new Set(
      (info.symbols ?? [])
        .filter((s) => s.status === 'TRADING' && (s.contractType === 'PERPETUAL' || s.contractType === 'TRADIFI_PERPETUAL') && (s.quoteAsset === 'USDT' || s.quoteAsset === 'USDC'))
        .map((s) => s.symbol),
    );
    const tickList = Array.isArray(tickers) ? tickers : [tickers];
    const premList = Array.isArray(prem) ? prem : [prem];
    const vol = new Map(tickList.map((t) => [t.symbol, num(t.quoteVolume)]));
    const px = new Map(premList.map((t) => [t.symbol, t]));
    const out: Listed[] = [];
    for (const symbol of tradable) {
      const p = px.get(symbol);
      const mark = num(p?.markPrice);
      if (!(mark > 0)) continue;
      const fund = p?.lastFundingRate != null ? fromIntervalFrac(num(p.lastFundingRate)) : { hourly: null, yearly: null };
      out.push({
        venue: 'binance',
        canon: canon(symbol),
        native: symbol,
        mark,
        volume24h: vol.get(symbol) ?? 0,
        oiUsd: 0,
        fundingHourly: fund.hourly,
        fundingYearly: fund.yearly,
        fees: BN_FEES,
        isRwa: false,
        extra: { oiPending: true },
      });
    }
    return out;
  });
  return attachOpenInterest(rows, 'bn');
}

async function bookBinance(symbol: string): Promise<BookMetrics | null> {
  return cached(`compare-book:bn:${symbol}`, 8_000, async () => {
    const r = await bnGet<{ bids?: [string, string][]; asks?: [string, string][] }>(`/fapi/v1/depth?symbol=${encodeURIComponent(symbol)}&limit=1000`);
    return bookMetrics((r.bids ?? []).map(([px, qty]) => ({ px: num(px), qty: num(qty) })), (r.asks ?? []).map(([px, qty]) => ({ px: num(px), qty: num(qty) })));
  });
}

async function oiBinance(symbol: string): Promise<number | null> {
  const all = peek<Record<string, number>>('compare:bn-oi-all')?.value;
  if (all && all[symbol] != null) return all[symbol];
  return cached(`compare-oi:bn:${symbol}`, 20_000, async () => {
    const r = await bnGet<{ openInterest?: string }>(`/fapi/v1/openInterest?symbol=${encodeURIComponent(symbol)}`);
    const base = num(r.openInterest);
    return base > 0 ? base : null;
  });
}

async function loadBybit(): Promise<Listed[]> {
  return cached('compare:bb-board', 60_000, async () => {
    const r = await extGet<{ result?: { list?: { symbol: string; markPrice?: string; turnover24h?: string; openInterestValue?: string; singleOpenInterestValue?: string; fundingRate?: string; deliveryTime?: string }[] } }>('https://api.bybit.com/v5/market/tickers?category=linear');
    const out: Listed[] = [];
    for (const t of r.result?.list ?? []) {
      const native = t.symbol;
      if (!native || /[-_]/.test(native.replace(/USDT$|USDC$/i, ''))) continue;
      if (!(native.endsWith('USDT') || native.endsWith('USDC'))) continue;
      if (t.deliveryTime && t.deliveryTime !== '0') continue;
      const mark = num(t.markPrice);
      if (!(mark > 0)) continue;
      const fund = t.fundingRate != null ? fromIntervalFrac(num(t.fundingRate)) : { hourly: null, yearly: null };
      out.push({
        venue: 'bybit',
        canon: canon(native),
        native,
        mark,
        volume24h: num(t.turnover24h),
        // Bybit's official Markets/Trading/OI pages display single-counted OI since 11 June 2026.
        oiUsd: t.singleOpenInterestValue != null ? num(t.singleOpenInterestValue) : oneSided(num(t.openInterestValue)),
        fundingHourly: fund.hourly,
        fundingYearly: fund.yearly,
        fees: BB_FEES,
        isRwa: false,
      });
    }
    return out;
  });
}

async function bookBybit(symbol: string): Promise<BookMetrics | null> {
  return cached(`compare-book:bb:${symbol}`, 8_000, async () => {
    const r = await extGet<{ result?: { b?: [string, string][]; a?: [string, string][] } }>(`https://api.bybit.com/v5/market/orderbook?category=linear&symbol=${encodeURIComponent(symbol)}&limit=200`);
    const b = r.result?.b ?? [];
    const a = r.result?.a ?? [];
    return bookMetrics(b.map(([px, qty]) => ({ px: num(px), qty: num(qty) })), a.map(([px, qty]) => ({ px: num(px), qty: num(qty) })));
  });
}

async function loadOkx(): Promise<Listed[]> {
  return cached('compare:ok-board', 60_000, async () => {
    const [tick, oi, inst] = await Promise.all([
      extGet<{ data?: { instId: string; last?: string; volCcy24h?: string }[] }>('https://www.okx.com/api/v5/market/tickers?instType=SWAP'),
      extGet<{ data?: { instId: string; oiUsd?: string }[] }>('https://www.okx.com/api/v5/public/open-interest?instType=SWAP'),
      extGet<{ data?: { instId: string; state?: string; ctType?: string; ctVal?: string; settleCcy?: string; expTime?: string }[] }>('https://www.okx.com/api/v5/public/instruments?instType=SWAP'),
    ]);
    const instBy = new Map((inst.data ?? []).map((i) => [i.instId, i]));
    const oiBy = new Map((oi.data ?? []).map((i) => [i.instId, num(i.oiUsd)]));
    const out: Listed[] = [];
    for (const t of tick.data ?? []) {
      const id = t.instId;
      if (!id || !(id.endsWith('-USDT-SWAP') || id.endsWith('-USDC-SWAP'))) continue;
      const meta = instBy.get(id);
      if (meta && meta.state && meta.state !== 'live') continue;
      if (meta?.ctType && meta.ctType !== 'linear') continue;
      if (meta?.expTime) continue;
      const mark = num(t.last);
      if (!(mark > 0)) continue;
      const ctVal = num(meta?.ctVal ?? 1) || 1;
      out.push({
        venue: 'okx',
        canon: canon(id),
        native: id,
        mark,
        volume24h: num(t.volCcy24h) * mark,
        oiUsd: oiBy.get(id) ?? 0,
        fundingHourly: null,
        fundingYearly: null,
        fees: OK_FEES,
        isRwa: false,
        extra: { ctVal },
      });
    }
    return out;
  });
}

async function bookOkx(instId: string, ctVal: number): Promise<BookMetrics | null> {
  return cached(`compare-book:ok:${instId}`, 8_000, async () => {
    const r = await extGet<{ data?: { bids?: string[][]; asks?: string[][] }[] }>(`https://www.okx.com/api/v5/market/books?instId=${encodeURIComponent(instId)}&sz=400`);
    const book = r.data?.[0];
    const mul = ctVal > 0 ? ctVal : 1;
    const bids = (book?.bids ?? []).map((l) => ({ px: num(l[0]), qty: num(l[1]) * mul }));
    const asks = (book?.asks ?? []).map((l) => ({ px: num(l[0]), qty: num(l[1]) * mul }));
    return bookMetrics(bids, asks);
  });
}

async function fundingOkx(instId: string) {
  return cached(`compare-fund:ok:${instId}`, 60_000, async () => {
    const r = await extGet<{ data?: { fundingRate?: string }[] }>(`https://www.okx.com/api/v5/public/funding-rate?instId=${encodeURIComponent(instId)}`);
    const rate = r.data?.[0]?.fundingRate;
    if (rate == null) return null;
    const f = fromIntervalFrac(num(rate));
    return f.hourly == null ? null : { hourly: f.hourly, yearly: f.yearly! };
  });
}


/** Hourly and yearly percent from a rate (fraction) that applies once per `intervalHours`. */
function perInterval(rateFrac: number, intervalHours: number) {
  if (!Number.isFinite(rateFrac) || !(intervalHours > 0)) return { fundingHourly: null as number | null, fundingYearly: null as number | null };
  const hourly = (rateFrac / intervalHours) * 100;
  return { fundingHourly: hourly, fundingYearly: hourly * YEAR_H };
}

type VarRate = { annualized_rate?: string; annualized_long_rate?: string; annualized_short_rate?: string };
type VarListing = {
  ticker?: string; contract_type?: string; name?: string; mark_price?: string;
  volume_24h?: string; open_interest?: { long_open_interest?: string; short_open_interest?: string };
  funding?: { last?: VarRate | null; next?: VarRate | null; interval_seconds?: number } | null;
  quotes?: { base?: { bid?: string; ask?: string }; size_1k?: { bid?: string; ask?: string }; size_100k?: { bid?: string; ask?: string } };
};

/** Perp funding is a single annualised rate. Swaps publish separate long and short rates, so they are left blank here rather than forced into one number. */
function variationalFunding(m: VarListing): { fundingHourly: number | null; fundingYearly: number | null } {
  if (m.contract_type === 'swap') return { fundingHourly: null, fundingYearly: null };
  const ann = m.funding?.last?.annualized_rate;
  if (ann == null) return { fundingHourly: null, fundingYearly: null };
  const yearly = num(ann) * 100;
  return { fundingHourly: yearly / YEAR_H, fundingYearly: yearly };
}

/**
 * Variational Omni: one public call lists every perpetual and swap.
 * Per-market OI is trader long + short (each position once). The platform
 * `open_interest` field is double-sided (trader + OLP) and is halved if we
 * fall back to it. Totals prefer the official `total_volume_24h` and halved
 * headline OI when those exceed the sum of listings (the API can omit some
 * listings even though `num_markets` counts them).
 */
async function loadVariational(): Promise<Listed[]> {
  return cached('compare:var-board', 60_000, async () => {
    const r = await extGet<{ listings?: VarListing[]; total_volume_24h?: string; open_interest?: string; num_markets?: number }>(VAR);
    const out: Listed[] = [];
    const platformVolume24h = num(r.total_volume_24h);
    const platformOiUsd = num(r.open_interest) > 0 ? num(r.open_interest) / 2 : 0;
    const numMarkets = r.num_markets ?? 0;
    const platform = { platformVolume24h, platformOiUsd, numMarkets };
    for (const m of r.listings ?? []) {
      if (!m.ticker) continue;
      const mark = num(m.mark_price);
      if (!(mark > 0)) continue;
      const longOi = num(m.open_interest?.long_open_interest);
      const shortOi = num(m.open_interest?.short_open_interest);
      const isSwap = m.contract_type === 'swap';
      out.push({
        venue: 'variational', canon: canon(m.ticker), native: m.ticker, mark,
        volume24h: num(m.volume_24h), oiUsd: longOi + shortOi,
        ...variationalFunding(m),
        fees: VAR_FEES, isRwa: isSwap, name: m.name,
        extra: { longOi, shortOi, quotes: m.quotes, contractType: m.contract_type },
      });
    }
    if (out[0]) out[0] = { ...out[0], extra: { ...out[0].extra, ...platform } };
    return out;
  });
}

type RiseMkt = { market_id?: string; display_name?: string; active?: boolean; last_price?: string; mark_price?: string; quote_volume_24h?: string; open_interest?: string; current_funding_rate?: string; funding_interval?: string };

/** RISEx: one call. Official markets page and API display open_interest × mark, unhalved. Funding is per its own interval (1h). */
async function loadRisex(): Promise<Listed[]> {
  return cached('compare:rise-board', 60_000, async () => {
    const r = await extGet<{ data?: { markets?: RiseMkt[] } }>(RISE);
    const out: Listed[] = [];
    for (const m of r.data?.markets ?? []) {
      const native = String(m.display_name ?? '');
      const mark = num(m.mark_price);
      if (!native || m.active === false || !(mark > 0)) continue;
      const hours = num(m.funding_interval) / 3.6e12 || 1;
      const f = m.current_funding_rate != null ? perInterval(num(m.current_funding_rate), hours) : { fundingHourly: null, fundingYearly: null };
      out.push({ venue: 'risex', canon: canon(native), native, mark, volume24h: num(m.quote_volume_24h), oiUsd: num(m.open_interest) * mark, ...f, fees: RISE_FEES, isRwa: false, extra: { marketId: m.market_id } });
    }
    return out;
  });
}

type PacRow = { symbol?: string; mark?: string; funding?: string; open_interest?: string; volume_24h?: string };

/** Pacifica: one call. Funding is paid hourly (Pacifica docs); OI is in base units. */
async function loadPacifica(): Promise<Listed[]> {
  return cached('compare:pac-board', 60_000, async () => {
    const r = await extGet<{ data?: PacRow[] }>(PAC);
    const out: Listed[] = [];
    for (const m of r.data ?? []) {
      const native = String(m.symbol ?? '');
      const mark = num(m.mark);
      // Spot pairs such as SOL-USDC share this feed; keep perps only.
      if (!native || native.includes('-') || !(mark > 0)) continue;
      const f = m.funding != null ? perInterval(num(m.funding), 1) : { fundingHourly: null, fundingYearly: null };
      out.push({ venue: 'pacifica', canon: canon(native), native, mark, volume24h: num(m.volume_24h), oiUsd: num(m.open_interest) * mark, ...f, fees: PAC_FEES, isRwa: false });
    }
    return out;
  });
}

/** Backpack: three bulk calls. Funding settles hourly (fundingInterval 3,600,000 ms); OI is in base units. */
async function loadBackpack(): Promise<Listed[]> {
  return cached('compare:bp-board', 60_000, async () => {
    const [tick, oi, mp] = await Promise.all([
      extGet<{ symbol: string; quoteVolume?: string }[]>(`${BP}/tickers`),
      extGet<{ symbol: string; openInterest?: string }[]>(`${BP}/openInterest`),
      extGet<{ symbol: string; markPrice?: string; fundingRate?: string }[]>(`${BP}/markPrices`),
    ]);
    const vol = new Map(tick.map((t) => [t.symbol, num(t.quoteVolume)]));
    const oiBy = new Map(oi.map((t) => [t.symbol, num(t.openInterest)]));
    const out: Listed[] = [];
    for (const m of mp) {
      if (!m.symbol?.endsWith('_PERP')) continue;
      const mark = num(m.markPrice);
      if (!(mark > 0)) continue;
      const f = m.fundingRate != null ? perInterval(num(m.fundingRate), 1) : { fundingHourly: null, fundingYearly: null };
      out.push({ venue: 'backpack', canon: canon(m.symbol), native: m.symbol, mark, volume24h: vol.get(m.symbol) ?? 0, oiUsd: (oiBy.get(m.symbol) ?? 0) * mark, ...f, fees: BP_FEES, isRwa: false });
    }
    return out;
  });
}

/** Aster: Binance-style. Bulk tickers, mark and funding. OI is per-symbol only, filled in the background across every market. */
async function loadAster(): Promise<Listed[]> {
  const rows = await cached('compare:as-board', 60_000, async () => {
    const [tick, prem, info] = await Promise.all([
      extGet<{ symbol: string; quoteVolume?: string }[]>(`${AS}/ticker/24hr`),
      extGet<{ symbol: string; markPrice?: string; lastFundingRate?: string }[]>(`${AS}/premiumIndex`),
      cached('compare:as-info', 300_000, () => extGet<{ symbol: string; fundingIntervalHours?: number }[]>(`${AS}/fundingInfo`)).catch(() => []),
    ]);
    const vol = new Map(tick.map((t) => [t.symbol, num(t.quoteVolume)]));
    const hrs = new Map((info ?? []).map((i) => [i.symbol, i.fundingIntervalHours ?? 8]));
    const out: Listed[] = [];
    for (const m of prem) {
      if (!/(USDT|USDC|USD|USD1)$/.test(m.symbol)) continue;
      const mark = num(m.markPrice);
      if (!(mark > 0)) continue;
      const f = m.lastFundingRate != null ? perInterval(num(m.lastFundingRate), hrs.get(m.symbol) ?? 8) : { fundingHourly: null, fundingYearly: null };
      out.push({ venue: 'aster', canon: canon(m.symbol), native: m.symbol, mark, volume24h: vol.get(m.symbol) ?? 0, oiUsd: 0, ...f, fees: asterFees(m.symbol, false), isRwa: false, extra: { oiPending: true } });
    }
    return out;
  });
  return attachOpenInterest(rows, 'as');
}

async function oiAster(symbol: string): Promise<number | null> {
  const all = peek<Record<string, number>>('compare:as-oi-all')?.value;
  if (all && all[symbol] != null) return all[symbol];
  return cached(`compare-oi:as:${symbol}`, 30_000, async () => {
    const r = await extGet<{ openInterest?: string }>(`${AS}/openInterest?symbol=${encodeURIComponent(symbol)}`);
    const base = num(r.openInterest);
    return base > 0 ? base : null;
  });
}

type PdxRow = { symbol?: string; mark_price?: string; volume_24h?: string; open_interest?: string; open_interest_long?: string; open_interest_short?: string; funding_rate?: string; funding_interval_minutes?: number };

/** Paradex: one call for every market. Volume is USD, OI is in base units, funding is per its own interval (8h). */
async function loadParadex(): Promise<Listed[]> {
  return cached('compare:pdx-board', 60_000, async () => {
    const r = await extGet<{ results?: PdxRow[] }>(PDX, undefined, 25000);
    const out: Listed[] = [];
    for (const m of r.results ?? []) {
      const native = String(m.symbol ?? '');
      if (!native.endsWith('-USD-PERP')) continue;
      const mark = num(m.mark_price);
      if (!(mark > 0)) continue;
      const hours = (m.funding_interval_minutes ?? 480) / 60;
      const f = m.funding_rate != null ? perInterval(num(m.funding_rate), hours) : { fundingHourly: null, fundingYearly: null };
      out.push({ venue: 'paradex', canon: canon(native), native, mark, volume24h: num(m.volume_24h), oiUsd: num(m.open_interest) * mark, /* official open_interest is the displayed total (long+short); open_interest_long is half */ ...f, fees: PDX_FEES, isRwa: false });
    }
    return out;
  });
}

type Px = { px: number; qty: number };
const pairs = (rows: unknown, px = 0, qty = 1): Px[] => (Array.isArray(rows) ? rows : []).map((r) => ({ px: num(r[px]), qty: num(r[qty]) })).filter((l) => l.px > 0 && l.qty > 0);
const objs = (rows: unknown, p: string, q: string): Px[] => (Array.isArray(rows) ? rows : []).map((r) => ({ px: num((r as Record<string, unknown>)[p]), qty: num((r as Record<string, unknown>)[q]) })).filter((l) => l.px > 0 && l.qty > 0);

async function bookRisex(marketId: string): Promise<BookMetrics | null> {
  return cached(`compare-book:rise:${marketId}`, 8_000, async () => {
    const r = await extGet<{ data?: { bids?: unknown; asks?: unknown } }>(`${RISE_BOOK}?market_id=${encodeURIComponent(marketId)}&limit=250`);
    return bookMetrics(objs(r.data?.bids, 'price', 'quantity'), objs(r.data?.asks, 'price', 'quantity'));
  });
}
async function bookPacifica(symbol: string): Promise<BookMetrics | null> {
  return cached(`compare-book:pac:${symbol}`, 8_000, async () => {
    const r = await extGet<{ data?: { l?: unknown[][] } }>(`${PAC_BOOK}?symbol=${encodeURIComponent(symbol)}`);
    const [bids, asks] = r.data?.l ?? [];
    return bookMetrics(objs(bids, 'p', 'a'), objs(asks, 'p', 'a'));
  });
}
async function bookBackpack(symbol: string): Promise<BookMetrics | null> {
  return cached(`compare-book:bp:${symbol}`, 8_000, async () => {
    const r = await extGet<{ bids?: unknown; asks?: unknown }>(`${BP}/depth?symbol=${encodeURIComponent(symbol)}`);
    return bookMetrics(pairs(r.bids), pairs(r.asks));
  });
}
async function bookAster(symbol: string): Promise<BookMetrics | null> {
  return cached(`compare-book:as:${symbol}`, 8_000, async () => {
    const r = await extGet<{ bids?: unknown; asks?: unknown }>(`${AS}/depth?symbol=${encodeURIComponent(symbol)}&limit=500`);
    return bookMetrics(pairs(r.bids), pairs(r.asks));
  });
}
async function bookParadex(symbol: string): Promise<BookMetrics | null> {
  return cached(`compare-book:pdx:${symbol}`, 8_000, async () => {
    const r = await extGet<{ bids?: unknown; asks?: unknown }>(`${PDX_BOOK}/${encodeURIComponent(symbol)}?depth=100`);
    return bookMetrics(pairs(r.bids), pairs(r.asks));
  });
}
/** Variational has no order book: it quotes bid and ask for $1k and $100k. Spread and $100k slippage come from those quotes. */
function variationalQuote(q: VarListing['quotes']): BookMetrics | null {
  const bid = num(q?.base?.bid), ask = num(q?.base?.ask);
  if (!(bid > 0 && ask > 0)) return null;
  const mid = (bid + ask) / 2;
  const a100 = num(q?.size_100k?.ask);
  return {
    mid, spreadBps: ((ask - bid) / mid) * 10_000, depth10: null, depth25: null, depth50: null,
    slip10k: null, slip100k: a100 > 0 ? ((a100 - mid) / mid) * 10_000 : null, slip1m: null,
  };
}

/** Phoenix against every other venue, asset by asset: where its yearly funding differs most from another venue. */
function buildGaps(byCanon: Map<string, Listed[]>, logos: Map<string, { name?: string; logo?: string | null }>): FundingGap[] {
  const out: FundingGap[] = [];
  const live = (m: Listed) => m.fundingYearly != null && Number.isFinite(m.fundingYearly) && (m.extra?.oiPending ? true : m.oiUsd >= 10_000);
  for (const [symbol, list] of byCanon) {
    const ph = list.find((m) => m.venue === 'phoenix');
    if (!ph || !live(ph)) continue;
    let best: Listed | null = null;
    let gap = 0;
    for (const m of list) {
      if (m.venue === 'phoenix' || !live(m)) continue;
      const d = Math.abs(ph.fundingYearly! - m.fundingYearly!);
      if (d > gap) { gap = d; best = m; }
    }
    if (!best || !(gap > 0)) continue;
    const phHigher = ph.fundingYearly! > best.fundingYearly!;
    out.push({
      symbol, ...(logos.get(symbol) ?? {}),
      phoenixYearly: ph.fundingYearly!, otherVenue: best.venue, otherYearly: best.fundingYearly!,
      longVenue: phHigher ? best.venue : 'phoenix', shortVenue: phHigher ? 'phoenix' : best.venue, gapYearly: gap,
    });
  }
  return out.sort((a, b) => b.gapYearly - a.gapYearly).slice(0, 40);
}


const OI_CONCURRENCY = 12;

function attachOpenInterest(rows: Listed[], kind: 'bn' | 'as'): Listed[] {
  const key = kind === 'bn' ? 'compare:bn-oi-all' : 'compare:as-oi-all';
  const oi = peek<Record<string, number>>(key)?.value;
  if (!oi) {
    void fillOpenInterest(kind, rows.map((m) => m.native));
    return rows;
  }
  return rows.map((m) => {
    const base = oi[m.native];
    if (!(base > 0)) return m;
    const extra = { ...(m.extra ?? {}) };
    delete extra.oiPending;
    return { ...m, oiUsd: base * m.mark, extra };
  });
}

async function poolMap<T>(items: T[], n: number, fn: (x: T) => Promise<void>) {
  let i = 0;
  await Promise.all(Array.from({ length: Math.max(1, n) }, async () => {
    while (i < items.length) {
      const x = items[i++];
      try { await fn(x); } catch { /* one missed market must not stop the rest */ }
    }
  }));
}

async function fetchOiMap(kind: 'bn' | 'as', symbols: string[]): Promise<Record<string, number>> {
  const out: Record<string, number> = {};
  await poolMap(symbols, OI_CONCURRENCY, async (symbol) => {
    let base: number | null = null;
    if (kind === 'bn') {
      const host = bnHost || BN_HOSTS[0];
      try {
        const r = await extGet<{ openInterest?: string }>(`${host}/fapi/v1/openInterest?symbol=${encodeURIComponent(symbol)}`, undefined, 5000);
        if (!bnHost) bnHost = host;
        const n = num(r.openInterest);
        base = n > 0 ? n : null;
      } catch {
        const fallback = await oiBinance(symbol).catch(() => null);
        base = fallback;
      }
    } else {
      const r = await extGet<{ openInterest?: string }>(`${AS}/openInterest?symbol=${encodeURIComponent(symbol)}`, undefined, 8000);
      const n = num(r.openInterest);
      base = n > 0 ? n : null;
    }
    if (base != null && base > 0) {
      out[symbol] = base;
      writeCache(`compare-oi:${kind}:${symbol}`, kind === 'bn' ? 20_000 : 30_000, base);
    }
  });
  return out;
}

async function fillOpenInterest(kind: 'bn' | 'as', symbols: string[]): Promise<Record<string, number>> {
  const key = kind === 'bn' ? 'compare:bn-oi-all' : 'compare:as-oi-all';
  if (!symbols.length) return peek<Record<string, number>>(key)?.value ?? {};
  return cached(key, 60_000, async () => {
    const map = await fetchOiMap(kind, symbols);
    dropCache('compare:grouped');
    dropCache('compare:ALL');
    dropCache('compare:venue-cards-v2');
    return map;
  });
}

/** Background fill of Binance and Aster per-market OI (neither venue publishes an all-market snapshot). */
export async function refreshOpenInterest(): Promise<void> {
  const { packs } = await loadGrouped();
  const bn = packFor(packs, 'binance').map((m) => m.native);
  const as = packFor(packs, 'aster').map((m) => m.native);
  await Promise.all([fillOpenInterest('bn', bn), fillOpenInterest('as', as)]);
}

function summarise(list: Listed[]): VenueSummary | null {
  if (!list.length) return null;
  const venue = list[0].venue;
  const rwaKnown = list.some((m) => m.isRwa) || venue === 'phoenix' || venue === 'hyperliquid' || venue === 'extended';
  let volume24h = list.reduce((s, m) => s + m.volume24h, 0);
  // Sum reported OI. If every market is still waiting on a per-symbol OI call, leave the total blank.
  let oiUsd: number | null = list.some((m) => m.oiUsd > 0) || !list.some((m) => m.extra?.oiPending) ? list.reduce((s, m) => s + m.oiUsd, 0) : null;
  let marketCount = list.length;
  if (venue === 'variational') {
    const plat = list.find((m) => m.extra?.platformVolume24h != null)?.extra;
    const platVol = num(plat?.platformVolume24h);
    const platOi = num(plat?.platformOiUsd);
    const nMarkets = num(plat?.numMarkets);
    if (platVol > volume24h) volume24h = platVol;
    if (oiUsd != null && platOi > oiUsd) oiUsd = platOi;
    if (nMarkets > marketCount) marketCount = nMarkets;
  }
  return {
    venue,
    volume24h,
    oiUsd,
    marketCount,
    rwaCount: rwaKnown ? list.filter((m) => m.isRwa).length : null,
    fees: list[0].fees,
  };
}

function buildLeads(rows: VenueMarket[]): Lead[] {
  const leads: Lead[] = [];
  const pickMax = (metric: string, key: (r: VenueMarket) => number | null | undefined, fmt: (n: number, r: VenueMarket) => string) => {
    let best: VenueMarket | null = null;
    let val = -Infinity;
    for (const r of rows) {
      const v = key(r);
      if (v == null || !Number.isFinite(v)) continue;
      if (v > val) { val = v; best = r; }
    }
    if (best) leads.push({ metric, venue: best.venue, value: fmt(val, best), detail: best.native });
  };
  const pickMin = (metric: string, key: (r: VenueMarket) => number | null | undefined, fmt: (n: number, r: VenueMarket) => string) => {
    let best: VenueMarket | null = null;
    let val = Infinity;
    for (const r of rows) {
      const v = key(r);
      if (v == null || !Number.isFinite(v)) continue;
      if (v < val) { val = v; best = r; }
    }
    if (best) leads.push({ metric, venue: best.venue, value: fmt(val, best), detail: best.native });
  };
  const usdShort = (n: number) => {
    const a = Math.abs(n);
    if (a >= 1e12) return `$${(a / 1e12).toFixed(2)}T`;
    if (a >= 1e9) return `$${(a / 1e9).toFixed(2)}B`;
    if (a >= 1e6) return `$${(a / 1e6).toFixed(2)}M`;
    if (a >= 1e3) return `$${(a / 1e3).toFixed(2)}K`;
    return `$${a.toFixed(2)}`;
  };
  pickMax('Volume', (r) => r.volume24h, (n) => usdShort(n));
  pickMax('Open interest', (r) => r.oiUsd, (n) => usdShort(n));
  pickMin('Tightest spread', (r) => r.book?.spreadBps, (n) => `${n.toFixed(2)} bps`);
  pickMax('Deepest ±25 bps', (r) => r.book?.depth25, (n) => usdShort(n));
  pickMin('Cheapest $100k', (r) => {
    if (r.book?.slip100k == null || !r.fees) return null;
    return 100_000 * (r.fees.takerBps + r.book.slip100k) / 10_000;
  }, (n) => usdShort(n));
  pickMin('Cheapest funding (longs)', (r) => r.fundingHourly, (n) => `${n.toFixed(4)}%/h`);
  return leads;
}

export type Grouped = { packs: (Listed[] | null)[]; phoenixRows: Listed[]; resolve: (raw: string) => string; byCanon: Map<string, Listed[]>; logos: Map<string, { name?: string; logo?: string | null; sector?: string }> };

function sharedMarkets(byCanon: Map<string, Listed[]>, logos: Map<string, { name?: string; logo?: string | null; sector?: string }>): SharedMarket[] {
  const shared: SharedMarket[] = [];
  for (const [sym, list] of byCanon) {
    const venues = [...new Set(list.map((x) => x.venue))];
    if (venues.length < 2) continue;
    shared.push({ symbol: sym, ...(logos.get(sym) ?? {}), venues });
  }
  shared.sort((a, b) => {
    const ia = PRIORITY.indexOf(a.symbol), ib = PRIORITY.indexOf(b.symbol);
    if (ia !== -1 || ib !== -1) return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib);
    const va = (byCanon.get(a.symbol) ?? []).reduce((s, m) => s + m.volume24h, 0);
    const vb = (byCanon.get(b.symbol) ?? []).reduce((s, m) => s + m.volume24h, 0);
    return vb - va;
  });
  return shared;
}

export function summariesFromPacks(packs: (Listed[] | null)[]): VenueSummary[] {
  return packs.map((p) => (p ? summarise(p) : null)).filter((v): v is VenueSummary => !!v).sort((a, b) => venueOrder(a.venue) - venueOrder(b.venue));
}

/** Every venue's board, one market key per asset (Phoenix's own symbol wherever another venue lists the same asset). */
export async function loadGrouped(): Promise<Grouped> {
  return cached('compare:grouped', 20_000, async () => {
    const packs = await Promise.all([
      safe(loadPhoenix()),
      safe(loadHyperliquid()),
      safe(loadLighter()),
      safe(loadExtended()),
      safe(loadBinance()),
      safe(loadBybit()),
      safe(loadOkx()),
      safe(loadVariational()),
      safe(loadRisex()),
      safe(loadPacifica()),
      safe(loadBackpack()),
      safe(loadAster()),
      safe(loadParadex()),
      safe(loadPopdex()),
      safe(loadJupiter()),
      safe(loadDerive()),
      safe(loadQfex()),
      safe(loadVest()),
      safe(loadOndo()),
      safe(loadGmx()),
      safe(loadArcus()),
      safe(loadSodex()),
      loadGrvt(),
      loadApex(),
      loadEdgex(),
    ]);
    const phoenixRows = packs[0] ?? [];
    const resolve = buildSymbolResolver(phoenixRows.map((m) => m.native));
    const phMark = new Map(phoenixRows.map((m) => [m.native, m.mark]));
    const all: Listed[] = [];
    for (const m of packs.flatMap((p) => p ?? [])) {
      const key = m.venue === 'phoenix' ? m.native : resolve(m.native);
      // Same ticker, different asset (an unrelated token called OPEN or BP): the price must agree with Phoenix's.
      const ref = m.venue === 'phoenix' ? undefined : phMark.get(key);
      if (ref && ref > 0 && m.mark > 0 && (m.mark / ref > 1.4 || m.mark / ref < 1 / 1.4)) continue;
      all.push({ ...m, canon: key });
    }
    const byCanon = new Map<string, Listed[]>();
    for (const m of all) {
      const arr = byCanon.get(m.canon) ?? [];
      const i = arr.findIndex((x) => x.venue === m.venue);
      if (i >= 0) {
        // One listing per venue per symbol: prefer the USDT-margined contract, then higher volume.
        const cur = arr[i];
        const score = (x: Listed) => (/(USDT|USDC)$/i.test(x.native) ? ( /USDT/i.test(x.native) ? 2 : 1) : 0) * 1e15 + x.volume24h;
        if (score(m) > score(cur)) arr[i] = m;
      } else {
        arr.push(m);
      }
      byCanon.set(m.canon, arr);
    }
    const logos = new Map<string, { name?: string; logo?: string | null; sector?: string }>();
    for (const m of phoenixRows) logos.set(m.native, { name: m.name, logo: m.logo, sector: m.sector });
    return { packs, phoenixRows, resolve, byCanon, logos };
  });
}

export async function getCompare(symbol = 'BTC'): Promise<ComparePayload> {
  const wantKey = canon(symbol || 'BTC');
  const key = `compare:${wantKey}`;
  const hit = peek<ComparePayload>(key);
  const age = hit ? Date.now() - hit.at : Infinity;
  if (hit && age < 20_000) return hit.value;
  if (hit && age < 6 * 3600_000) {
    void onceBuild(symbol, 'fetch').then((full) => writeCache(key, 20_000, full));
    return hit.value;
  }
  const fast = await onceBuild(symbol, 'peek');
  writeCache(key, 20_000, fast);
  void onceBuild(symbol, 'fetch').then((full) => writeCache(key, 20_000, full));
  return fast;
}

const gBuild = globalThis as unknown as { __ptCmpBuild?: Map<string, Promise<ComparePayload>> };
function onceBuild(symbol: string, mode: 'peek' | 'fetch'): Promise<ComparePayload> {
  const k = `${canon(symbol)}:${mode}`;
  const map = (gBuild.__ptCmpBuild ??= new Map());
  const running = map.get(k);
  if (running) return running;
  const p = buildCompare(symbol, mode).finally(() => map.delete(k));
  map.set(k, p);
  p.catch(() => {});
  return p;
}

async function enrichRow(m: Listed, picks: Listed[], mode: 'peek' | 'fetch'): Promise<VenueMarket> {
  const take = async <T,>(cacheKey: string, fn: () => Promise<T | null>): Promise<T | null> => {
    if (mode === 'peek') {
      const hit = peek<T | null>(cacheKey);
      if (!hit) void fn().catch(() => {});
      return hit?.value ?? null;
    }
    return safe(fn());
  };
  let book: BookMetrics | null = null;
  let fundingHourly = m.fundingHourly;
  let fundingYearly = m.fundingYearly;
  let oiUsd = m.oiUsd;
  let fees = m.fees;
  if (m.venue === 'phoenix') book = await take(`compare-book:phoenix:${m.native}`, () => bookPhoenix(m.native));
  else if (m.venue === 'hyperliquid') book = await take(`compare-book:hl:${m.native}`, () => bookHl(m.native));
  else if (m.venue === 'lighter') {
    const id = num(m.extra?.marketId);
    if (id) {
      const [b, f] = await Promise.all([
        take(`compare-book:lt:${id}`, () => bookLighter(id)),
        take(`compare-fund:lt:${id}`, () => fundingLighter(id)),
      ]);
      book = b;
      if (f) { fundingHourly = f.hourly; fundingYearly = f.yearly; }
    }
  } else if (m.venue === 'extended') {
    if (!m.extra?.isRfq) book = await take(`compare-book:ex:${m.native}`, () => bookExtended(m.native));
  } else if (m.venue === 'binance') {
    const [b, oi] = await Promise.all([
      take(`compare-book:bn:${m.native}`, () => bookBinance(m.native)),
      take(`compare-oi:bn:${m.native}`, () => oiBinance(m.native)),
    ]);
    book = b;
    if (oi != null) oiUsd = oi * m.mark;
  } else if (m.venue === 'aster') {
    const [oi, b] = await Promise.all([
      take(`compare-oi:as:${m.native}`, () => oiAster(m.native)),
      take(`compare-book:as:${m.native}`, () => bookAster(m.native)),
    ]);
    if (oi != null) oiUsd = oi * m.mark;
    book = b;
    fees = asterFees(m.native, !!picks.find((x) => x.venue === 'phoenix')?.isRwa);
  } else if (m.venue === 'variational') {
    book = variationalQuote(m.extra?.quotes as VarListing['quotes']);
  } else if (m.venue === 'risex') {
    if (m.extra?.marketId) book = await take(`compare-book:rise:${String(m.extra.marketId)}`, () => bookRisex(String(m.extra?.marketId)));
  } else if (m.venue === 'pacifica') book = await take(`compare-book:pac:${m.native}`, () => bookPacifica(m.native));
  else if (m.venue === 'backpack') book = await take(`compare-book:bp:${m.native}`, () => bookBackpack(m.native));
  else if (m.venue === 'paradex') book = await take(`compare-book:pdx:${m.native}`, () => bookParadex(m.native));
  else if (m.venue === 'bybit') book = await take(`compare-book:bb:${m.native}`, () => bookBybit(m.native));
  else if (newVenueBook(m)) { const nb = newVenueBook(m)!; book = await take(nb.key, nb.fn); }
  else if (m.venue === 'okx') {
    const [b, f] = await Promise.all([
      take(`compare-book:ok:${m.native}`, () => bookOkx(m.native, num(m.extra?.ctVal) || 1)),
      take(`compare-fund:ok:${m.native}`, () => fundingOkx(m.native)),
    ]);
    book = b;
    if (f) { fundingHourly = f.hourly; fundingYearly = f.yearly; }
  }
  const longOiUsd = m.venue === 'variational' ? num(m.extra?.longOi) : null;
  const shortOiUsd = m.venue === 'variational' ? num(m.extra?.shortOi) : null;
  return { venue: m.venue, native: m.native, mark: m.mark, volume24h: m.volume24h, oiUsd, fundingHourly, fundingYearly, fees, longOiUsd, shortOiUsd, book, bookNote: m.venue === 'variational' ? VAR_NOTE : m.venue === 'pacifica' ? PAC_NOTE : NEW_VENUE_BOOK_NOTE[m.venue] ?? null };
}

async function buildCompare(symbol: string, mode: 'peek' | 'fetch'): Promise<ComparePayload> {
  const { packs, resolve, byCanon, logos } = await loadGrouped();
  const want = resolve(symbol || 'BTC');
  const shared = sharedMarkets(byCanon, logos);
  const selected = byCanon.has(want) && (byCanon.get(want)?.length ?? 0) >= 1 ? want : (shared[0]?.symbol ?? want);
  const picks = byCanon.get(selected) ?? [];
  const built = await Promise.all(picks.map((m) => enrichRow(m, picks, mode)));
  const rows: VenueMarket[] = built.sort((a, b) => venueOrder(a.venue) - venueOrder(b.venue));
  const venues = summariesFromPacks(packs);
  const loaded = packs.flatMap((p) => (p && p.length ? [p[0].venue] : []));
  const notListed = loaded.filter((v) => !rows.some((r) => r.venue === v)).sort((a, b) => venueOrder(a) - venueOrder(b));
  return { at: Date.now(), scope: 'token', venues, markets: shared, selected, rows, leads: buildLeads(rows), notListed, gaps: buildGaps(byCanon, logos) };
}


function packFor(packs: (Listed[] | null)[], venue: VenueId): Listed[] {
  return packs.find((p) => p && p[0]?.venue === venue) ?? [];
}

function allMarketRows(venues: VenueSummary[], packs: (Listed[] | null)[]): VenueMarket[] {
  return venues.map((v) => {
    const list = packFor(packs, v.venue);
    const longOiUsd = v.venue === 'variational' ? list.reduce((s, m) => s + num(m.extra?.longOi), 0) : null;
    const shortOiUsd = v.venue === 'variational' ? list.reduce((s, m) => s + num(m.extra?.shortOi), 0) : null;
    return {
      venue: v.venue,
      native: 'ALL',
      mark: 0,
      volume24h: v.volume24h,
      oiUsd: v.oiUsd ?? 0,
      fundingHourly: null,
      fundingYearly: null,
      fees: v.fees,
      longOiUsd,
      shortOiUsd,
      book: null,
      bookNote: null,
    };
  });
}

/** Totals across every market each venue lists, with ranks based on those totals. */
export async function getCompareAll(): Promise<ComparePayload> {
  return cached('compare:ALL', 20_000, async () => {
    const { packs, byCanon, logos } = await loadGrouped();
    const venues = summariesFromPacks(packs);
    const rows = allMarketRows(venues, packs);
    return {
      at: Date.now(),
      scope: 'all',
      venues,
      markets: sharedMarkets(byCanon, logos),
      selected: 'ALL',
      rows,
      leads: buildLeads(rows),
      notListed: [],
      gaps: buildGaps(byCanon, logos),
    };
  });
}

export function peekCompare(symbol = 'BTC') {
  return peek<ComparePayload>(`compare:${canon(symbol)}`)?.value ?? null;
}

export function peekCompareAll() {
  return peek<ComparePayload>('compare:ALL')?.value ?? null;
}

export { VENUES };
