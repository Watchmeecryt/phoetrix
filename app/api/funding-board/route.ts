import { getFundingBoard } from '@/lib/server/phoenix';
import { json, fail } from '@/lib/server/http';
export const dynamic = 'force-dynamic';
export async function GET() {
  try { return json(await getFundingBoard(), 10); } catch (e) { return fail(e); }
}
