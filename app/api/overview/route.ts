import { getPulse } from '@/lib/server/phoenix';
import { getAnalytics, getExchangeStats, getLlama, getTraderStats } from '@/lib/server/extra';
import { getFlows, getLiquidations } from '@/lib/server/liqs';
import { getScanSummary } from '@/lib/server/risk';
import { json, fail } from '@/lib/server/http';
export const dynamic = 'force-dynamic';
export async function GET() {
  try {
    const [pulse, stats, llama, traders, analytics] = await Promise.all([
      getPulse(),
      getExchangeStats().catch(() => []),
      getLlama(),
      getTraderStats().catch(() => null),
      getAnalytics().catch(() => null),
    ]);
    const scan = getScanSummary();
    const liq = getLiquidations();
    const flows = getFlows();
    return json(
      {
        ...pulse,
        stats,
        llama,
        traders,
        analytics,
        scan: scan.ready ? { ready: true, longOi: scan.longOi, shortOi: scan.shortOi, longPositions: scan.longPositions, shortPositions: scan.shortPositions, openAccounts: scan.openAccounts, scanned: scan.scanned, inProfit: scan.inProfit, inLoss: scan.inLoss, equity: scan.equity } : { ready: false },
        liq: { ready: liq.ready, total: liq.total, count: liq.count, longs: liq.longs, shorts: liq.shorts },
        flows: { ready: flows.ready, buy: flows.buy, sell: flows.sell, trades: flows.trades, hourly: flows.hourly },
      },
      15,
    );
  } catch (e) { return fail(e); }
}
