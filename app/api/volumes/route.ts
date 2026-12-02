import { getMarketVolumes } from '@/lib/server/extra';
import { json, fail } from '@/lib/server/http';
export const dynamic = 'force-dynamic';

const dayKey = (t: number) => Math.floor(t / 864e5);

/** ?symbols=A,B (default: top 30 by all-time volume, for the Overview All / Top 30 chart) → daily series; ?day=ms → every market's volume that day. */
export async function GET(req: Request) {
  try {
    const sp = new URL(req.url).searchParams;
    const v = await getMarketVolumes();
    const day = Number(sp.get('day'));
    if (day) {
      const want = dayKey(day);
      const rows = v.totals
        .map((t) => ({ symbol: t.symbol, logo: t.logo, v: v.series[t.symbol]?.find((p) => dayKey(p[0]) === want)?.[1] ?? 0 }))
        .filter((r) => r.v > 0)
        .sort((a, b) => b.v - a.v);
      return json({ day, rows }, 120);
    }
    const want = (sp.get('symbols') || '').split(',').filter(Boolean).slice(0, 40);
    const symbols = want.length ? want : v.totals.slice(0, 30).map((t) => t.symbol);
    const series = Object.fromEntries(symbols.map((s) => [s, v.series[s] ?? []]));
    return json({ ready: v.ready, loaded: v.loaded, totals: v.totals, symbols, series }, 60);
  } catch (e) { return fail(e); }
}
