import { getRisk } from '@/lib/server/risk';
import { json, fail } from '@/lib/server/http';
export const dynamic = 'force-dynamic';
export async function GET() {
  try { return json(await getRisk(), 10); } catch (e) { return fail(e); }
}
