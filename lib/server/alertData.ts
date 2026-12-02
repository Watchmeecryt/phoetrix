import 'server-only';
import { getMarkets } from './phoenix';
import { readJson, writeJson } from './store';

/* A small rolling record of Phoenix open interest and price per market, sampled every couple of
 * minutes. It lets the "open interest jump" alert compare against an hour ago. It is kept on the
 * volume so a restart does not lose the hour. */
export type Sample = { t: number; mark: number; oi: number };
const FILE = 'alert-samples.json';
const KEEP_MS = 80 * 60_000;
const g = globalThis as unknown as { __ptSamples?: Map<string, Sample[]>; __ptSamplesSaved?: number };
const store = () => (g.__ptSamples ??= new Map(Object.entries(readJson<Record<string, Sample[]>>(FILE, {}))));

export async function sampleMarkets() {
  const m = store();
  const now = Date.now();
  for (const r of await getMarkets()) {
    if (!(r.oiUsd > 0) && !(r.mark > 0)) continue;
    const a = (m.get(r.symbol) ?? []).filter((s) => now - s.t < KEEP_MS);
    a.push({ t: now, mark: r.mark, oi: r.oiUsd });
    m.set(r.symbol, a);
  }
  if (now - (g.__ptSamplesSaved ?? 0) > 10 * 60_000) {
    g.__ptSamplesSaved = now;
    writeJson(FILE, Object.fromEntries(m));
  }
}

export function samples(symbol: string): Sample[] {
  return store().get(symbol) ?? [];
}

/** Open interest now against about an hour ago. `minutes` says how far back the older point really is. */
export function oiHour(symbol: string) {
  const a = samples(symbol);
  if (a.length < 2) return null;
  const now = a[a.length - 1];
  const target = now.t - 60 * 60_000;
  let from = a[0];
  for (const s of a) if (Math.abs(s.t - target) < Math.abs(from.t - target)) from = s;
  const minutes = Math.round((now.t - from.t) / 60_000);
  if (!(from.oi > 0) || minutes < 5) return null;
  return { from, now, minutes, pct: ((now.oi - from.oi) / from.oi) * 100 };
}
