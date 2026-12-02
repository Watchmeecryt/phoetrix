import { getLiquidations } from '@/lib/server/liqs';
import { getRisk } from '@/lib/server/risk';
import { json, fail } from '@/lib/server/http';
export const dynamic = 'force-dynamic';
export async function GET() {
  try {
    const risk = await getRisk();
    return json({ liq: getLiquidations(), scanReady: risk.ready, scanAt: risk.ready ? risk.at : null, near: risk.near.slice(0, 200), markets: risk.markets.slice(0, 12).map((m) => ({ symbol: m.symbol, logo: m.logo, tracked: m.tracked })) }, 15);
  } catch (e) { return fail(e); }
}
