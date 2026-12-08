import { getDeposits } from '@/lib/server/deposits';
import { v1error, v1json } from '@/lib/server/v1';
export const dynamic = 'force-dynamic';
export async function GET(req: Request) {
  try {
    const d = await getDeposits();
    return v1json(req, { version: 1, note: 'USD deposits and withdrawals across indexed leaderboard accounts (internal subaccount transfers excluded). netNew = from accounts first funded that month. cohorts[].active[k] = % of the cohort with any collateral movement k months after first funding.', complete: d.indexed >= d.total, ...d }, 300);
  } catch (e) { return v1error(e instanceof Error ? e.message : 'failed', 502); }
}
