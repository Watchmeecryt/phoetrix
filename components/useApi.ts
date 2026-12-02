'use client';
import { useEffect, useRef, useState } from 'react';

/** Fetch one of our own /api endpoints, optionally re-polling while the tab is visible. */
/** `fetcher` replaces the plain fetch (url then only keys the request). */
export function useApi<T>(url: string | null, opts: { initial?: T; every?: number; fetcher?: () => Promise<T> } = {}) {
  const [data, setData] = useState<T | undefined>(opts.initial);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(!opts.initial && !!url);
  const first = useRef(true);
  const [tick, setTick] = useState(0);
  const [updatedAt, setUpdatedAt] = useState<number | null>(opts.initial ? Date.now() : null);
  useEffect(() => {
    if (!url) return;
    let alive = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const run = async () => {
      if (document.visibilityState === 'visible' || first.current) {
        try {
          if (opts.fetcher) {
            const j = await opts.fetcher();
            if (!alive) return;
            setData(j);
            setError(null);
            setUpdatedAt(Date.now());
            return;
          }
          const r = await fetch(url);
          const j = await r.json();
          if (!alive) return;
          if (!r.ok) setError(j?.error || 'Could not load this data.');
          else {
            setData(j);
            setError(null);
            setUpdatedAt(Date.now());
          }
        } catch (e) {
          if (alive) setError(opts.fetcher && e instanceof Error ? e.message : 'Could not reach the server.');
        } finally {
          if (alive) setLoading(false);
          first.current = false;
        }
      }
      if (alive && opts.every) timer = setTimeout(run, opts.every);
    };
    if (opts.initial && first.current && tick === 0) {
      first.current = false;
      if (opts.every) timer = setTimeout(run, opts.every);
    } else {
      setLoading(true);
      run();
    }
    return () => {
      alive = false;
      if (timer) clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [url, opts.every, tick]);
  return { data, error, loading, updatedAt, reload: () => { first.current = true; setTick((x) => x + 1); } };
}
