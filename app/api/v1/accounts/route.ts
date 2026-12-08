import { getAccountsGrowth } from '@/lib/server/growth';
import { v1error, v1json } from '@/lib/server/v1';
export const dynamic = 'force-dynamic';
export async function GET(req: Request) {
  try {
    const d = await getAccountsGrowth();
    return v1json(req, { version: 1, note: 'top10/top100/top1000/total are USD of leaderboard account value (includes open PnL). holding = accounts with at least $1, emptied = under $1. vol30/active30 = 30-day volume and accounts active in 30 days. history is one point per UTC day since recording started.', ...d }, 300);
  } catch (e) { return v1error(e instanceof Error ? e.message : 'failed', 502); }
}
