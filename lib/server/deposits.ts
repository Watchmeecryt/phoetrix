import 'server-only';
import { existsSync, readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { cached, dropCache, phoenixBg } from './cache';
import { loadLeadersPublic } from './phoenix';
import { readJson, writeJson } from './store';

/**
 * Deposits index: every leaderboard account's deposits and withdrawals, from Phoenix's public
 * per-trader collateral history (/v1/trader/{authority}/collateral-history-v2). Internal transfers
 * between an account's own subaccounts are ignored. Kept on the server volume and updated in small
 * background batches; a one-off backfill can be shipped as a seed file (data-seed/deposits-seed.json.gz).
 */
type Acc = { e: [number, number][]; m: string[]; s: number; u?: number }; // events [unix sec, +deposit / -withdrawal USD], active months, newest slot
type Index = { accounts: Record<string, Acc>; total?: number; updatedAt?: number; seededAt?: number };
const FILE = 'deposits-index.json';
const SEED = `${process.cwd()}/data-seed/deposits-seed.json.gz`;
const g = globalThis as unknown as { __ptDep?: Index; __ptDepBusy?: boolean };

function load(): Index {
  if (g.__ptDep) return g.__ptDep;
  const idx = readJson<Index>(FILE, { accounts: {} });
  try {
    if (existsSync(SEED)) {
      const seed = JSON.parse(gunzipSync(readFileSync(SEED)).toString('utf8')) as Index;
      if ((seed.updatedAt ?? 0) > (idx.seededAt ?? 0)) {
        for (const [u, a] of Object.entries(seed.accounts)) {
          const cur = idx.accounts[u];
          if (!cur || cur.s < a.s) idx.accounts[u] = a;
        }
        idx.seededAt = seed.updatedAt;
        idx.total = Math.max(idx.total ?? 0, seed.total ?? 0);
        writeJson(FILE, idx);
      }
    }
  } catch (e) { console.error('[deposits] seed', e instanceof Error ? e.message : e); }
  return (g.__ptDep = idx);
}

type Row = { slot: number | string; timestamp: string; category: string; symbol?: string; amount: number; valueUsd: number | null };
function toEvents(rows: Row[], since: number) {
  const ev: [number, number][] = []; const months = new Set<string>(); let s = since; let unpriced = 0;
  for (const r of rows) {
    const slot = Number(r.slot);
    if (slot <= since) continue;
    s = Math.max(s, slot);
    months.add(r.timestamp.slice(0, 7));
    if (r.category !== 'deposit' && r.category !== 'withdrawal') continue;
    let v = r.valueUsd;
    if (v == null) { if (r.symbol === 'USDC') v = r.amount / 1e6; else { unpriced++; continue; } }
    const a = Math.abs(Number(v));
    ev.push([Math.floor(Date.parse(r.timestamp) / 1000), Math.round((r.category === 'deposit' ? a : -a) * 100) / 100]);
  }
  return { ev, months, s, unpriced };
}

/** Refresh a small batch: unindexed accounts first, then the most recently active ones. */
export async function updateDeposits(batch = 120) {
  if (g.__ptDepBusy) return;
  g.__ptDepBusy = true;
  try {
    const idx = load();
    const { entries } = await loadLeadersPublic();
    idx.total = entries.length;
    const missing = entries.filter((e) => !idx.accounts[e.user]).sort((a, b) => b.vol.all - a.vol.all).map((e) => e.user);
    const active = entries.filter((e) => idx.accounts[e.user] && e.vol['1d'] > 0).map((e) => e.user);
    const g2 = globalThis as unknown as { __ptDepRot?: number };
    const rot = (g2.__ptDepRot ??= 0);
    const fresh = active.length ? [...active.slice(rot % active.length), ...active.slice(0, rot % active.length)] : [];
    const pick = [...missing.slice(0, Math.ceil(batch / 2)), ...fresh].slice(0, batch);
    g2.__ptDepRot = rot + Math.max(0, pick.length - Math.min(missing.length, Math.ceil(batch / 2)));
    let changed = 0;
    for (const u of pick) {
      const cur = idx.accounts[u];
      try {
        let cursor: string | null = null; const all: Row[] = [];
        for (let page = 0; page < 20; page++) {
          const d: { data?: Row[]; hasMore?: boolean; nextCursor?: string } | null = await phoenixBg<{ data?: Row[]; hasMore?: boolean; nextCursor?: string }>(
            `/v1/trader/${u}/collateral-history-v2?limit=${cur ? 100 : 1000}${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`, 20000, 3).catch((e) => { if ((e as { status?: number }).status === 404) return null; throw e; });
          const rows = d?.data ?? [];
          all.push(...rows);
          // Newest first: stop once we reach events already indexed.
          if (!d?.hasMore || !d.nextCursor || (cur && rows.some((r) => Number(r.slot) <= cur.s))) break;
          cursor = d.nextCursor;
        }
        const { ev, months, s, unpriced } = toEvents(all, cur?.s ?? 0);
        const next: Acc = cur ? { e: [...cur.e, ...ev].sort((a, b) => a[0] - b[0]), m: [...new Set([...cur.m, ...months])].sort(), s, u: (cur.u ?? 0) + unpriced } : { e: ev.sort((a, b) => a[0] - b[0]), m: [...months].sort(), s, u: unpriced };
        idx.accounts[u] = next;
        changed++;
      } catch { /* next round retries */ }
    }
    idx.updatedAt = Math.floor(Date.now() / 1000);
    if (changed) { writeJson(FILE, idx); dropCache('deposits:agg'); }
  } finally { g.__ptDepBusy = false; }
}

const mk = (sec: number) => new Date(sec * 1000).toISOString().slice(0, 7);
function monthsBetween(a: string, b: string) {
  const out: string[] = []; let [y, m] = a.split('-').map(Number);
  const [by, bm] = b.split('-').map(Number);
  while (y < by || (y === by && m <= bm)) { out.push(`${y}-${String(m).padStart(2, '0')}`); m++; if (m > 12) { m = 1; y++; } }
  return out;
}

export async function getDeposits() {
  return cached('deposits:agg', 10 * 60_000, async () => {
    const idx = load();
    const accs = Object.values(idx.accounts);
    const first = new Map<Acc, string>();
    let minM = '9999-99';
    for (const a of accs) { const d = a.e.find((x) => x[1] > 0); if (d) { const m = mk(d[0]); first.set(a, m); if (m < minM) minM = m; } }
    const nowM = new Date().toISOString().slice(0, 7);
    const months = minM === '9999-99' ? [] : monthsBetween(minM, nowM);
    const M = new Map(months.map((m) => [m, { month: m, deposits: 0, withdrawals: 0, netNew: 0, netReturning: 0, firstFunded: 0, depositors: 0, withdrawers: 0 }]));
    const DAY = 86400; const today = Math.floor(Date.now() / 1000 / DAY) * DAY;
    const daily = new Map<number, { deposits: number; withdrawals: number }>();
    for (let i = 59; i >= 0; i--) daily.set(today - i * DAY, { deposits: 0, withdrawals: 0 });
    for (const a of accs) {
      const fm = first.get(a);
      if (fm) M.get(fm)!.firstFunded++;
      const dep = new Set<string>(); const wd = new Set<string>();
      for (const [t, v] of a.e) {
        const m = M.get(mk(t)); if (!m) continue;
        if (v > 0) { m.deposits += v; dep.add(m.month); } else { m.withdrawals += -v; wd.add(m.month); }
        if (fm === m.month) m.netNew += v; else m.netReturning += v;
        const day = daily.get(Math.floor(t / DAY) * DAY);
        if (day) { if (v > 0) day.deposits += v; else day.withdrawals += -v; }
      }
      for (const m of dep) M.get(m)!.depositors++;
      for (const m of wd) M.get(m)!.withdrawers++;
    }
    // Retention: of accounts first funded in a month, the share with any collateral movement k months later.
    const cohorts = months.map((cm, ci) => {
      const members = accs.filter((a) => first.get(a) === cm);
      const later = months.slice(ci).map((m) => (members.length ? (members.filter((a) => a.m.includes(m)).length / members.length) * 100 : 0));
      return { month: cm, accounts: members.length, active: later };
    }).filter((c) => c.accounts > 0);
    const dailyRows = [...daily.entries()].map(([t, v]) => ({ t: t * 1000, ...v, net: v.deposits - v.withdrawals }));
    const last30 = dailyRows.slice(-30);
    return {
      indexed: accs.length,
      total: idx.total ?? accs.length,
      updatedAt: idx.updatedAt ? idx.updatedAt * 1000 : null,
      months: [...M.values()].map((m) => ({ ...m, net: m.deposits - m.withdrawals })),
      cohorts,
      daily: dailyRows,
      last30: { deposits: last30.reduce((s, d) => s + d.deposits, 0), withdrawals: last30.reduce((s, d) => s + d.withdrawals, 0), net: last30.reduce((s, d) => s + d.net, 0) },
      unpriced: accs.reduce((s, a) => s + (a.u ?? 0), 0),
    };
  });
}
