import { Landing } from '@/components/Landing';
import { getHome } from '@/lib/server/home';

export const dynamic = 'force-dynamic';
export const metadata = {
  title: { absolute: 'Phoetrix · Phoenix perps analytics' },
  description: 'Live Phoenix perps analytics on Solana: volume, open interest, funding, risk and traders.',
};

export default async function Page() {
  const initial = await getHome();
  return <Landing initial={initial} />;
}
