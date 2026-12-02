import { getTrader, peekTrader } from '@/lib/server/phoenix';
import { isPubkey } from '@/lib/server/resolve';
import { json, fail } from '@/lib/server/http';
export const dynamic = 'force-dynamic';
export async function GET(req: Request, { params }: { params: Promise<{ address: string }> }) {
  const { address } = await params;
  if (!isPubkey(address)) return fail(new Error('That is not a Solana wallet address.'), 400);
  const sp = new URL(req.url).searchParams;
  const res = sp.get('res') || '1d';
  if (sp.get('cached') === '1') {
    // Only answer from memory; the browser fetches Phoenix itself on a miss.
    const hit = peekTrader(address, res);
    if (hit && Date.now() - hit.at < 5 * 60_000) return json(hit.value, 10);
    return new Response(null, { status: 204, headers: { 'cache-control': 'no-store' } });
  }
  try { return json(await getTrader(address, res), 10); } catch (e) { return fail(e); }
}
