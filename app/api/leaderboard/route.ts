import { getLeaderboard } from '@/lib/server/phoenix';
import { json, fail } from '@/lib/server/http';
import type { Window } from '@/lib/types';
export const dynamic = 'force-dynamic';
export async function GET(req: Request) {
  const sp = new URL(req.url).searchParams;
  const w = sp.get('window');
  const window: Window = w === '1d' || w === '30d' || w === 'all' ? w : '7d';
  const s = sp.get('sort');
  const sort = s === 'roi' || s === 'vol' ? s : 'pnl';
  const page = Math.max(1, Number(sp.get('page')) || 1);
  const q = (sp.get('q') || '').trim() || undefined;
  try { return json(await getLeaderboard({ window, sort, page, size: 8, q }), 30); } catch (e) { return fail(e); }
}
