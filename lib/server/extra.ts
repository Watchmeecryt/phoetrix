import 'server-only';
import { cached, phoenixGet } from './cache';
import { mergeVaultTvl, scheduleTvlBackfill } from './tvlBackfill';
import { getCandles, getMarkets, getVolumeInternals, loadLeadersPublic } from './phoenix';

type Pt = { t: number; v: number };
const DAY = 86400_000;

/** Fetch a public non-Phoenix JSON API (DefiLlama, CoinGecko, alternative.me). */
async function ext<T>(url: string, timeoutMs = 20000): Promise<T> {
  const r = await fetch(url, { headers: { accept: 'application/json', 'user-agent': 'phoetrix/0.2' }, cache: 'no-store', signal: AbortSignal.timeout(timeoutMs) });
  if (!r.ok) throw new Error(`${new URL(url).host} ${r.status}`);
  return (await r.json()) as T;
}

/** Phoenix exchange-wide daily volume and open interest since launch (GET /v1/exchange/stats). */
export async function getExchangeStats() {
  return cached('xstats', 10 * 60_000, async () => {
    const r = await phoenixGet<{ stats: { timestamp: string; dailyVolume: number; openInterest: number }[] }>('/v1/exchange/stats');
    return r.stats.map((s) => ({ t: Date.parse(s.timestamp), volume: Number(s.dailyVolume), oi: Number(s.openInterest) }));
  });
}

/** Phoenix Perp TVL (DefiLlama, merged with the persisted USDC-vault backfill) and daily fees. */
export async function getLlama() {
  const official = await cached('llama-tvl', 30 * 60_000, async () => {
    const r = await ext<{ tvl: { date: number; totalLiquidityUSD: number }[] }>('https://api.llama.fi/protocol/phoenix-perp');
    return r.tvl.map((x) => ({ t: x.date * 1000, v: x.totalLiquidityUSD }));
  }).catch(() => [] as Pt[]);
  const fees = await cached('llama-fees', 30 * 60_000, async () => {
    const r = await ext<{ totalDataChart: [number, number][] }>('https://api.llama.fi/summary/fees/phoenix-perp?dataType=dailyFees');
    return r.totalDataChart.map(([t, v]) => ({ t: t * 1000, v }));
  }).catch(() => [] as Pt[]);
  scheduleTvlBackfill();
  const tvl = mergeVaultTvl(official);
  const sum = (days: number) => {
    const cut = Date.now() - days * DAY;
    return fees.filter((f) => f.t >= cut).reduce((s, f) => s + f.v, 0);
  };
  return {
    tvl,
    fees,
    tvlNow: tvl.at(-1)?.v ?? null,
    feesAll: fees.reduce((s, f) => s + f.v, 0),
    fees1d: fees.at(-1)?.v ?? null,
    fees7d: sum(7),
    fees30d: sum(30),
  };
}

/** 24h realised volatility and 8×8 return correlation from synchronized 5-minute log returns. */
export async function getAnalytics() {
  return cached('analytics', 3 * 60_000, async () => {
    const markets = await getMarkets();
    const listed = markets.filter((m) => m.mark > 0 && m.volume24h > 0).sort((a, b) => b.volume24h - a.volume24h);
    const RWA = new Set(['Stocks', 'ETF', 'Commodities']);
    const crypto = listed.filter((m) => !RWA.has(m.sector));
    const stocks = listed.filter((m) => RWA.has(m.sector));
    const top8 = listed.slice(0, 8);
    const mix: typeof listed = [];
    for (const m of crypto.slice(0, 5)) mix.push(m);
    for (const m of stocks.slice(0, 3)) if (!mix.some((x) => x.symbol === m.symbol)) mix.push(m);
    for (const m of listed) {
      if (mix.length >= 8) break;
      if (!mix.some((x) => x.symbol === m.symbol)) mix.push(m);
    }
    const needed = [...new Set([...top8, ...mix].map((m) => m.symbol))];
    const bars = new Map<string, { t: number; c: number }[]>();
    let i = 0;
    await Promise.all(Array.from({ length: 2 }, async () => {
      while (i < needed.length) {
        const s = needed[i++];
        try {
          const cs = await getCandles(s, '5m', 600);
          bars.set(s, cs.filter((c) => c.c > 0).map((c) => ({ t: c.t, c: c.c })).sort((a, b) => a.t - b.t));
        } catch { /* skip a market that fails; do not invent data */ }
      }
    }));

    const now = Date.now();
    const DAY = 86_400_000;
    const perYear = Math.sqrt(365 * 24 * 12);
    const sd = (a: number[]) => {
      if (a.length < 8) return null;
      const m = a.reduce((s, x) => s + x, 0) / a.length;
      return Math.sqrt(a.reduce((s, x) => s + (x - m) ** 2, 0) / Math.max(1, a.length - 1));
    };
    const retsIn = (pts: { t: number; c: number }[], from: number, to: number) => {
      const w = pts.filter((p) => p.t >= from && p.t <= to);
      const r: number[] = [];
      for (let j = 1; j < w.length; j++) r.push(Math.log(w[j].c / w[j - 1].c));
      return r;
    };
    const vol = top8.map((m) => {
      const pts = bars.get(m.symbol) ?? [];
      const cur = sd(retsIn(pts, now - DAY, now));
      const prev = sd(retsIn(pts, now - 2 * DAY, now - DAY));
      const rv = cur == null ? null : cur * perYear * 100;
      const prevRv = prev == null ? null : prev * perYear * 100;
      return {
        symbol: m.symbol,
        logo: m.logo,
        rv: rv ?? 0,
        rvChange: rv != null && prevRv != null ? rv - prevRv : null,
        change24h: m.change24h,
        volume24h: m.volume24h,
      };
    }).filter((v) => v.rv > 0).sort((a, b) => b.rv - a.rv);

    const symbols = mix.map((m) => m.symbol).filter((s) => (bars.get(s)?.length ?? 0) > 20);
    const maps = symbols.map((s) => {
      const m = new Map<number, number>();
      for (const p of bars.get(s) ?? []) if (p.t >= now - DAY - 5 * 60_000) m.set(p.t, p.c);
      return m;
    });
    const seed = maps[0] ? [...maps[0].keys()] : [];
    const times = seed.filter((t) => t >= now - DAY && maps.every((m) => m.has(t))).sort((a, b) => a - b);
    const series: number[][] = symbols.map(() => []);
    for (let t = 1; t < times.length; t++) {
      for (let j = 0; j < symbols.length; j++) {
        const a = maps[j].get(times[t - 1])!;
        const b = maps[j].get(times[t])!;
        series[j].push(Math.log(b / a));
      }
    }
    const corrFn = (a: number[], b: number[]) => {
      const n = a.length;
      if (n < 8) return 0;
      const mx = a.reduce((s, v) => s + v, 0) / n;
      const my = b.reduce((s, v) => s + v, 0) / n;
      let num = 0, dx = 0, dy = 0;
      for (let k = 0; k < n; k++) { num += (a[k] - mx) * (b[k] - my); dx += (a[k] - mx) ** 2; dy += (b[k] - my) ** 2; }
      return dx && dy ? num / Math.sqrt(dx * dy) : 0;
    };
    const matrix = series.map((a, i) => series.map((b, j) => (i === j ? 1 : corrFn(a, b))));
    return { vol, corr: { symbols, matrix } };
  });
}

/** Per-market daily volume for chart breakdowns; `fees` uses each market's listed taker + maker rate. */
export async function getMarketVolumes() {
  return cached('mvol', 60_000, async () => {
    const { daily, ready, loaded } = getVolumeInternals();
    const markets = await getMarkets();
    const info = new Map(markets.map((m) => [m.symbol, m]));
    const series: Record<string, [number, number][]> = {};
    const totals: { symbol: string; logo: string | null; sector: string; total: number; rate: number }[] = [];
    for (const [s, days] of daily) {
      const m = info.get(s);
      const pts = [...days.entries()].sort((a, b) => a[0] - b[0]);
      series[s] = pts;
      totals.push({ symbol: s, logo: m?.logo ?? null, sector: m?.sector ?? 'Crypto', total: pts.reduce((a, p) => a + p[1], 0), rate: (m?.takerFee ?? 0) + (m?.makerFee ?? 0) });
    }
    totals.sort((a, b) => b.total - a.total);
    return { ready, loaded, totals, series };
  });
}

/** Leaderboard-wide trader stats (all ~19.5k Phoenix accounts). */
export async function getTraderStats() {
  return cached('tstats', 5 * 60_000, async () => {
    const { at, entries } = await loadLeadersPublic();
    const top = (k: (e: (typeof entries)[number]) => number, n = 10) =>
      [...entries].sort((a, b) => k(b) - k(a)).slice(0, n).map((e) => ({ user: e.user, value: k(e), equity: e.value }));
    return {
      at,
      accounts: entries.length,
      equity: entries.reduce((s, e) => s + Math.max(0, e.value), 0),
      active1d: entries.filter((e) => e.vol['1d'] > 0).length,
      active7d: entries.filter((e) => e.vol['7d'] > 0).length,
      active30d: entries.filter((e) => e.vol['30d'] > 0).length,
      inProfit7d: entries.filter((e) => e.vol['7d'] > 0 && e.pnl['7d'] > 0).length,
      inLoss7d: entries.filter((e) => e.vol['7d'] > 0 && e.pnl['7d'] < 0).length,
      inProfitAll: entries.filter((e) => e.pnl.all > 0).length,
      inLossAll: entries.filter((e) => e.pnl.all < 0).length,
      volume7d: top((e) => e.vol['7d']),
      pnl7d: top((e) => e.pnl['7d']),
      pnlAll: top((e) => e.pnl.all),
      value: top((e) => e.value),
      losers7d: top((e) => -e.pnl['7d']).map((x) => ({ ...x, value: -x.value })),
    };
  });
}

/* ---------------- Global market context (not Phoenix data; labelled as such) ---------------- */

export async function getGlobal() {
  const piece = <T,>(key: string, ttl: number, fn: () => Promise<T>) => cached(key, ttl, fn).catch(() => null);
  const [global, top, trending, btc, fng, chains, solTvl] = await Promise.all([
    piece('cg-global', 10 * 60_000, async () => {
      const r = await ext<{ data: { total_market_cap: Record<string, number>; total_volume: Record<string, number>; market_cap_percentage: Record<string, number>; market_cap_change_percentage_24h_usd: number; active_cryptocurrencies: number; markets: number } }>('https://api.coingecko.com/api/v3/global');
      const d = r.data;
      return { cap: d.total_market_cap.usd, volume: d.total_volume.usd, btcDom: d.market_cap_percentage.btc, ethDom: d.market_cap_percentage.eth, capChange: d.market_cap_change_percentage_24h_usd, coins: d.active_cryptocurrencies, markets: d.markets };
    }),
    piece('cg-top', 10 * 60_000, async () => {
      const r = await ext<{ id: string; symbol: string; name: string; image: string; current_price: number; market_cap: number; price_change_percentage_24h: number }[]>('https://api.coingecko.com/api/v3/coins/markets?vs_currency=usd&order=market_cap_desc&per_page=10&page=1');
      return r.map((c) => ({ symbol: c.symbol.toUpperCase(), name: c.name, logo: c.image, price: c.current_price, cap: c.market_cap, change: c.price_change_percentage_24h }));
    }),
    piece('cg-trending', 10 * 60_000, async () => {
      const r = await ext<{ coins: { item: { symbol: string; name: string; small: string; data?: { price?: number; price_change_percentage_24h?: { usd?: number } } } }[] }>('https://api.coingecko.com/api/v3/search/trending');
      return r.coins.slice(0, 8).map(({ item }) => ({ symbol: item.symbol, name: item.name, logo: item.small, price: item.data?.price ?? null, change: item.data?.price_change_percentage_24h?.usd ?? null }));
    }),
    piece('cg-btc', 30 * 60_000, async () => {
      const r = await ext<{ prices: [number, number][] }>('https://api.coingecko.com/api/v3/coins/bitcoin/market_chart?vs_currency=usd&days=90&interval=daily');
      return r.prices.map(([t, v]) => ({ t, v }));
    }),
    piece('fng', 30 * 60_000, async () => {
      const r = await ext<{ data: { value: string; value_classification: string; timestamp: string }[] }>('https://api.alternative.me/fng/?limit=30');
      return r.data.map((d) => ({ t: Number(d.timestamp) * 1000, v: Number(d.value), label: d.value_classification })).reverse();
    }),
    piece('llama-chains', 30 * 60_000, async () => {
      const r = await ext<{ name: string; tvl: number }[]>('https://api.llama.fi/v2/chains');
      return r.filter((c) => c.tvl > 0).sort((a, b) => b.tvl - a.tvl).slice(0, 15).map((c) => ({ name: c.name, tvl: c.tvl }));
    }),
    piece('llama-sol', 30 * 60_000, async () => {
      const r = await ext<{ date: number; tvl: number }[]>('https://api.llama.fi/v2/historicalChainTvl/Solana');
      return r.slice(-180).map((x) => ({ t: x.date * 1000, v: x.tvl }));
    }),
  ]);
  return { global, top, trending, btc, fng, chains, solTvl };
}
