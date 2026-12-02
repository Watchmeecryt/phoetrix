import { getHome } from '@/lib/server/home';
import { json, fail } from '@/lib/server/http';
export const dynamic = 'force-dynamic';
export async function GET() {
  try { return json(await getHome(), 15); } catch (e) { return fail(e); }
}
