import { getFundingHistory } from '@/lib/server/phoenix';
import { json, fail } from '@/lib/server/http';
export const dynamic = 'force-dynamic';
export async function GET(req: Request) {
  const symbols = (new URL(req.url).searchParams.get('symbols') || '').split(',').filter(Boolean).slice(0, 8);
  try {
    const out: Record<string, { t: number; rate: number }[]> = {};
    await Promise.all(symbols.map(async (s) => { out[s] = await getFundingHistory(s).catch(() => []); }));
    return json(out, 300);
  } catch (e) { return fail(e); }
}
