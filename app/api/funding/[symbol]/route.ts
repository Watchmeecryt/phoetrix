import { getFundingHistory } from '@/lib/server/phoenix';
import { json, fail } from '@/lib/server/http';
export const dynamic = 'force-dynamic';
export async function GET(_: Request, { params }: { params: Promise<{ symbol: string }> }) {
  const { symbol } = await params;
  try { return json(await getFundingHistory(symbol.toUpperCase()), 60); } catch (e) { return fail(e); }
}
