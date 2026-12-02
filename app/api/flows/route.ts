import { getFlows } from '@/lib/server/liqs';
import { json, fail } from '@/lib/server/http';
export const dynamic = 'force-dynamic';
export async function GET() {
  try { return json(getFlows(), 15); } catch (e) { return fail(e); }
}
