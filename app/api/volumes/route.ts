import { getMarketVolumes } from '@/lib/server/extra';
import { json, fail } from '@/lib/server/http';
export const dynamic = 'force-dynamic';
/** ?symbols=A,B (default: top 8 by all-time volume) → daily series; ?day=ms → every market's volume that day. */
export async function GET(req: Request) {
  try {
    const sp = new URL(req.url).searchParams;
    const v = await getMarketVolumes();
    const day = Number(sp.get('day'));
    if (day) {
      const rows = v.totals.map((t) => ({ symbol: t.symbol, logo: t.logo, v: v.series[t.symbol]?.find((p) => p[0] === day)?.[1] ?? 0 })).filter((r) => r.v > 0).sort((a, b) => b.v - a.v);
      return json({ day, rows }, 120);
    }
    const want = (sp.get('symbols') || '').split(',').filter(Boolean);
    const symbols = want.length ? want.filter((s) => v.series[s]).slice(0, 40) : v.totals.slice(0, 8).map((t) => t.symbol);
    const series = Object.fromEntries(symbols.map((s) => [s, v.series[s]]));
    return json({ ready: v.ready, loaded: v.loaded, totals: v.totals, symbols, series }, 60);
  } catch (e) { return fail(e); }
}
