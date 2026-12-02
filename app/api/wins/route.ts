import { getWins } from '@/lib/server/board';
import { json, fail } from '@/lib/server/http';
export const dynamic = 'force-dynamic';
export async function GET() { try { return json(await getWins(), 30); } catch (e) { return fail(e); } }
