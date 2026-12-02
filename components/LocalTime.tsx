'use client';
import { useEffect, useState } from 'react';

/** A time shown in the viewer's own timezone (rendered after mount so server and browser agree). */
export function LocalTime({ t, withDate = true, seconds = false }: { t: number | string | null | undefined; withDate?: boolean; seconds?: boolean }) {
  const [s, setS] = useState('');
  useEffect(() => {
    if (t == null) { setS(''); return; }
    const d = new Date(t);
    setS(d.toLocaleString(undefined, { ...(withDate ? { day: 'numeric', month: 'short' } : {}), hour: '2-digit', minute: '2-digit', ...(seconds ? { second: '2-digit' } : {}) }));
  }, [t, withDate, seconds]);
  return <time dateTime={t != null ? new Date(t).toISOString() : undefined} suppressHydrationWarning>{s || '—'}</time>;
}
