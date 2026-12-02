import { NextResponse } from 'next/server';
export function json(data: unknown, maxAge = 5) {
  return NextResponse.json(data, { headers: { 'cache-control': `public, max-age=${maxAge}, stale-while-revalidate=${maxAge * 4}` } });
}
export function fail(e: unknown, status = 502) {
  if (status >= 500) console.error('[api]', e instanceof Error ? e.stack : e);
  return NextResponse.json({ error: e instanceof Error ? e.message.slice(0, 160) : 'Something went wrong' }, { status });
}
