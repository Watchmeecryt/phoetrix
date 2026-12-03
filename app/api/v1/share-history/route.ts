import { getShareHistory } from '@/lib/server/shareHistory';
import { v1error, v1json } from '@/lib/server/v1';
export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  const q = new URL(req.url).searchParams;
  const symbol = (q.get('symbol') || '').toUpperCase().slice(0, 24);
  const since = Number(q.get('since')) || 0;
  try {
    const h = await getShareHistory();
    const pts = h.points.filter((p) => p.t >= since);
    return v1json(req, {
      version: 1,
      collectingSince: h.startedAt ? new Date(h.startedAt).toISOString() : null,
      intervalMinutes: h.everyMs / 60_000,
      note: 'Phoenix share of the compare venues in percent, one point about every hour, recorded live from the moment collection started. Nothing before collectingSince is estimated. venues is the live compare list. volumeVenues and oiVenues are how many venues the latest point used. oiOmitted is left out of the open-interest total (no feed, still loading, or missing). phoenixDaily is Phoenix-only history (not a share) from Phoenix exchange stats.',
      venues: h.venues,
      volumeVenues: h.volumeVenues,
      oiVenues: h.oiVenues,
      oiOmitted: h.oiOmitted,
      symbols: h.symbols,
      symbol: symbol || null,
      points: pts.map((p) => ({
        t: new Date(p.t).toISOString(),
        ...(symbol ? { openInterestSharePct: p.markets[symbol]?.oi ?? null, volumeSharePct: p.markets[symbol]?.volume ?? null } : { openInterestSharePct: p.oi, volumeSharePct: p.volume }),
      })),
      phoenixDaily: h.phoenixDaily.map((d) => ({ t: new Date(d.t).toISOString(), volumeUsd: d.volume, openInterestUsd: d.oi })),
    }, 120);
  } catch { return v1error('Not available right now. Try again shortly.', 502); }
}
