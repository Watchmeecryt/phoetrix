import { getMarkets } from '@/lib/server/phoenix';
import { MarketsView } from './MarketsView';
export const dynamic = 'force-dynamic';
export const metadata = { title: 'Markets' };
export default async function Page() {
  const initial = await getMarkets().catch(() => undefined);
  return <MarketsView initial={initial} />;
}
