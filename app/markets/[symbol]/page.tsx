import { MarketDetail } from './MarketDetail';
export async function generateMetadata({ params }: { params: Promise<{ symbol: string }> }) {
  const { symbol } = await params;
  return { title: `${decodeURIComponent(symbol).toUpperCase()} market` };
}
export default async function Page({ params }: { params: Promise<{ symbol: string }> }) {
  const { symbol } = await params;
  return <MarketDetail symbol={decodeURIComponent(symbol).toUpperCase()} />;
}
