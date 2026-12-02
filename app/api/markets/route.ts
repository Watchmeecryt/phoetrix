import { getMarkets } from '@/lib/server/phoenix';
import { json, fail } from '@/lib/server/http';
export const dynamic = 'force-dynamic';
export async function GET() {
  try { return json(await getMarkets(), 3); } catch (e) { return fail(e); }
}
