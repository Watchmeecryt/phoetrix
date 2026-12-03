// Request scheduler + stale-while-revalidate cache with disk persistence. Everything lives on
// globalThis so route handlers, server components and boot jobs share one copy per process.
import { AsyncLocalStorage } from 'node:async_hooks';

type Entry = { at: number; ttl: number; value: unknown };
type Job = { path: string; timeoutMs: number; bg: boolean; prio: number; attempt: number; resolve: (v: unknown) => void; reject: (e: unknown) => void };
const g = globalThis as unknown as {
  __ptCache?: Map<string, Entry>;
  __ptInflight?: Map<string, Promise<unknown>>;
  __ptReq?: Map<string, Promise<unknown>>;
  __ptStats?: { requests: number; limited: number; lastRetryAfter: number; hi: number; lo: number; maxWaitHi: number };
  __ptSched?: { hi: Job[]; lo: Job[]; running: number; runningLo: number; tokens: number; refillAt: number; pauseHi: number; pauseLo: number; timer: ReturnType<typeof setTimeout> | null };
  __ptBg?: AsyncLocalStorage<number>;
};
const store = (g.__ptCache ??= new Map());
const inflight = (g.__ptInflight ??= new Map());
const reqInflight = (g.__ptReq ??= new Map());
export const apiStats = (g.__ptStats ??= { requests: 0, limited: 0, lastRetryAfter: 0, hi: 0, lo: 0, maxWaitHi: 0 });
const S = (g.__ptSched ??= { hi: [], lo: [], running: 0, runningLo: 0, tokens: 20, refillAt: Date.now(), pauseHi: 0, pauseLo: 0, timer: null });
const bgCtx = (g.__ptBg ??= new AsyncLocalStorage<number>());

export const API = (process.env.PHOENIX_API_URL || 'https://perp-api.phoenix.trade').replace(/\/$/, '');

// Phoenix allows about 40 requests per 20 s per IP (measured: ~2/s sustained, short bursts OK).
// User requests get a reserved burst; background work only spends tokens above that reserve.
const MAX_RUNNING = 16; // parallel requests in flight
const MAX_RUNNING_LO = 2; // background share of those
const RATE = 1.9; // sustained requests per second overall
const BURST = 30;
const LO_RESERVE = 18; // tokens background work must leave for users (a cold Versus pair needs ~14)

/** Background tiers: 1 = feeds a visible panel (risk scan / liquidation map), 2 = keeps hot pages
 * fresh (busiest markets, top wallets, stale refreshes), 3 = bulk history (all markets, volume, backfill). */
export type BgPrio = 1 | 2 | 3;
/** Run fn with every Phoenix request inside it treated as background at the given tier. */
export function runBg<T>(fn: () => Promise<T>, prio: BgPrio = 2): Promise<T> {
  return bgCtx.run(prio, fn);
}
const bgPrio = () => bgCtx.getStore();
const isBg = () => bgPrio() !== undefined;
function enqueueLo(job: Job, front = false) {
  // Keep the background queue ordered by tier; FIFO within a tier.
  let i = front ? S.lo.findIndex((j) => j.prio >= job.prio) : S.lo.findIndex((j) => j.prio > job.prio);
  if (i < 0) i = S.lo.length;
  S.lo.splice(i, 0, job);
}

function refill() {
  const now = Date.now();
  S.tokens = Math.min(BURST, S.tokens + ((now - S.refillAt) / 1000) * RATE);
  S.refillAt = now;
}

function pump() {
  if (S.timer) { clearTimeout(S.timer); S.timer = null; }
  refill();
  const now = Date.now();
  let wait = 0;
  while (S.running < MAX_RUNNING) {
    let job: Job | undefined;
    if (S.hi.length && now >= S.pauseHi && S.tokens >= 1) job = S.hi.shift();
    else if (!S.hi.length && S.lo.length && now >= S.pauseLo && S.runningLo < MAX_RUNNING_LO && S.tokens >= LO_RESERVE) job = S.lo.shift();
    if (!job) {
      if (S.hi.length) wait = now < S.pauseHi ? S.pauseHi - now : Math.ceil(((1 - S.tokens) / RATE) * 1000);
      else if (S.lo.length) wait = now < S.pauseLo ? S.pauseLo - now : S.runningLo >= MAX_RUNNING_LO ? 0 : Math.ceil(((LO_RESERVE - S.tokens) / RATE) * 1000);
      break;
    }
    S.tokens -= 1;
    void exec(job);
  }
  if (wait > 0) S.timer = setTimeout(pump, Math.max(10, wait));
}

async function exec(job: Job) {
  S.running++;
  if (job.bg) S.runningLo++;
  apiStats.requests++;
  if (job.bg) apiStats.lo++; else apiStats.hi++;
  try {
    const res = await fetch(API + job.path, {
      headers: { 'user-agent': 'phoetrix/1.0', accept: 'application/json' },
      cache: 'no-store',
      signal: AbortSignal.timeout(job.timeoutMs),
    });
    if (res.status === 429) {
      const ra = Number(res.headers.get('retry-after') || '1');
      const ms = (Number.isFinite(ra) ? ra : 1) * 1000;
      apiStats.limited++;
      apiStats.lastRetryAfter = ra;
      // Background work backs off for the full window; user requests only pause briefly.
      S.pauseLo = Date.now() + ms + 500;
      S.pauseHi = Math.max(S.pauseHi, Date.now() + ms);
      S.tokens = 0;
      if (job.attempt < 4) { job.attempt++; if (job.bg) enqueueLo(job, true); else S.hi.unshift(job); return; }
      job.reject(new Error(`Phoenix rate limited: ${job.path}`));
      return;
    }
    if (!res.ok) {
      const body = await res.text().catch(() => '');
      const err = new Error(`Phoenix ${res.status} ${job.path}: ${body.slice(0, 120)}`) as Error & { status?: number };
      err.status = res.status;
      if (res.status >= 500 && job.attempt < 2) { job.attempt++; if (job.bg) enqueueLo(job); else S.hi.push(job); return; }
      job.reject(err);
      return;
    }
    job.resolve(await res.json());
  } catch (e) {
    if (job.attempt < 2) { job.attempt++; if (job.bg) enqueueLo(job); else S.hi.push(job); return; }
    job.reject(e);
  } finally {
    S.running--;
    if (job.bg) S.runningLo--;
    pump();
  }
}

/** GET a Phoenix path. User-facing calls jump ahead of background work; identical in-flight
 * requests share one network call. */
export function phoenixGet<T>(path: string, timeoutMs = 20000): Promise<T> {
  const bg = isBg();
  const running = reqInflight.get(path);
  if (running) {
    // A user now wants something queued as background: promote it.
    if (!bg) { const i = S.lo.findIndex((j) => j.path === path); if (i >= 0) { const j = S.lo.splice(i, 1)[0]; j.bg = false; S.hi.push(j); pump(); } }
    return running as Promise<T>;
  }
  const p = new Promise<unknown>((resolve, reject) => {
    const job: Job = { path, timeoutMs, bg, prio: bgPrio() ?? 0, attempt: 0, resolve, reject };
    if (bg) enqueueLo(job); else S.hi.push(job);
    pump();
  }).finally(() => reqInflight.delete(path));
  reqInflight.set(path, p);
  return p as Promise<T>;
}
/** Same as phoenixGet but always background priority (tier 3 unless already inside a tier). */
export function phoenixBg<T>(path: string, timeoutMs = 20000, prio?: BgPrio): Promise<T> {
  return runBg(() => phoenixGet<T>(path, timeoutMs), prio ?? (bgPrio() as BgPrio | undefined) ?? 3);
}

/** Stale-while-revalidate cache: fresh within ttl; after that the last value is served
 * immediately while one refresh runs in the background. Waits only when there is no value
 * at all or it is older than maxStaleMs. On error the last good value is kept. */
export async function cached<T>(key: string, ttlMs: number, fn: () => Promise<T>, maxStaleMs = 6 * 3600_000): Promise<T> {
  const hit = store.get(key);
  const age = hit ? Date.now() - hit.at : Infinity;
  if (hit && age < ttlMs) return hit.value as T;
  let running = inflight.get(key) as Promise<T> | undefined;
  if (!running) {
    const bgRefresh = !!hit && age < maxStaleMs;
    const run = async () => {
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
    };
    running = bgRefresh ? runBg(run, (bgPrio() as BgPrio | undefined) ?? 2) : run();
    inflight.set(key, running);
    running.catch(() => {});
  }
  if (hit && age < maxStaleMs) return hit.value as T;
  return running;
}

/** Write a value into the in-memory cache (used when a background job extends a series). */
export function writeCache(key: string, ttlMs: number, value: unknown) {
  store.set(key, { at: Date.now(), ttl: ttlMs, value });
}

/** Drop a cached key so the next reader recomputes (used when volume history gains markets). */
export function dropCache(key: string) {
  store.delete(key);
}

/** Peek at a cached value without fetching. */
export function peek<T>(key: string): { value: T; at: number } | null {
  const h = store.get(key);
  return h ? { value: h.value as T, at: h.at } : null;
}

/** Fetch a non-Phoenix public JSON URL. Does not use the Phoenix rate lane. */
export async function extGet<T>(url: string, init?: RequestInit, timeoutMs = 20000): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: { 'user-agent': 'phoetrix/1.0', accept: 'application/json', ...(init?.headers ?? {}) },
    cache: 'no-store',
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!res.ok) {
    const body = await res.text().catch(() => '');
    throw new Error(`HTTP ${res.status} ${url}: ${body.slice(0, 120)}`);
  }
  return res.json() as Promise<T>;
}

/* ---------------- Disk persistence: a redeploy serves the last snapshot right away ---------------- */

type Persister = { get: () => unknown; set: (v: unknown) => void };
const persisters = ((globalThis as unknown as { __ptPersist?: Map<string, Persister> }).__ptPersist ??= new Map());
export function registerPersist(name: string, p: Persister) { persisters.set(name, p); }

const PERSIST_KEYS = /^(markets|catalog|stats|candles:|funding:|xstats|llama-|analytics|mvol|tstats|cg-|fng|llama-chains|llama-sol|leaders|lb:|trader-core:|trader-pnl:|trader-act:|book:|vvol:|compare:(?!grouped$))/;
function cacheDir() { return process.env.CACHE_DIR || `${process.cwd()}/data-cache`; }

export async function saveSnapshot() {
  const { mkdir, writeFile, rename } = await import('node:fs/promises');
  const { gzipSync } = await import('node:zlib');
  const dir = cacheDir();
  await mkdir(dir, { recursive: true });
  const entries = [...store.entries()].filter(([k, e]) => PERSIST_KEYS.test(k) && !(e.value instanceof Map));
  const extra: Record<string, unknown> = {};
  for (const [n, p] of persisters) { try { extra[n] = p.get(); } catch {} }
  const buf = gzipSync(Buffer.from(JSON.stringify({ v: 1, at: Date.now(), entries, extra })));
  await writeFile(`${dir}/snapshot.json.gz.tmp`, buf);
  await rename(`${dir}/snapshot.json.gz.tmp`, `${dir}/snapshot.json.gz`);
  return buf.length;
}

export async function loadSnapshot() {
  try {
    const { readFile } = await import('node:fs/promises');
    const { gunzipSync } = await import('node:zlib');
    const raw = JSON.parse(gunzipSync(await readFile(`${cacheDir()}/snapshot.json.gz`)).toString()) as { at: number; entries: [string, Entry][]; extra: Record<string, unknown> };
    if (Date.now() - raw.at > 24 * 3600_000) return 0;
    for (const [k, e] of raw.entries) if (!store.has(k)) store.set(k, e);
    for (const [n, v] of Object.entries(raw.extra ?? {})) { try { persisters.get(n)?.set(v); } catch {} }
    return raw.entries.length;
  } catch {
    return 0;
  }
}

export function startPersistLoop() {
  const gg = globalThis as unknown as { __ptPersistLoop?: boolean };
  if (gg.__ptPersistLoop) return;
  gg.__ptPersistLoop = true;
  setInterval(() => { saveSnapshot().catch(() => {}); }, 90_000).unref?.();
  const onExit = () => { saveSnapshot().catch(() => {}).finally(() => process.exit(0)); };
  process.once('SIGTERM', onExit);
  process.once('SIGINT', onExit);
}
