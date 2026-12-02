import { createAvatar } from '@dicebear/core';
import { bottts } from '@dicebear/collection';

// Deterministic robot avatar per wallet, generated on the server (DiceBear "bottts").
const memo = new Map<string, string>();
export async function GET(_req: Request, { params }: { params: Promise<{ seed: string }> }) {
  const { seed } = await params;
  const key = seed.slice(0, 64);
  let svg = memo.get(key);
  if (!svg) {
    svg = createAvatar(bottts, { seed: key, size: 64, radius: 50, backgroundType: ['gradientLinear'], backgroundColor: ['ff7a1a', 'ffb347', '60a5fa', '22c55e', 'a78bfa', 'f472b6', '2dd4bf'] }).toString();
    if (memo.size > 5000) memo.clear();
    memo.set(key, svg);
  }
  return new Response(svg, { headers: { 'content-type': 'image/svg+xml', 'cache-control': 'public, max-age=31536000, immutable' } });
}
