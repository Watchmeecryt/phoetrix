import { getMarketExtras } from '@/lib/server/growth';
import { v1error, v1json } from '@/lib/server/v1';
export const dynamic = 'force-dynamic';
export async function GET(req: Request) {
  try {
    const d = await getMarketExtras();
    return v1json(req, { version: 1, note: 'top10 = daily share (%) of Phoenix volume in that day’s ten busiest markets. volOi = trailing 7-day average volume / average open interest. listing = markets first traded (listed) and no longer listed (removed) by month.', ...d }, 600);
  } catch (e) { return v1error(e instanceof Error ? e.message : 'failed', 502); }
}
