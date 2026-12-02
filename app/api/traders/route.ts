import { getTraderStats } from '@/lib/server/extra';
import { getScanSummary } from '@/lib/server/risk';
import { json, fail } from '@/lib/server/http';
export const dynamic = 'force-dynamic';
export async function GET() {
  try {
    return json({ stats: await getTraderStats(), scan: getScanSummary() }, 30);
  } catch (e) { return fail(e); }
}
