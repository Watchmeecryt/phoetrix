import 'server-only';
import { phoenixBg, registerPersist } from './cache';
import { getCatalog, getMarkets, loadLeadersPublic } from './phoenix';
import { getLiquidations } from './liqs';

/* Risk view built only from real Phoenix data:
 * - accounts: the largest and most active accounts on the Phoenix leaderboard
 * - per position: positionValue, maintenanceMargin and liquidationPrice as returned by
 *   GET /v1/trader/state/{authority} (Phoenix computes the liquidation price itself)
 * - market prices: Phoenix mark and oracle prices */

export { positionsFromState, distancePct, type StateResp, type RiskPosition } from '../traderBuild';
import { distancePct, estimateLiqPrice, positionsFromState, usableLiq, type StateResp, type RiskPosition } from '../traderBuild';

export type AcctSummary = { user: string; equity: number; exposure: number; upnl: number; positions: number; long: number; short: number; lev: number; top: string | null; topSide: 'long' | 'short' | null };
type Snapshot = { at: string; accounts: number; positions: RiskPosition[]; accts: AcctSummary[] };
const g = globalThis as unknown as { __ptRisk?: { snap: Snapshot | null; running: boolean; timer?: NodeJS.Timeout; progress: number; target: number } };
const R = (g.__ptRisk ??= { snap: null, running: false, progress: 0, target: 0 });
registerPersist('risk', { get: () => R.snap, set: (v) => { if (!R.snap && v) R.snap = v as Snapshot; } });

async function scan() {
  if (R.running) return;
  R.running = true;
  try {
    const [{ entries }, catalog] = await Promise.all([loadLeadersPublic(), getCatalog()]);
    const dec = new Map(catalog.map((c) => [c.symbol, c.baseLotsDecimals]));
    const byValue = [...entries].sort((a, b) => b.value - a.value).slice(0, 120);
    const byVol = [...entries].sort((a, b) => b.vol['7d'] - a.vol['7d']).slice(0, 120);
    const users = [...new Set([...byValue, ...byVol].filter((e) => e.value > 1).map((e) => e.user))];
    R.target = users.length;
    R.progress = 0;
    const positions: RiskPosition[] = [];
    const accts: AcctSummary[] = [];
    let accounts = 0;
    let i = 0;
    const worker = async () => {
      while (i < users.length) {
        const u = users[i++];
        try {
          const st = await phoenixBg<StateResp>(`/v1/trader/state/${u}`, 20000, 1);
          const r = positionsFromState(st, dec);
          accounts++;
          positions.push(...r.positions);
          let long = 0, short = 0;
          let top: RiskPosition | null = null;
          for (const p of r.positions) {
            if (p.side === 'long') long += p.value; else short += p.value;
            if (!top || p.value > top.value) top = p;
          }
          accts.push({ user: u, equity: r.equity, exposure: r.exposure, upnl: r.upnl, positions: r.positions.length, long, short, lev: r.equity > 0 ? r.exposure / r.equity : 0, top: top?.symbol ?? null, topSide: top?.side ?? null });
        } catch {
          /* account may have closed; skip */
        }
        R.progress++;
        // First boot with no snapshot: publish partial results early (largest accounts are scanned first).
        if (!R.snap && R.progress % 20 === 0) R.snap = { at: new Date().toISOString(), accounts, positions: [...positions], accts: [...accts] };
      }
    };
    await Promise.all([worker(), worker()]);
    R.snap = { at: new Date().toISOString(), accounts, positions, accts };
  } finally {
    R.running = false;
  }
}

export function startRiskJob() {
  if (R.timer) return;
  const fresh = R.snap && Date.now() - Date.parse(R.snap.at) < 15 * 60_000; // restored from the disk snapshot
  setTimeout(() => void scan(), fresh ? 15 * 60_000 : 3000); // waits for the leaderboard inside scan()
  R.timer = setInterval(() => void scan(), 15 * 60_000);
}

const BANDS = [-25, -20, -15, -10, -7.5, -5, -2.5, 0, 2.5, 5, 7.5, 10, 15, 20, 25]; // liquidation price vs mark, %
const LEV = [
  { l: 'Under 2×', max: 2 },
  { l: '2–5×', max: 5 },
  { l: '5–10×', max: 10 },
  { l: '10–20×', max: 20 },
  { l: '20× and up', max: Infinity },
];

export async function getRisk() {
  startRiskJob();
  const markets = await getMarkets();
  const snap = R.snap;
  const mark = new Map(markets.map((m) => [m.symbol, m]));
  if (!snap) {
    return { ready: false, progress: R.progress, target: R.target, bands: BANDS, levBuckets: LEV.map((b) => b.l), markets: [], near: [], feed: feedRows(markets), liquidations: getLiquidations() };
  }
  type Agg = { symbol: string; logo: string | null; tracked: number; long: number; short: number; near10: number; levW: number; lev: number[]; bands: number[]; positions: number };
  const agg = new Map<string, Agg>();
  const near: (RiskPosition & { mark: number; distance: number })[] = [];
  for (const p of snap.positions) {
    const m = mark.get(p.symbol);
    if (!m || !m.mark) continue;
    const value = p.size * m.mark;
    let a = agg.get(p.symbol);
    if (!a) {
      a = { symbol: p.symbol, logo: m.logo, tracked: 0, long: 0, short: 0, near10: 0, levW: 0, lev: LEV.map(() => 0), bands: new Array(BANDS.length - 1).fill(0), positions: 0 };
      agg.set(p.symbol, a);
    }
    a.positions++;
    a.tracked += value;
    if (p.side === 'long') a.long += value; else a.short += value;
    const lev = Number.isFinite(p.leverage) ? p.leverage : 100;
    a.levW += lev * value;
    a.lev[LEV.findIndex((b) => lev < b.max)] += value;
    const d = distancePct(p.side, m.mark, p.liq);
    if (p.liq) {
      const rel = ((p.liq - m.mark) / m.mark) * 100;
      for (let i = 0; i < BANDS.length - 1; i++) if (rel >= BANDS[i] && rel < BANDS[i + 1]) a.bands[i] += value;
    }
    if (d != null) {
      if (d <= 10) a.near10 += value;
      near.push({ ...p, value, mark: m.mark, distance: d });
    }
  }
  const rows = [...agg.values()]
    .map((a) => {
      const m = mark.get(a.symbol)!;
      return {
        symbol: a.symbol,
        logo: a.logo,
        oiUsd: m.oiUsd,
        tracked: a.tracked,
        coverage: m.oiUsd > 0 ? Math.min(100, (a.tracked / (2 * m.oiUsd)) * 100) : 0, // OI counts one side; tracked holds both sides
        positions: a.positions,
        long: a.long,
        short: a.short,
        avgLev: a.tracked ? a.levW / a.tracked : 0,
        lev: a.lev,
        bands: a.bands,
        score: a.tracked ? Math.round((a.near10 / a.tracked) * 100) : 0,
        near10: a.near10,
        markOracleBps: m.oracle ? ((m.mark - m.oracle) / m.oracle) * 1e4 : null,
      };
    })
    .sort((a, b) => b.tracked - a.tracked);
  near.sort((a, b) => a.distance - b.distance);
  return {
    ready: true,
    at: snap.at,
    accounts: snap.accounts,
    progress: R.progress,
    target: R.target,
    bands: BANDS,
    levBuckets: LEV.map((b) => b.l),
    markets: rows,
    near: near.slice(0, 200),
    feed: feedRows(markets),
    liquidations: getLiquidations(),
  };
}

function feedRows(markets: Awaited<ReturnType<typeof getMarkets>>) {
  return markets
    .filter((m) => m.mark > 0 && m.oracle)
    .map((m) => ({ symbol: m.symbol, logo: m.logo, mark: m.mark, oracle: m.oracle!, gapBps: ((m.mark - m.oracle!) / m.oracle!) * 1e4, volume24h: m.volume24h }));
}

export type RiskData = Awaited<ReturnType<typeof getRisk>>;

/** Prefer the entry/leverage/maintenance estimate; Phoenix's liquidationPrice is often -1 or mis-scaled. */
function liqOf(p: RiskPosition, mark: number, maxLeverage?: number) {
  const mm = (p.mm ?? 0) > 0 ? p.mm! : 0.5 / Math.max(2, maxLeverage || 20);
  const est = estimateLiqPrice(p.side, p.entry || mark, p.leverage, mm);
  const pick = est ?? (usableLiq(p.liq, mark) ? p.liq : null);
  if (pick == null || !usableLiq(pick, mark)) return null;
  // A long's estimated liq must sit below the mark, a short's above.
  if (p.side === 'long' && pick >= mark) return null;
  if (p.side === 'short' && pick <= mark) return null;
  return pick;
}

/** Liquidation map for one market: estimated position value by liquidation price, longs below the mark, shorts above.
 *  Levels are estimates, not a forecast, and only cover the accounts we have scanned. */
export async function getLiqMap(symbol: string, levels = 36, span = 60) {
  const snap = R.snap;
  const m = (await getMarkets()).find((x) => x.symbol === symbol);
  const empty = { ready: !!snap, symbol, mark: m?.mark ?? 0, rows: [] as { price: number; long: number; short: number }[], source: 'none' as const, tracked: 0 };
  if (!snap || !m || !m.mark) return empty;

  type Pt = { liq: number; side: 'long' | 'short'; value: number };
  const pts: Pt[] = [];
  for (const p of snap.positions) {
    if (p.symbol !== symbol || !(p.value > 0)) continue;
    const liq = liqOf(p, m.mark, m.maxLeverage);
    if (liq == null) continue;
    pts.push({ liq, side: p.side, value: p.value });
  }
  let source: 'positions' | 'fills' | 'none' = pts.length ? 'positions' : 'none';

  // Thin markets may have no scanned open positions: fall back to recent liquidation fills.
  if (!pts.length) {
    for (const f of getLiquidations().recent) {
      if (f.symbol !== symbol || !(f.notional > 0) || !(f.price > 0)) continue;
      // A liquidation sell closes a long (level sits below the then-price); a buy closes a short.
      pts.push({ liq: f.price, side: f.side === 'sell' ? 'long' : 'short', value: f.notional });
    }
    if (pts.length) source = 'fills';
  }
  if (!pts.length) return { ...empty, ready: true, source };

  // Always keep the map around the mark (±span). Outliers would squash nearby bars.
  const lo = m.mark * (1 - span / 100);
  const hi = m.mark * (1 + span / 100);
  const use = pts.filter((p) => p.liq >= lo && p.liq <= hi);
  if (!use.length) return { ...empty, ready: true, source: 'none' as const, tracked: 0 };
  const step = (hi - lo) / levels;
  const rows = Array.from({ length: levels }, (_, i) => ({ price: lo + step * (i + 0.5), long: 0, short: 0 }));
  let tracked = 0;
  for (const p of use) {
    const i = Math.max(0, Math.min(levels - 1, Math.floor((p.liq - lo) / step)));
    if (p.side === 'long') rows[i].long += p.value; else rows[i].short += p.value;
    tracked += p.value;
  }
  if (!rows.some((r) => r.long || r.short)) return { ...empty, ready: true, source: 'none' as const };
  return { ready: true, symbol, mark: m.mark, rows: rows.reverse(), source, tracked };
}

const LEV_SIDE = [
  { l: '≤2×', max: 2 },
  { l: '2–5×', max: 5 },
  { l: '5–10×', max: 10 },
  { l: '10–20×', max: 20 },
  { l: '20×+', max: Infinity },
];

/** Account-level view of the scan: who holds the most, who is up the most, how leverage splits by side. */
export function getScanSummary() {
  const snap = R.snap;
  if (!snap) return { ready: false as const, progress: R.progress, target: R.target };
  const open = snap.accts.filter((a) => a.positions > 0);
  const lev = LEV_SIDE.map((b) => ({ bucket: b.l, long: 0, short: 0 }));
  for (const p of snap.positions) {
    const l = Number.isFinite(p.leverage) ? p.leverage : 100;
    const i = LEV_SIDE.findIndex((b) => l <= b.max);
    if (p.side === 'long') lev[i].long += p.value; else lev[i].short += p.value;
  }
  const longOi = open.reduce((s, a) => s + a.long, 0);
  const shortOi = open.reduce((s, a) => s + a.short, 0);
  const universe = snap.accts;
  const inProfit = universe.filter((a) => a.upnl > 0).length;
  const inLoss = universe.filter((a) => a.upnl < 0).length;
  const equity = universe.reduce((s, a) => s + Math.max(0, a.equity), 0);
  return {
    ready: true as const,
    at: snap.at,
    scanned: snap.accounts,
    openAccounts: open.length,
    longOi,
    shortOi,
    longPositions: snap.positions.filter((p) => p.side === 'long').length,
    shortPositions: snap.positions.filter((p) => p.side === 'short').length,
    inProfit,
    inLoss,
    equity,
    lev,
    byExposure: [...open].sort((a, b) => b.exposure - a.exposure).slice(0, 10),
    byUpnl: [...open].sort((a, b) => b.upnl - a.upnl).slice(0, 10),
  };
}
