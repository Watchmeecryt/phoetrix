import { peekCompare } from '@/lib/server/compare';
import { CompareView } from './CompareView';
export const dynamic = 'force-dynamic';
export const metadata = { title: 'Compare exchanges', description: 'Compare Phoenix with Hyperliquid, Lighter and Extended on volume, open interest, liquidity, fees and funding.' };
export default async function Page() {
  const initial = peekCompare('BTC');
  return <CompareView initial={initial} />;
}
