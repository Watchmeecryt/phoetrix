import { TraderView } from './TraderView';
export async function generateMetadata({ params }: { params: Promise<{ address: string }> }) {
  const { address } = await params;
  return { title: `Trader ${address.slice(0, 4)}…${address.slice(-4)}` };
}
export default async function Page({ params }: { params: Promise<{ address: string }> }) {
  const { address } = await params;
  return <TraderView address={address} />;
}
