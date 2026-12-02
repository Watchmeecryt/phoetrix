import { getCandles } from '@/lib/server/phoenix';
import { json, fail } from '@/lib/server/http';
export const dynamic = 'force-dynamic';
export async function GET(req: Request, { params }: { params: Promise<{ symbol: string }> }) {
  const { symbol } = await params;
  const tf = new URL(req.url).searchParams.get('tf');
  const timeframe = tf === '15m' || tf === '1d' ? tf : '1h';
  try { return json(await getCandles(decodeURIComponent(symbol).toUpperCase(), timeframe, timeframe === '1d' ? 120 : timeframe === '15m' ? 192 : 168), 30); } catch (e) { return fail(e); }
}
