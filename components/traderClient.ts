'use client';
import { buildTrader, traderPaths, type TraderCtx, type TraderRaw } from '@/lib/traderBuild';
import type { Trader } from './TraderParts';
import { useApi } from './useApi';

const PHX = (process.env.NEXT_PUBLIC_PHOENIX_API_URL || 'https://perp-api.phoenix.trade').replace(/\/$/, '');

class HttpError extends Error { constructor(public status: number) { super(`Phoenix ${status}`); } }
async function phx<T>(path: string): Promise<T> {
  const r = await fetch(PHX + path, { cache: 'no-store' });
  if (!r.ok) throw new HttpError(r.status);
  return r.json();
}

/** Wallet view: the server's cache if it has it, otherwise straight from Phoenix in the browser
 * (the visitor's own rate budget, all requests in parallel), with the server as a last resort. */
export async function loadTrader(address: string, res: string): Promise<Trader> {
  const hit = await fetch(`/api/trader/${address}?res=${res}&cached=1`).then((r) => (r.status === 200 ? r.json() : null)).catch(() => null);
  if (hit) return hit as Trader;
  try {
    const P = traderPaths(address, res);
    const missing: string[] = [];
    const safe = <T,>(name: string, p: Promise<T>) => p.catch(() => { missing.push(name); return null; });
    const [state, pnl, trades, funding, liqs, totals, closed, ctx] = await Promise.all([
      phx<TraderRaw['state']>(P.state).catch((e) => { if (e instanceof HttpError && e.status === 404) return null; throw e; }),
      safe('pnl', phx<TraderRaw['pnl']>(P.pnl)),
      safe('trades', phx<TraderRaw['trades']>(P.trades)),
      safe('funding', phx<TraderRaw['funding']>(P.funding)),
      safe('liquidations', phx<TraderRaw['liqs']>(P.liquidations)),
      safe('totals', phx<TraderRaw['totals']>(P.totals)),
      safe('history', phx<TraderRaw['closed']>(P.history)),
      fetch(`/api/trader-ctx/${address}`).then((r) => r.json() as Promise<TraderCtx>),
    ]);
    // Too many holes (e.g. the browser hit Phoenix's rate limit): let the server do it instead.
    if (missing.length > 2) throw new Error('partial');
    return buildTrader(address, res, { state, pnl, trades, funding, liqs, totals, closed }, ctx, missing) as Trader;
  } catch {
    const r = await fetch(`/api/trader/${address}?res=${res}`);
    const j = await r.json();
    if (!r.ok) throw new Error(j?.error || 'Could not load this wallet.');
    return j as Trader;
  }
}

export function useTrader(address: string | null, res: string, every?: number) {
  return useApi<Trader>(address ? `trader:${address}:${res}` : null, { every, fetcher: address ? () => loadTrader(address, res) : undefined });
}
