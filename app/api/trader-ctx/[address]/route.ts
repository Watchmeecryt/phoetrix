import { getTraderCtx } from '@/lib/server/phoenix';
import { json, fail } from '@/lib/server/http';
import { isPubkey } from '@/lib/server/resolve';
export const dynamic = 'force-dynamic';
export async function GET(_req: Request, { params }: { params: Promise<{ address: string }> }) {
  const { address } = await params;
  if (!isPubkey(address)) return fail(new Error('That is not a Solana wallet address.'), 400);
  try { return json(await getTraderCtx(address), 10); } catch (e) { return fail(e); }
}
