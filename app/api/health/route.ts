import { NextResponse } from 'next/server';
import { hubConnected, hubKinds } from '@/lib/server/hub';
export const dynamic = 'force-dynamic';
export function GET() {
  return NextResponse.json({ ok: true, stream: hubConnected(), fillKinds: hubKinds() });
}
