import { readFileSync } from 'node:fs';
import 'server-only';
import { cached, dropCache, extGet } from './cache';
import { getExchangeStats, getMarketVolumes } from './extra';
import { getMarkets, loadLeadersPublic } from './phoenix';
import { readJson, writeJson } from './store';

const DAY = 86_400_000;
const utcDay = (t: number) => Math.floor(t / DAY) * DAY;

/* ---------------- Weekly volume share (CoinGecko exchange volume history) ---------------- */

export const VOL_VENUES = [
  { id: 'hyperliquid', name: 'Hyperliquid', cg: ['hyperliquid'], group: 'dex' },
  { id: 'aster', name: 'Aster', cg: ['aster'], group: 'dex' },
  { id: 'lighter', name: 'Lighter', cg: ['lighter', 'robinhood-chain-lighter-futures'], group: 'dex' },
  { id: 'variational', name: 'Variational', cg: ['variational-omni'], group: 'dex' },
  { id: 'binance', name: 'Binance', cg: ['binance_futures'], group: 'cex' },
  { id: 'okx', name: 'OKX', cg: ['okex_swap'], group: 'cex' },
  { id: 'bybit', name: 'Bybit', cg: ['bybit'], group: 'cex' },
] as const;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
async function cg<T>(path: string): Promise<T> {
  const key = process.env.COINGECKO_API_KEY;
  const tries: { url: string; init?: RequestInit }[] = [];
  if (key) tries.push({ url: `https://pro-api.coingecko.com/api/v3${path}`, init: { headers: { 'x-cg-pro-api-key': key } } });
  tries.push({ url: `https://api.coingecko.com/api/v3${path}` }, { url: `https://api.coingecko.com/api/v3${path}` });
  let err: unknown;
  for (const t of tries) {
    try { return await extGet<T>(t.url, t.init, 30000); } catch (e) { err = e; await sleep(2500); }
  }
  throw err;
}

const CG_FILE = 'growth-cgvol.json';
const gC = globalThis as unknown as { __ptCg?: Record<string, Record<string, number>> };

/** Daily USD volume per venue: CoinGecko's 24h volume at 00:00 UTC (in BTC) is the previous UTC day.
 *  Kept on the volume and merged day by day, so a failed CoinGecko call never blanks a venue. */
async function venueDaily(): Promise<Record<string, Record<string, number>>> {
  return cached('growth:cgvol', 6 * 3600_000, async () => {
    if (!gC.__ptCg) {
      let seed: Record<string, Record<string, number>> = {};
      try { seed = JSON.parse(readFileSync(`${process.cwd()}/data-seed/cgvol-seed.json`, 'utf8')); } catch { /* no seed */ }
      const saved = readJson<Record<string, Record<string, number>>>(CG_FILE, {});
      gC.__ptCg = { ...seed };
      for (const [v, days] of Object.entries(saved)) gC.__ptCg[v] = { ...days, ...(gC.__ptCg[v] ?? {}) , ...days };
    }
    const store = gC.__ptCg;
    let px = new Map<number, number>();
    try {
      const btc = await cg<{ prices: [number, number][] }>('/coins/bitcoin/market_chart?vs_currency=usd&days=365&interval=daily');
      px = new Map(btc.prices.map(([t, p]) => [utcDay(t), p]));
    } catch { /* keep stored data */ }
    for (const v of VOL_VENUES) {
      if (!px.size) continue;
      const parts: Record<string, number>[] = [];
      for (const id of v.cg) {
        await sleep(1500);
        const rows = await cg<[number, string][]>(`/exchanges/${id}/volume_chart?days=365`).catch(() => [] as [number, string][]);
        const fresh: Record<string, number> = {};
        for (const [t, b] of rows) {
          const day = utcDay(Number(t));
          if (Number(t) !== day) continue;
          const p = px.get(day) ?? px.get(day - DAY);
          if (!p) continue;
          const d = day - DAY;
          fresh[d] = (fresh[d] ?? 0) + Number(b) * p;
        }
        parts.push(fresh);
      }
      // Only update a day when every part of the venue came back (Lighter = main + Robinhood Chain).
      if (parts.every((x) => Object.keys(x).length)) {
        const m = (store[v.id] ??= {});
        for (const d of Object.keys(parts[0])) m[d] = parts.reduce((acc, x) => acc + (x[d] ?? 0), 0);
      }
    }
    writeJson(CG_FILE, store);
    // A new venue series changes the share rows, so recompute them.
    dropCache('growth:volshare');
    return store;
  });
}

export async function getVolumeShare() {
  return cached('growth:volshare', 3600_000, async () => {
    const [stats, ven] = await Promise.all([getExchangeStats(), venueDaily()]);
    const ph = new Map(stats.map((s) => [utcDay(s.t), s.volume]));
    const today = utcDay(Date.now());
    const days = [...ph.keys()].filter((d) => d < today).sort((a, b) => a - b);
    const sum7 = (m: Map<number, number> | Record<string, number> | undefined, d: number) => {
      if (!m) return null;
      let s = 0;
      for (let i = 0; i < 7; i++) { const k = d - i * DAY; const v = m instanceof Map ? m.get(k) : m[k]; if (v == null) return null; s += v; }
      return s;
    };
    const rows: Record<string, number>[] = [];
    for (const d of days) {
      const p = sum7(ph, d);
      if (p == null) continue;
      const r: Record<string, number> = { t: d, phoenix7d: p };
      let dexTotal = 0; let dexOk = true;
      for (const v of VOL_VENUES) {
        const s = sum7(ven[v.id], d);
        if (s == null || s <= 0) { if (v.group === 'dex') dexOk = false; continue; }
        r[v.id] = (p / s) * 100;
        if (v.group === 'dex') dexTotal += s;
      }
      if (dexOk && dexTotal > 0) r.dexCombined = (p / (p + dexTotal)) * 100;
      if (Object.keys(r).length > 2) rows.push(r);
    }
    return { venues: VOL_VENUES.map(({ id, name, group }) => ({ id, name, group })), rows, source: 'Phoenix exchange stats; other venues from CoinGecko daily exchange volume (BTC, converted at CoinGecko BTC price)' };
  });
}

/* ---------------- Open interest share (DefiLlama open-interest overview) ---------------- */

const OI_VENUES = [
  { id: 'hyperliquid', name: 'Hyperliquid', keys: ['Hyperliquid Perps'] },
  { id: 'aster', name: 'Aster', keys: ['Aster Perps'] },
  { id: 'lighter', name: 'Lighter', keys: ['Lighter Perps', 'Lighter Robinhood Perps'] },
  { id: 'variational', name: 'Variational', keys: ['Variational'] },
];

export async function getOiShare() {
  return cached('growth:oishare', 6 * 3600_000, async () => {
    const r = await extGet<{ totalDataChartBreakdown: [number, Record<string, number>][] }>(
      'https://api.llama.fi/overview/open-interest?excludeTotalDataChart=true&excludeTotalDataChartBreakdown=false', undefined, 60000);
    const rows: Record<string, number>[] = [];
    for (const [ts, b] of r.totalDataChartBreakdown) {
      const p = b['Phoenix Perp'];
      if (!p) continue;
      const row: Record<string, number> = { t: ts * 1000, phoenix: p };
      let total = 0; let n = 0;
      for (const v of OI_VENUES) {
        const o = v.keys.reduce((s, k) => s + (b[k] ?? 0), 0);
        if (o > 0) { row[v.id] = (p / o) * 100; total += o; n++; }
      }
      if (n) row.combined = (p / (p + total)) * 100;
      rows.push(row);
    }
    return { venues: OI_VENUES.map(({ id, name }) => ({ id, name })), rows, source: 'DefiLlama open-interest overview, as each venue reports it' };
  });
}

/* ---------------- Daily account snapshot: concentration, states, volume per active account ---------------- */

type DailyPoint = { t: number; top10: number; top100: number; top1000: number; total: number; holding: number; emptied: number; accounts: number; active30: number; vol30: number };
const DAILY_FILE = 'growth-daily.json';
const gD = globalThis as unknown as { __ptDaily?: DailyPoint[] };
const daily = () => (gD.__ptDaily ??= readJson<DailyPoint[]>(DAILY_FILE, []));

async function accountsNow(): Promise<DailyPoint> {
  const [{ entries }, stats] = await Promise.all([loadLeadersPublic(), getExchangeStats()]);
  const vals = entries.map((e) => Math.max(0, e.value)).sort((a, b) => b - a);
  const total = vals.reduce((s, v) => s + v, 0);
  const top = (n: number) => vals.slice(0, n).reduce((s, v) => s + v, 0);
  const last30 = stats.slice(-30);
  return {
    t: utcDay(Date.now()),
    top10: top(10), top100: top(100), top1000: top(1000), total,
    holding: vals.filter((v) => v >= 1).length,
    emptied: vals.filter((v) => v < 1).length,
    accounts: entries.length,
    active30: entries.filter((e) => e.vol['30d'] > 0).length,
    vol30: last30.reduce((s, d) => s + d.volume, 0),
  };
}

/** Record one point per UTC day (called by the warmer; safe to call often). */
export async function snapshotDaily() {
  const pts = daily();
  const today = utcDay(Date.now());
  if (pts.length && pts[pts.length - 1].t === today) return;
  const p = await accountsNow();
  pts.push(p);
  if (pts.length > 800) pts.splice(0, pts.length - 800);
  writeJson(DAILY_FILE, pts);
}

export async function getAccountsGrowth() {
  const now = await cached('growth:accnow', 10 * 60_000, accountsNow);
  return { now, history: daily() };
}

/* ---------------- Market extras ---------------- */

export async function getMarketExtras() {
  return cached('growth:mkt', 30 * 60_000, async () => {
    const [mv, stats, live] = await Promise.all([getMarketVolumes(), getExchangeStats(), getMarkets()]);
    const today = utcDay(Date.now());
    // Daily volume per market -> share of the ten busiest markets each day.
    const byDay = new Map<number, number[]>();
    for (const pts of Object.values(mv.series)) for (const [t, v] of pts) { if (v > 0) { const d = utcDay(t); (byDay.get(d) ?? byDay.set(d, []).get(d)!).push(v); } }
    const top10 = [...byDay.entries()].filter(([d]) => d < today).sort((a, b) => a[0] - b[0]).map(([t, vs]) => {
      vs.sort((a, b) => b - a);
      const tot = vs.reduce((s, v) => s + v, 0);
      return { t, share: tot > 0 ? (vs.slice(0, 10).reduce((s, v) => s + v, 0) / tot) * 100 : 0, markets: vs.length };
    });
    // Volume to open interest: trailing 7-day average volume over trailing 7-day average open interest.
    const volOi: { t: number; ratio: number }[] = [];
    for (let i = 6; i < stats.length; i++) {
      const w = stats.slice(i - 6, i + 1);
      const oi = w.reduce((s, d) => s + d.oi, 0) / 7;
      if (oi > 0) volOi.push({ t: stats[i].t, ratio: w.reduce((s, d) => s + d.volume, 0) / 7 / oi });
    }
    // Markets listed and removed, by month (first and last day with traded volume).
    const liveSet = new Set(live.map((m) => m.symbol));
    const months = new Map<string, { listed: string[]; removed: string[] }>();
    const mk = (t: number) => new Date(t).toISOString().slice(0, 7);
    const at = (k: string) => months.get(k) ?? months.set(k, { listed: [], removed: [] }).get(k)!;
    for (const [sym, pts] of Object.entries(mv.series)) {
      const traded = pts.filter(([, v]) => v > 0).map(([t]) => t);
      if (!traded.length) continue;
      at(mk(Math.min(...traded))).listed.push(sym);
      const last = Math.max(...traded);
      if (!liveSet.has(sym) && last < today - 3 * DAY) at(mk(last)).removed.push(sym);
    }
    const listing = [...months.entries()].sort((a, b) => b[0].localeCompare(a[0])).map(([month, v]) => ({ month, ...v }));
    return { top10, volOi, listing, liveMarkets: liveSet.size, ready: mv.ready };
  });
}
