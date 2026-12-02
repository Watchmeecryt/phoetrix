import { resolveTrader } from '@/lib/server/resolve';
import { json, fail } from '@/lib/server/http';
export const dynamic = 'force-dynamic';
export async function GET(req: Request) {
  const q = new URL(req.url).searchParams.get('q') || '';
  try {
    const address = await resolveTrader(q);
    if (!address) return fail(new Error('No wallet found for that name or address.'), 404);
    return json({ address }, 300);
  } catch (e) { return fail(e); }
}
