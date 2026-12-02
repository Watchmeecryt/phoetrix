import { Suspense } from 'react';
import { getMarkets } from '@/lib/server/phoenix';
import { FundingView } from './FundingView';
export const dynamic = 'force-dynamic';
export const metadata = { title: 'Funding' };
export default async function Page() {
  const initial = await getMarkets().catch(() => undefined);
  return <Suspense><FundingView initial={initial} /></Suspense>;
}
