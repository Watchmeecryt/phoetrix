import { getAccountsGrowth, getMarketExtras, getOiShare, getVolumeShare } from '@/lib/server/growth';
import { json, fail } from '@/lib/server/http';
export const dynamic = 'force-dynamic';
export async function GET(req: Request) {
  const part = new URL(req.url).searchParams.get('part') || 'share';
  try {
    if (part === 'share') {
      const [volume, oi] = await Promise.all([getVolumeShare().catch(() => null), getOiShare().catch(() => null)]);
      return json({ volume, oi }, 300);
    }
    if (part === 'accounts') return json(await getAccountsGrowth(), 120);
    if (part === 'markets') return json(await getMarketExtras(), 300);
    return fail(new Error('part must be share, accounts or markets'), 400);
  } catch (e) { return fail(e); }
}
