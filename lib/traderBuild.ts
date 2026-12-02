// Pure trader assembly shared by the server (cached route) and the browser (direct Phoenix
// fetch on a cache miss, like the original app), so both produce the same shape.

type Ui = { ui: string };
export type StateResp = {
  authority: string;
  snapshot: {
    subaccounts: {
      subaccountIndex: number;
      margin?: {
        effectiveCollateral?: Ui;
        unrealizedPnl?: Ui;
        maintenanceMargin?: Ui;
        initialMargin?: Ui;
        riskState?: string;
        riskTier?: string;
        positions?: Record<string, { positionValue?: Ui; maintenanceMargin?: Ui; liquidationPrice?: Ui | string | null }>;
      };
      positions?: { symbol: string; basePositionLots: string; entryPriceUsd: string }[] | null;
    }[];
  };
};

export type RiskPosition = {
  user: string;
  sub: number;
  symbol: string;
  side: 'long' | 'short';
  size: number;
  value: number; // USD at mark
  entry: number;
  liq: number | null; // Phoenix liquidation price when it looks usable
  mm?: number; // maintenance margin as a fraction of position value
  leverage: number; // subaccount position value / effective collateral
  tier: string;
};

/** Isolated-style estimate: long liq = entry×(1 − 1/lev + mm), short = entry×(1 + 1/lev − mm). */
export function estimateLiqPrice(side: 'long' | 'short', entry: number, leverage: number, mm: number) {
  if (!(entry > 0) || !(leverage > 0) || !Number.isFinite(leverage) || leverage > 1e6) return null;
  const px = side === 'long' ? entry * (1 - 1 / leverage + mm) : entry * (1 + 1 / leverage - mm);
  return px > 0 && Number.isFinite(px) ? px : null;
}

/** Phoenix sometimes returns -1 or a raw integer with the wrong scale; keep only prices near the market. */
export function usableLiq(liq: number | null | undefined, ref: number) {
  return liq != null && ref > 0 && Number.isFinite(liq) && liq > ref * 0.05 && liq < ref * 20;
}


export function positionsFromState(state: StateResp, decimals: Map<string, number>): { positions: RiskPosition[]; equity: number; exposure: number; maintenance: number; initial: number; upnl: number; tier: string; riskState: string } {
  const out: RiskPosition[] = [];
  let equity = 0, exposure = 0, maintenance = 0, initial = 0, upnl = 0;
  let worstTier = 'safe';
  let riskState = 'healthy';
  const order = ['safe', 'atRisk', 'cancellable', 'liquidatable', 'backstopLiquidatable', 'highRisk'];
  for (const s of state.snapshot?.subaccounts ?? []) {
    const m = s.margin;
    const ec = Number(m?.effectiveCollateral?.ui ?? 0);
    const mp = m?.positions ?? {};
    const subExposure = Object.values(mp).reduce((a, p) => a + Math.abs(Number(p.positionValue?.ui ?? 0)), 0);
    equity += ec;
    exposure += subExposure;
    maintenance += Number(m?.maintenanceMargin?.ui ?? 0);
    initial += Number(m?.initialMargin?.ui ?? 0);
    upnl += Number(m?.unrealizedPnl?.ui ?? 0);
    const tier = m?.riskTier ?? 'safe';
    const active = (s.positions ?? []).length > 0;
    if (active && order.indexOf(tier) > order.indexOf(worstTier)) worstTier = tier;
    if (active && m?.riskState && m.riskState !== 'healthy') riskState = m.riskState;
    for (const p of s.positions ?? []) {
      const lots = Number(p.basePositionLots) / 10 ** (decimals.get(p.symbol) ?? 0);
      if (!lots) continue;
      const pm = mp[p.symbol];
      const value = Math.abs(Number(pm?.positionValue?.ui ?? 0));
      const lp = pm?.liquidationPrice;
      const rawLiq = Number(lp == null ? NaN : typeof lp === 'object' ? (lp as Ui).ui : lp);
      const mmRaw = Number(pm?.maintenanceMargin?.ui ?? 0);
      const mm = value > 0 && mmRaw > 0 ? mmRaw / value : 0;
      const entry = Number(p.entryPriceUsd);
      const side = lots > 0 ? 'long' as const : 'short' as const;
      const leverage = ec > 0 ? subExposure / ec : Infinity;
      const liq = usableLiq(rawLiq, entry || value) ? rawLiq : estimateLiqPrice(side, entry, leverage, mm);
      out.push({
        user: state.authority,
        sub: s.subaccountIndex,
        symbol: p.symbol,
        side,
        size: Math.abs(lots),
        value,
        entry,
        liq,
        mm,
        leverage,
        tier,
      });
    }
  }
  return { positions: out, equity, exposure, maintenance, initial, upnl, tier: worstTier, riskState };
}

/** Distance from mark to liquidation, in % of mark. Positive = room left before liquidation. */
export function distancePct(side: 'long' | 'short', mark: number, liq: number | null) {
  if (!liq || !mark) return null;
  return side === 'long' ? ((mark - liq) / mark) * 100 : ((liq - mark) / mark) * 100;
}

export const PNL_LIMIT: Record<string, number> = { '5m': 288, '15m': 288, '1h': 168, '4h': 180, '1d': 365 };

/** The Phoenix REST paths one wallet view needs. */
export function traderPaths(address: string, res: string) {
  return {
    state: `/v1/trader/state/${address}`,
    pnl: `/v1/users/${address}/pnl?resolution=${res}&limit=${PNL_LIMIT[res]}`,
    trades: `/v1/users/${address}/trades_v2?traderPdaIndex=0&limit=200`,
    funding: `/v1/trader/${address}/funding-history?limit=200`,
    liquidations: `/v1/users/${address}/liquidation-history?limit=50`,
    totals: `/v1/users/${address}/collateral-totals`,
    history: `/v1/users/${address}/positions?traderPdaIndex=0&status=closed&limit=100`,
  } as const;
}

export type TraderRaw = {
  state: StateResp | null;
  pnl: { timestamp: number; cumulativePnl: number; unrealizedPnl: number }[] | null;
  trades: { data: Record<string, string | number | null>[] } | null;
  funding: { events: Record<string, string>[] } | null;
  liqs: { data: Record<string, unknown>[] } | null;
  totals: { totalDeposited: number; totalWithdrawn: number } | null;
  closed: { data: Record<string, string | null>[] } | null;
};
export type LeaderLite = { rank: number; value: number; pnl: Record<string, number>; roi: Record<string, number>; vol: Record<string, number> } | null;
export type TraderCtx = { decimals: Record<string, number>; marks: Record<string, number>; leader: LeaderLite };

export function buildTrader(address: string, res: string, raw: TraderRaw, ctx: TraderCtx, missing: string[]) {
  const { state } = raw;
  const dec = new Map(Object.entries(ctx.decimals));
  const mark = new Map(Object.entries(ctx.marks));
  const leader = ctx.leader;
  if (!state) return { found: false as const, address };
  const { pnl, trades, funding, liqs, totals, closed } = raw;
  const acct = positionsFromState(state, dec);
  const positions = acct.positions
    .map((p) => {
      const m = mark.get(p.symbol) ?? 0;
      return {
        symbol: p.symbol,
        side: p.side,
        size: p.size,
        entry: p.entry,
        mark: m,
        notional: p.size * m,
        upnl: (p.side === 'long' ? 1 : -1) * p.size * (m - p.entry),
        sub: p.sub,
        liq: p.liq,
        distance: distancePct(p.side, m, p.liq),
        leverage: p.leverage,
      };
    })
    .sort((a, b) => b.notional - a.notional);
  const equity = acct.equity;
  const upnl = acct.upnl;
  const risk = {
    tier: acct.tier,
    state: acct.riskState,
    maintenance: acct.maintenance,
    initial: acct.initial,
    leverage: equity > 0 ? acct.exposure / equity : null,
    bufferUsed: equity > 0 ? (acct.maintenance / equity) * 100 : null,
    nearest: positions.reduce<number | null>((a, p) => (p.distance == null ? a : a == null ? p.distance : Math.min(a, p.distance)), null),
  };
  const pnlSeries = (pnl ?? []).map((p) => ({ t: p.timestamp * 1000, v: Number(p.cumulativePnl) + Number(p.unrealizedPnl) }));
  const pnlParts = (pnl ?? []).map((p) => ({ t: p.timestamp * 1000, realized: Number(p.cumulativePnl), unrealized: Number(p.unrealizedPnl) }));
  const lastPnl = pnlParts.at(-1);
  const headline = lastPnl ? lastPnl.realized + lastPnl.unrealized : null;
  const started = headline != null && equity > 0 ? equity - headline : null;
  const subs = state.snapshot?.subaccounts ?? [];
  const collateral = subs.reduce((s, x) => s + Number((x as { collateral?: string }).collateral ?? 0) / 1e6, 0);
  return {
    found: true as const,
    address,
    resolution: res,
    equity,
    collateral,
    subaccounts: subs.length,
    activeSubaccounts: subs.filter((x) => (x.positions ?? []).length > 0).length,
    pnlParts,
    wallet: lastPnl ? { headline: headline!, realized: lastPnl.realized, unrealized: lastPnl.unrealized, started, pct: started && started > 0 ? (headline! / started) * 100 : null } : null,
    pnlError: pnl == null ? 'Phoenix did not return profit history for this wallet.' : null,
    missing,
    upnl,
    exposure: positions.reduce((s, p) => s + p.notional, 0),
    risk,
    deposited: totals?.totalDeposited ?? null,
    withdrawn: totals?.totalWithdrawn ?? null,
    leader,
    positions,
    pnlSeries,
    trades: (trades?.data ?? []).map((t) => ({
      symbol: String(t.marketSymbol),
      side: Number(t.baseLotsDelta) >= 0 ? 'buy' : 'sell',
      size: Math.abs(Number(t.baseLotsDelta)),
      price: Number(t.price),
      pnl: Number(t.realizedPnl ?? 0),
      fee: Number(t.fees ?? 0),
      role: String(t.liquidity ?? ''),
      time: String(t.timestamp),
      sig: String(t.signature),
    })),
    funding: (funding?.events ?? []).map((f) => ({
      symbol: f.symbol,
      amount: Number(f.fundingPayment),
      rate: Number(f.fundingRatePercentage),
      side: f.positionSide,
      time: f.timestamp,
    })),
    liquidations: (liqs?.data ?? []).map((l) => ({
      symbol: String(l.marketSymbol ?? l.symbol ?? ''),
      time: String(l.timestamp ?? ''),
      size: Number(l.baseLotsLiquidated ?? l.size ?? 0),
      price: Number(l.price ?? 0),
      sig: String(l.signature ?? l.transactionSignature ?? ''),
    })),
    history: (closed?.data ?? [])
      .filter((p) => p.status !== 'open')
      .slice(0, 100)
      .map((p) => ({
        symbol: String(p.marketSymbol),
        side: String(p.side),
        closedAt: String(p.closedAt ?? ''),
        entry: Number(p.avgEntryPrice),
        exit: Number(p.avgExitPrice),
        size: Number(p.peakSize),
        net: Number(p.netPnl),
      })),
  };
}
