import 'server-only';
import { cached, peek, extGet } from './cache';
import { getExchangeStats } from './extra';
import { loadGrouped, type Listed } from './compare';
import type { VenueId } from '@/lib/venues';

const DAY = 86_400_000;
const DAYS = 15;
const MIN_FULL_DAYS = 7;
const TTL = 30 * 60_000;

export type DayBar = { t: number; v: number; partial: boolean };
export type VenueVolumeSeries = {
  days: DayBar[];
  volumeChangePct: number | null;
  source: 'candles' | 'snapshots';
};

const BN_HOSTS = [
  'https://fapi.binance.com',
  'https://fapi1.binance.com',
  'https://fapi2.binance.com',
  'https://fapi3.binance.com',
];

export function utcDay(t: number): number {
  return Math.floor(t / DAY) * DAY;
}

export function peekVenueVolume(venue: VenueId): VenueVolumeSeries | null {
  return peek<VenueVolumeSeries>(`vvol:v3:${venue}`)?.value ?? null;
}

export async function getVenueVolume(venue: VenueId): Promise<VenueVolumeSeries | null> {
  return cached(`vvol:v3:${venue}`, TTL, () => buildVenueVolume(venue));
}

const VENUE_ORDER: VenueId[] = [
  'phoenix', 'risex', 'hyperliquid', 'binance', 'aster', 'bybit', 'okx',
  'backpack', 'lighter', 'extended', 'pacifica', 'paradex', 'variational',
];

/** Background refresh of every venue's daily volume series. Failures are isolated. */
export async function refreshVenueVolumes(): Promise<void> {
  for (const venue of VENUE_ORDER) {
    try { await getVenueVolume(venue); }
    catch (e) { console.error('[vvol]', venue, e instanceof Error ? e.message : e); }
  }
}

function seriesFrom(points: Map<number, number>, volumeChangePct: number | null, source: VenueVolumeSeries['source']): VenueVolumeSeries | null {
  const today = utcDay(Date.now());
  const days: DayBar[] = [];
  for (let i = DAYS - 1; i >= 0; i--) {
    const t = today - i * DAY;
    days.push({ t, v: points.get(t) ?? 0, partial: t === today });
  }
  const full = days.filter((d) => !d.partial && d.v > 0);
  if (full.length < MIN_FULL_DAYS) return null;
  return { days, volumeChangePct, source };
}

async function marketsOf(venue: VenueId): Promise<Listed[]> {
  const g = await loadGrouped();
  return g.packs.find((p) => p && p[0]?.venue === venue) ?? [];
}

async function pool<T>(items: T[], n: number, fn: (item: T) => Promise<void>): Promise<void> {
  let i = 0;
  await Promise.all(Array.from({ length: Math.min(n, Math.max(items.length, 1)) }, async () => {
    while (i < items.length) {
      const item = items[i++];
      try { await fn(item); }
      catch { /* skip a market; majority coverage is checked later */ }
    }
  }));
}

function addDays(into: Map<number, number>, rows: { t: number; v: number }[]) {
  for (const { t, v } of rows) {
    if (!(v > 0) || !Number.isFinite(v) || !Number.isFinite(t)) continue;
    const day = utcDay(t);
    into.set(day, (into.get(day) ?? 0) + v);
  }
}

async function bnGet<T>(path: string): Promise<T> {
  let last: Error | undefined;
  for (const host of BN_HOSTS) {
    try { return await extGet<T>(`${host}${path}`, undefined, 8000); }
    catch (e) { last = e instanceof Error ? e : new Error(String(e)); }
  }
  throw last ?? new Error('binance klines');
}

async function hlPost<T>(body: unknown): Promise<T> {
  return extGet<T>('https://api.hyperliquid.xyz/info', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  }, 20000);
}

/** Binance-style kline row: open time + quote volume at index 7. */
function binanceKlines(rows: unknown): { t: number; v: number }[] {
  if (!Array.isArray(rows)) return [];
  const out: { t: number; v: number }[] = [];
  for (const row of rows) {
    if (!Array.isArray(row) || row.length < 8) continue;
    out.push({ t: Number(row[0]), v: Number(row[7]) });
  }
  return out;
}

async function buildVenueVolume(venue: VenueId): Promise<VenueVolumeSeries | null> {
  const points = new Map<number, number>();
  if (venue === 'phoenix') {
    const stats = await getExchangeStats();
    for (const s of stats) points.set(utcDay(s.t), s.volume);
    return seriesFrom(points, null, 'candles');
  }

  const all = (await marketsOf(venue)).filter((m) => m.volume24h > 0).sort((a, b) => b.volume24h - a.volume24h);
  if (!all.length) return null;
  const vol24 = all.reduce((s, m) => s + m.volume24h, 0);
  // Crawl the busiest markets until they carry 99.5% of the venue's 24h volume.
  const markets: Listed[] = [];
  let run = 0;
  for (const m of all) {
    markets.push(m);
    run += m.volume24h;
    if (run / vol24 >= 0.995 && markets.length >= 10) break;
  }
  let covered = 0;
  const start = utcDay(Date.now()) - (DAYS + 2) * DAY;
  const startSec = Math.floor(start / 1000);
  let ok = 0;

  if (venue === 'binance') {
    await pool(markets, 4, async (m) => {
      const rows = await bnGet<unknown[]>(`/fapi/v1/klines?symbol=${encodeURIComponent(m.native)}&interval=1d&limit=20`);
      addDays(points, binanceKlines(rows));
      ok++; covered += m.volume24h;
    });
  } else if (venue === 'aster') {
    await pool(markets, 4, async (m) => {
      const rows = await extGet<unknown[]>(`https://fapi.asterdex.com/fapi/v1/klines?symbol=${encodeURIComponent(m.native)}&interval=1d&limit=20`, undefined, 10000);
      addDays(points, binanceKlines(rows));
      ok++; covered += m.volume24h;
    });
  } else if (venue === 'bybit') {
    await pool(markets, 6, async (m) => {
      const r = await extGet<{ result?: { list?: string[][] } }>(
        `https://api.bybit.com/v5/market/kline?category=linear&symbol=${encodeURIComponent(m.native)}&interval=D&limit=20`,
        undefined, 10000,
      );
      const rows: { t: number; v: number }[] = [];
      for (const row of r.result?.list ?? []) {
        if (!row || row.length < 7) continue;
        rows.push({ t: Number(row[0]), v: Number(row[6]) });
      }
      addDays(points, rows);
      ok++; covered += m.volume24h;
    });
  } else if (venue === 'okx') {
    await pool(markets, 6, async (m) => {
      const r = await extGet<{ data?: string[][] }>(
        `https://www.okx.com/api/v5/market/candles?instId=${encodeURIComponent(m.native)}&bar=1Dutc&limit=20`,
        undefined, 10000,
      );
      const rows: { t: number; v: number }[] = [];
      for (const row of r.data ?? []) {
        if (!row || row.length < 8) continue;
        rows.push({ t: Number(row[0]), v: Number(row[7]) });
      }
      addDays(points, rows);
      ok++; covered += m.volume24h;
    });
  } else if (venue === 'hyperliquid') {
    const end = Date.now();
    await pool(markets, 8, async (m) => {
      const rows = await hlPost<{ t: number; o?: string; c?: string; v?: string }[]>({
        type: 'candleSnapshot',
        req: { coin: m.native, interval: '1d', startTime: start, endTime: end },
      });
      const pts: { t: number; v: number }[] = [];
      for (const c of rows ?? []) {
        const mid = (Number(c.o) + Number(c.c)) / 2;
        const v = Number(c.v) * (mid > 0 ? mid : 0);
        pts.push({ t: Number(c.t), v });
      }
      addDays(points, pts);
      ok++; covered += m.volume24h;
    });
  } else if (venue === 'risex') {
    const nowNs = BigInt(Date.now()) * 1_000_000n;
    const fromNs = nowNs - BigInt(DAYS + 2) * BigInt(DAY) * 1_000_000n;
    const dayNs = BigInt(DAY) * 1_000_000n;
    await pool(markets, 8, async (m) => {
      const id = String(m.extra?.marketId ?? '');
      if (!id) return;
      const r = await extGet<{ data?: { data?: { time?: string; open?: string; close?: string; volume?: string }[] } }>(
        `https://api.rise.trade/v1/markets/id/${encodeURIComponent(id)}/trading-view-data?interval=${dayNs}&from=${fromNs}&to=${nowNs}`,
        undefined, 15000,
      );
      const pts: { t: number; v: number }[] = [];
      for (const c of r.data?.data ?? []) {
        const tNs = Number(c.time);
        const mid = (Number(c.open) + Number(c.close)) / 2;
        const v = Number(c.volume) * (mid > 0 ? mid : 0);
        pts.push({ t: tNs / 1e6, v });
      }
      addDays(points, pts);
      ok++; covered += m.volume24h;
    });
  } else if (venue === 'backpack') {
    await pool(markets, 6, async (m) => {
      const rows = await extGet<{ start?: string; quoteVolume?: string }[]>(
        `https://api.backpack.exchange/api/v1/klines?symbol=${encodeURIComponent(m.native)}&interval=1d&startTime=${startSec}`,
        undefined, 10000,
      );
      const pts: { t: number; v: number }[] = [];
      for (const c of rows ?? []) {
        const t = Date.parse(`${String(c.start ?? '').replace(' ', 'T')}Z`);
        pts.push({ t, v: Number(c.quoteVolume) });
      }
      addDays(points, pts);
      ok++; covered += m.volume24h;
    });
  } else if (venue === 'lighter') {
    const end = Date.now();
    await pool(markets, 6, async (m) => {
      const id = m.extra?.marketId;
      if (id == null || id === '') return;
      const r = await extGet<{ c?: { t: number; V?: number }[] }>(
        `https://mainnet.zklighter.elliot.ai/api/v1/candles?market_id=${encodeURIComponent(String(id))}&resolution=1d&start_timestamp=${start}&end_timestamp=${end}&count_back=20`,
        undefined, 15000,
      );
      addDays(points, (r.c ?? []).map((c) => ({ t: Number(c.t), v: Number(c.V) })));
      ok++; covered += m.volume24h;
    });
  } else {
    return null;
  }

  const series = seriesFrom(points, null, 'candles');
  const frac = covered / vol24;
  console.log('[vvol]', venue, 'markets', ok, '/', markets.length, 'volume coverage', frac.toFixed(3));
  if (!series || frac < 0.95) {
    throw new Error(`vvol ${venue}: not enough history (coverage ${frac.toFixed(2)})`);
  }
  return series;
}
