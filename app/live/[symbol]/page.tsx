import { LiveView } from '../LiveView';
export async function generateMetadata({ params }: { params: Promise<{ symbol: string }> }) {
  const { symbol } = await params;
  return { title: `${decodeURIComponent(symbol).toUpperCase()} live` };
}
export default async function Page({ params }: { params: Promise<{ symbol: string }> }) {
  const { symbol } = await params;
  return <LiveView symbol={decodeURIComponent(symbol).toUpperCase()} />;
}
