import { getOiShare, getVolumeShare } from '@/lib/server/growth';
import { v1error, v1json } from '@/lib/server/v1';
export const dynamic = 'force-dynamic';
export async function GET(req: Request) {
  try {
    const [volume, oi] = await Promise.all([getVolumeShare().catch(() => null), getOiShare().catch(() => null)]);
    return v1json(req, { version: 1, note: 'Values are Phoenix as a percentage of each venue. weeklyVolume: trailing 7 UTC days (dexCombined = Phoenix share of Phoenix plus the listed DEXs). openInterest: end of each UTC day from DefiLlama (combined = Phoenix share of the total).', weeklyVolume: volume, openInterest: oi }, 600);
  } catch (e) { return v1error(e instanceof Error ? e.message : 'failed', 502); }
}
