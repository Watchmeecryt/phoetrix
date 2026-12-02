import { getTrader } from '@/lib/server/phoenix';
import { isPubkey } from '@/lib/server/resolve';
import { json, fail } from '@/lib/server/http';
export const dynamic = 'force-dynamic';
export async function GET(_: Request, { params }: { params: Promise<{ address: string }> }) {
  const { address } = await params;
  if (!isPubkey(address)) return fail(new Error('That is not a Solana wallet address.'), 400);
  try { return json(await getTrader(address), 10); } catch (e) { return fail(e); }
}
