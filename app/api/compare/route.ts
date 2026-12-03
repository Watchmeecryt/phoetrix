import { getCompare, getCompareAll } from '@/lib/server/compare';
import { json, fail } from '@/lib/server/http';
export const dynamic = 'force-dynamic';
export async function GET(req: Request) {
  try {
    const url = new URL(req.url);
    if ((url.searchParams.get('scope') || '').toLowerCase() === 'all') return json(await getCompareAll(), 15);
    const symbol = url.searchParams.get('symbol') || 'BTC';
    return json(await getCompare(symbol), 15);
  } catch (e) { return fail(e); }
}
