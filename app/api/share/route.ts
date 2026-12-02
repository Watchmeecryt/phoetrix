import { getShareHistory } from '@/lib/server/shareHistory';
import { json, fail } from '@/lib/server/http';
export const dynamic = 'force-dynamic';
export async function GET() { try { return json(await getShareHistory(), 60); } catch (e) { return fail(e); } }
