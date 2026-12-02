import { NextResponse } from 'next/server';
import { AlertError, connect, findConfig, detectChat, limit, remove, saveRules, sendTest, toPublic } from '@/lib/server/alerts';
export const dynamic = 'force-dynamic';

// Every call is a POST with a JSON body, so tokens and keys never appear in a URL. The bot token is only
// ever accepted here; no response contains it.
export async function POST(req: Request, ctx: { params: Promise<{ action: string }> }) {
  const { action } = await ctx.params;
  const ip = (req.headers.get('x-forwarded-for') || 'local').split(',')[0].trim();
  try {
    const b = (await req.json().catch(() => ({}))) as Record<string, unknown>;
    const id = String(b.id ?? ''), key = String(b.key ?? '');
    let out: unknown;
    switch (action) {
      case 'connect': limit(ip, 'connect', 8, 10 * 60_000); out = await connect(String(b.token ?? '')); break;
      case 'detect': limit(ip, 'detect', 60, 60_000); out = { config: await detectChat(id, key) }; break;
      case 'save': limit(ip, 'save', 30, 60_000); out = { config: await saveRules(id, key, { active: !!b.active, rules: Array.isArray(b.rules) ? b.rules : [] }) }; break;
      case 'test': limit(ip, 'test', 6, 5 * 60_000); await sendTest(id, key, typeof b.ruleId === 'string' ? b.ruleId : undefined); out = { ok: true }; break;
      case 'state': limit(ip, 'state', 60, 60_000); out = { config: toPublic(findConfig(id, key)) }; break;
      case 'remove': limit(ip, 'remove', 10, 60_000); await remove(id, key); out = { ok: true }; break;
      default: return NextResponse.json({ error: 'Unknown action' }, { status: 404 });
    }
    return NextResponse.json(out, { headers: { 'cache-control': 'no-store' } });
  } catch (e) {
    const status = e instanceof AlertError ? e.status : 500;
    return NextResponse.json({ error: e instanceof AlertError ? e.message : 'Something went wrong' }, { status, headers: { 'cache-control': 'no-store' } });
  }
}
