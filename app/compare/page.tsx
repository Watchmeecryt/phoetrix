import { peekCompare } from '@/lib/server/compare';
import { CompareView } from './CompareView';
export const dynamic = 'force-dynamic';
export const metadata = { title: 'Compare exchanges', description: 'Compare Phoenix with other on-chain perp venues and centralized exchanges: rank by open interest, volume and funding, funding leaderboard and spread, liquidity and fees.' };
export default async function Page() {
  const initial = peekCompare('BTC');
  return <CompareView initial={initial} />;
}
