import { getGlobal, getLlama } from '@/lib/server/extra';
import { json, fail } from '@/lib/server/http';
export const dynamic = 'force-dynamic';
export async function GET() {
  try {
    const [g, llama] = await Promise.all([getGlobal(), getLlama()]);
    return json({ ...g, phoenixTvl: llama.tvl, phoenixTvlNow: llama.tvlNow }, 120);
  } catch (e) { return fail(e); }
}
