import { getAnalytics } from '@/lib/server/extra';
import { json, fail } from '@/lib/server/http';
export const dynamic = 'force-dynamic';
export async function GET() {
  try { return json(await getAnalytics(), 60); } catch (e) { return fail(e); }
}
