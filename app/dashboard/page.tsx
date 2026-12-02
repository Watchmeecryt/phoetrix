import { OverviewView } from '../OverviewView';
export const dynamic = 'force-dynamic';
export const metadata = { title: 'Overview', description: 'Volume, open interest, fees, traders, flows and risk across every Phoenix perp market.' };
export default function Page() {
  return <OverviewView />;
}
