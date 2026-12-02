import 'server-only';
import { peek, writeCache } from './cache';

export type TvlPt = { t: number; v: number };

/** Official Ember USDC vault PDA (seeds: [phoenix program id, "vault"]). */
const VAULT = 'FKcEb4TdPDTRuMnQDpSEPQBcrm15S73xiUD6Qf8ZLUkq';
const VAULT_OWNER = '6ur7v6AXNpnHeEb6xuk7PyezvZ1i5GrgYyWZkNCpzbRz';
const USDC = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v';
/** Walk at least as far as the first Phoenix perps trading day. */
const FLOOR = Date.UTC(2025, 10, 1);
const HIST_KEY = 'llama-tvl-hist';
const CURSOR_KEY = 'llama-tvl-cursor';
const TTL = 400 * 86_400_000;
const RPC = () => process.env.SOLANA_RPC_URL || 'https://api.mainnet-beta.solana.com';

type Cursor = { before: string | null; done: boolean; scanned: number };
type DayMap = Record<string, TvlPt>;

const dayKey = (t: number) => new Date(t).toISOString().slice(0, 10);

function loadHist(): DayMap {
  const rows = peek<TvlPt[]>(HIST_KEY)?.value ?? [];
  const m: DayMap = {};
  for (const p of rows) m[dayKey(p.t)] = p;
  return m;
}

function saveHist(map: DayMap) {
  const rows = Object.values(map).sort((a, b) => a.t - b.t);
  writeCache(HIST_KEY, TTL, rows);
}

function loadCursor(): Cursor {
  return peek<Cursor>(CURSOR_KEY)?.value ?? { before: null, done: false, scanned: 0 };
}

function saveCursor(c: Cursor) {
  writeCache(CURSOR_KEY, TTL, c);
}

/** Merge official DefiLlama points (preferred on overlap) with the persisted vault backfill. */
export function mergeVaultTvl(official: TvlPt[]): TvlPt[] {
  const map: DayMap = { ...loadHist() };
  for (const p of official) map[dayKey(p.t)] = p;
  return Object.values(map).sort((a, b) => a.t - b.t);
}

let running = false;
let retryAt = 0;

/** Resume the vault-history walk in the background; never block the caller. */
export function scheduleTvlBackfill() {
  if (running) return;
  if (Date.now() < retryAt) return;
  const cur = loadCursor();
  if (cur.done) return;
  running = true;
  void walk().finally(() => { running = false; });
}

async function rpc<T>(method: string, params: unknown[], timeoutMs = 20000): Promise<T> {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(RPC(), {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'user-agent': 'phoetrix/0.2' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
      cache: 'no-store',
      signal: ctrl.signal,
    });
    if (res.status === 429) throw Object.assign(new Error('rpc 429'), { code: 429 });
    if (!res.ok) throw new Error(`rpc ${res.status}`);
    const j = (await res.json()) as { result: T; error?: { message: string; code?: number } };
    if (j.error) throw Object.assign(new Error(j.error.message), { code: j.error.code });
    return j.result;
  } finally {
    clearTimeout(t);
  }
}

async function withRetry<T>(fn: () => Promise<T>, tries = 3): Promise<T> {
  let last: unknown;
  for (let i = 0; i < tries; i++) {
    try { return await fn(); }
    catch (e: unknown) {
      last = e;
      const code = (e as { code?: number }).code;
      if (code === 429 || (e instanceof Error && /429/.test(e.message))) throw e;
      await new Promise((r) => setTimeout(r, 400 * (i + 1)));
    }
  }
  throw last;
}

type Sig = { signature: string; blockTime: number | null; err: unknown };
type Tok = { mint?: string; owner?: string; uiTokenAmount?: { uiAmount?: number | null; uiAmountString?: string; amount?: string; decimals?: number } };

function vaultUsd(post: Tok[] | undefined): number | null {
  for (const b of post ?? []) {
    if (b.mint !== USDC || b.owner !== VAULT_OWNER) continue;
    const n = b.uiTokenAmount?.uiAmount;
    if (typeof n === 'number' && Number.isFinite(n)) return n;
    const s = b.uiTokenAmount?.uiAmountString;
    if (s != null && s !== '') {
      const v = Number(s);
      if (Number.isFinite(v)) return v;
    }
  }
  return null;
}

async function balanceFromSig(sig: string): Promise<number | null> {
  const tx = await withRetry(() => rpc<{ meta?: { postTokenBalances?: Tok[]; err?: unknown } } | null>(
    'getTransaction',
    [sig, { encoding: 'jsonParsed', maxSupportedTransactionVersion: 1, commitment: 'confirmed' }],
    25000,
  ));
  if (!tx?.meta || tx.meta.err) return null;
  return vaultUsd(tx.meta.postTokenBalances);
}

async function walk() {
  const hist = loadHist();
  const cur = loadCursor();
  let before = cur.before;
  let scanned = cur.scanned;
  const pendingDays = new Set<string>();
  const sigByDay: Record<string, string[]> = {};

  for (let page = 0; page < 30; page++) {
    let sigs: Sig[];
    try {
      sigs = await withRetry(() => rpc<Sig[]>('getSignaturesForAddress', [VAULT, { limit: 1000, ...(before ? { before } : {}) }]));
    } catch (e: unknown) {
      if ((e as { code?: number }).code === 429 || (e instanceof Error && /429/.test(e.message))) {
        retryAt = Date.now() + 60_000; setTimeout(() => scheduleTvlBackfill(), 61_000);
        saveHist(hist);
        saveCursor({ before, done: false, scanned });
        return;
      }
      retryAt = Date.now() + 20_000; setTimeout(() => scheduleTvlBackfill(), 21_000);
      saveHist(hist);
      saveCursor({ before, done: false, scanned });
      return;
    }
    if (!sigs.length) {
      saveHist(hist);
      saveCursor({ before, done: true, scanned });
      return;
    }
    scanned += sigs.length;
    let reachedFloor = false;
    for (const s of sigs) {
      if (!s.blockTime) continue;
      const t = s.blockTime * 1000;
      if (t < FLOOR) { reachedFloor = true; break; }
      const d = dayKey(t);
      if (hist[d]) continue;
      const list = sigByDay[d] ??= [];
      if (list.length >= 6) continue;
      list.push(s.signature);
      pendingDays.add(d);
    }
    before = sigs[sigs.length - 1].signature;
    saveCursor({ before, done: false, scanned });

    // Resolve a balance for each newly seen day (latest tx first, then older fallbacks).
    for (const d of [...pendingDays]) {
      if (hist[d]) { pendingDays.delete(d); continue; }
      const cands = sigByDay[d] ?? [];
      for (const sig of cands) {
        try {
          const v = await balanceFromSig(sig);
          if (v != null) {
            // Stamp at UTC noon so the point sits cleanly on that day.
            const [y, mo, da] = d.split('-').map(Number);
            hist[d] = { t: Date.UTC(y, mo - 1, da, 12, 0, 0), v };
            pendingDays.delete(d);
            break;
          }
        } catch (e: unknown) {
          if ((e as { code?: number }).code === 429 || (e instanceof Error && /429/.test(e.message))) {
            retryAt = Date.now() + 60_000; setTimeout(() => scheduleTvlBackfill(), 61_000);
            saveHist(hist);
            saveCursor({ before, done: false, scanned });
            return;
          }
        }
        await new Promise((r) => setTimeout(r, 120));
      }
    }
    saveHist(hist);
    if (reachedFloor) {
      saveCursor({ before, done: true, scanned });
      return;
    }
    await new Promise((r) => setTimeout(r, 180));
  }
  // More pages remain; the next kick (or this same in-process loop) continues.
  if (!loadCursor().done) {
    running = false;
    setTimeout(() => scheduleTvlBackfill(), 400);
  }
}
