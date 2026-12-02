import { getExchangeStats, getLlama } from '@/lib/server/extra';
import { json, fail } from '@/lib/server/http';
export const dynamic = 'force-dynamic';
export async function GET() {
  try {
    const [stats, llama] = await Promise.all([getExchangeStats(), getLlama()]);
    return json({ stats, llama }, 120);
  } catch (e) { return fail(e); }
}
