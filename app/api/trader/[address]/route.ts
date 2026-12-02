import { getTrader } from '@/lib/server/phoenix';
import { isPubkey } from '@/lib/server/resolve';
import { json, fail } from '@/lib/server/http';
export const dynamic = 'force-dynamic';
export async function GET(req: Request, { params }: { params: Promise<{ address: string }> }) {
  const { address } = await params;
  if (!isPubkey(address)) return fail(new Error('That is not a Solana wallet address.'), 400);
  try { return json(await getTrader(address, new URL(req.url).searchParams.get('res') || '1d'), 10); } catch (e) { return fail(e); }
}
