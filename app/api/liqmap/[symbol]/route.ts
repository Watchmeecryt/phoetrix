import { getLiqMap } from '@/lib/server/risk';
import { json, fail } from '@/lib/server/http';
export const dynamic = 'force-dynamic';
export async function GET(_: Request, { params }: { params: Promise<{ symbol: string }> }) {
  const { symbol } = await params;
  try { return json(await getLiqMap(decodeURIComponent(symbol).toUpperCase()), 30); } catch (e) { return fail(e); }
}
