import { getTape } from '@/lib/server/phoenix';
import { json, fail } from '@/lib/server/http';
export const dynamic = 'force-dynamic';
export async function GET(req: Request) {
  const symbol = new URL(req.url).searchParams.get('symbol') || undefined;
  try { return json((await getTape(symbol)).slice(0, 60), 1); } catch (e) { return fail(e); }
}
