import { getDeposits } from '@/lib/server/deposits';
import { json, fail } from '@/lib/server/http';
export const dynamic = 'force-dynamic';
export async function GET() { try { return json(await getDeposits(), 120); } catch (e) { return fail(e); } }
