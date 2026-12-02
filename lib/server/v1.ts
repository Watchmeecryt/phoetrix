import 'server-only';
import { createHash } from 'node:crypto';
import { NextResponse } from 'next/server';

/** JSON for the public /api/v1 endpoints: CORS open, cacheable by clients and CDNs, and ETag so repeat calls cost a 304. */
export function v1json(req: Request, data: unknown, maxAge: number) {
  const body = JSON.stringify(data);
  const etag = `"${createHash('sha1').update(body).digest('base64url').slice(0, 20)}"`;
  const headers = {
    'cache-control': `public, max-age=${maxAge}, s-maxage=${maxAge}, stale-while-revalidate=${maxAge * 4}`,
    etag,
    'access-control-allow-origin': '*',
  };
  if (req.headers.get('if-none-match') === etag) return new NextResponse(null, { status: 304, headers });
  return new NextResponse(body, { headers: { ...headers, 'content-type': 'application/json; charset=utf-8' } });
}
export function v1error(message: string, status = 400) {
  return NextResponse.json({ error: message }, { status, headers: { 'access-control-allow-origin': '*', 'cache-control': 'no-store' } });
}
