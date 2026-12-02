import { MarketsView } from '../markets/MarketsView';
export const metadata = { title: 'Stocks & commodities' };
export default function Page() {
  return <MarketsView scope="rwa" />;
}
