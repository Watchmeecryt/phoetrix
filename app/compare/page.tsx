import { peekCompare, peekCompareAll } from '@/lib/server/compare';
import { CompareView } from './CompareView';
export const dynamic = 'force-dynamic';
export const metadata = { title: 'Compare exchanges', description: 'Compare Phoenix with other on-chain perp venues and centralized exchanges: rank by open interest, volume and funding, funding leaderboard and spread, liquidity and fees.' };
export default async function Page({ searchParams }: { searchParams: Promise<{ symbol?: string }> }) {
  const q = (await searchParams).symbol;
  const symbolParam = q && /^[A-Za-z0-9._:-]{1,24}$/.test(q) ? q : undefined;
  const initialScope = symbolParam ? 'token' as const : 'all' as const;
  const initial = initialScope === 'all' ? peekCompareAll() : peekCompare(symbolParam || 'BTC');
  return <CompareView initial={initial} symbolParam={symbolParam} initialScope={initialScope} />;
}
