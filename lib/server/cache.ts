// Tiny in-memory cache with in-flight dedupe and 429 back-off. Lives on globalThis so
// Next.js route handlers and server components share one copy per process.
type Entry = { at: number; ttl: number; value: unknown };
const g = globalThis as unknown as {
  __esCache?: Map<string, Entry>;
  __esInflight?: Map<string, Promise<unknown>>;
  __esBackoff?: { until: number };
  __esStats?: { requests: number; limited: number; lastRetryAfter: number };
};
const store = (g.__esCache ??= new Map());
const inflight = (g.__esInflight ??= new Map());
const backoff = (g.__esBackoff ??= { until: 0 });
export const apiStats = (g.__esStats ??= { requests: 0, limited: 0, lastRetryAfter: 0 });

export const API = (process.env.PHOENIX_API_URL || 'https://perp-api.phoenix.trade').replace(/\/$/, '');

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export async function phoenixGet<T>(path: string, timeoutMs = 20000): Promise<T> {
  for (let attempt = 0; attempt < 3; attempt++) {
    const wait = backoff.until - Date.now();
    if (wait > 0) await sleep(Math.min(wait, 10000));
    apiStats.requests++;
    const res = await fetch(API + path, {
      headers: { 'user-agent': 'emberscope/0.1', accept: 'application/json' },
      cache: 'no-store',
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (res.status === 429) {
      const ra = Number(res.headers.get('retry-after') || '3');
      apiStats.limited++;
      apiStats.lastRetryAfter = ra;
      backoff.until = Date.now() + (Number.isFinite(ra) ? ra : 3) * 1000 + Math.random() * 500;
      continue;
    }
    if (!res.ok) {
      const body = await res.text().catch(() => '');
      const err = new Error(`Phoenix ${res.status} ${path}: ${body.slice(0, 120)}`) as Error & { status?: number };
      err.status = res.status;
      throw err;
    }
    return (await res.json()) as T;
  }
  throw new Error(`Phoenix rate limited: ${path}`);
}

/** Cached getter: returns fresh value within ttl, otherwise refetches (dedupes concurrent calls).
 * On error, serves the last good value if there is one. */
export async function cached<T>(key: string, ttlMs: number, fn: () => Promise<T>): Promise<T> {
  const hit = store.get(key);
  if (hit && Date.now() - hit.at < ttlMs) return hit.value as T;
  const running = inflight.get(key);
  if (running) return running as Promise<T>;
  const p = (async () => {
    try {
      const value = await fn();
      store.set(key, { at: Date.now(), ttl: ttlMs, value });
      return value;
    } catch (e) {
      if (hit) return hit.value as T;
      throw e;
    } finally {
      inflight.delete(key);
    }
  })();
  inflight.set(key, p);
  return p;
}

// Background jobs (volume history, risk scan, liquidation backfill) share one paced lane so
// together they stay around 2 requests a second and leave room for page requests.
const lane = ((globalThis as unknown as { __esLane?: { next: number } }).__esLane ??= { next: 0 });
const BG_GAP_MS = 450;
export async function phoenixBg<T>(path: string, timeoutMs = 20000): Promise<T> {
  const now = Date.now();
  const slot = Math.max(now, lane.next);
  lane.next = slot + BG_GAP_MS;
  if (slot > now) await sleep(slot - now);
  return phoenixGet<T>(path, timeoutMs);
}
