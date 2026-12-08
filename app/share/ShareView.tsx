'use client';
import { useMemo, useState } from 'react';
import { TSChart } from '@/components/Chart';
import { Chips, Kpi, Panel, Seg, Skeleton } from '@/components/ui';
import { LocalTime } from '@/components/LocalTime';
import { useApi } from '@/components/useApi';
import { fmtSharePct, sharePctTickDecimals, usd } from '@/lib/fmt';
import type { ShareHistory } from '@/lib/boardTypes';
import { VENUE_COUNT } from '@/lib/venues';
import { VenueSharePanels } from '@/components/GrowthPanels';

const fmtT = (t: number) => new Date(t).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
const fmtD = (t: number) => new Date(t).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });

export function ShareView() {
  const { data, error } = useApi<ShareHistory>('/api/share', { every: 120000, retry: true });
  const [metric, setMetric] = useState<'oi' | 'volume'>('oi');
  const [picked, setPicked] = useState<string[]>(['Total']);

  const series = useMemo(() => {
    if (!data) return { rows: [] as Record<string, number>[], keys: [] as string[] };
    const keys = picked.length ? picked : ['Total'];
    const rows = data.points.map((p) => {
      const r: Record<string, number> = { t: p.t };
      for (const k of keys) {
        const v = k === 'Total' ? p[metric] : p.markets[k]?.[metric];
        if (v != null) r[k] = v;
      }
      return r;
    });
    return { rows, keys };
  }, [data, metric, picked]);

  const last = data?.points[data.points.length - 1];
  const nextAt = last && data ? last.t + data.everyMs : null;
  const toggle = (k: string) => setPicked((cur) => (cur.includes(k) ? (cur.length > 1 ? cur.filter((x) => x !== k) : cur) : [...cur, k]));
  const label = metric === 'oi' ? 'open interest' : 'volume';
  const fmtY = useMemo(() => {
    const vals = series.rows.flatMap((r) => series.keys.map((k) => r[k]).filter((v): v is number => v != null && Number.isFinite(v)));
    const minD = sharePctTickDecimals(vals);
    return (v: number) => fmtSharePct(v, minD);
  }, [series]);

  return (
    <>
      <div className="hero">
        <div>
          <h2>Phoenix market share</h2>
          <p>How much of the open interest and volume on {data?.volumeVenues ?? data?.venues ?? VENUE_COUNT} perp venues sits on Phoenix, recorded about once an hour.{data?.startedAt ? <> Collecting since <b><LocalTime t={data.startedAt} /></b>.</> : null}</p>
        </div>
      </div>

      <div className="grid g-kpi">
        <Kpi label="Open interest share" tip={`Phoenix open interest as a share of all open interest on the ${data?.oiVenues ?? ''} venues that publish it.`} value={fmtSharePct(last?.oi)} sub="all markets" />
        <Kpi label="Volume share" tip={`Phoenix 24h volume as a share of the 24h volume on all ${data?.volumeVenues ?? data?.venues ?? VENUE_COUNT} venues.`} value={fmtSharePct(last?.volume)} sub="all markets, 24h" />
        <Kpi label="Points recorded" value={data ? String(data.points.length) : '—'} sub={data?.startedAt ? <>since <LocalTime t={data.startedAt} /></> : 'starting now'} />
        <Kpi label="Next point" value={nextAt ? <LocalTime t={nextAt} withDate={false} /> : '—'} sub="about every hour" />
      </div>

      <Panel title={`Phoenix share of ${label} over time`} expandable
        tip="Each point is Phoenix’s share at that moment, taken from the venues’ public APIs. Nothing before the first point is estimated or filled in."
        note={data?.startedAt ? <>Collecting since <LocalTime t={data.startedAt} /></> : undefined}
        right={<Seg label="Measure" value={metric} onChange={setMetric} options={[{ v: 'oi', l: 'Open interest' }, { v: 'volume', l: 'Volume' }]} />}
        toolbar={data ? <Chips className="chips-compact" value={picked} onToggle={toggle} options={[{ v: 'Total', l: 'All markets' }, ...data.symbols.map((s) => ({ v: s, l: s }))]} /> : undefined}
        pad>
        {!data ? (error ? <div className="empty">{error}</div> : <Skeleton rows={8} />) : data.points.length < 2 ? (
          <div className="collect">
            <b>Collecting since {data.startedAt ? <LocalTime t={data.startedAt} /> : 'now'}</b>
            <p>{data.points.length === 1 ? `The first point is in: Phoenix holds ${fmtSharePct(last?.oi)} of open interest and ${fmtSharePct(last?.volume)} of volume. ` : 'The first point is being taken. '}The chart draws once a second point arrives{nextAt ? <>, around <LocalTime t={nextAt} withDate={false} /></> : null}. History is kept on the server, so it carries on across updates.</p>
          </div>
        ) : (
          <TSChart data={series.rows} series={series.keys.map((k) => ({ key: k, name: k === 'Total' ? 'All markets' : k, kind: 'line' as const }))} height={300} fmtY={fmtY} fmtX={fmtT} zero legend />
        )}
      </Panel>

      <Panel title="Phoenix on its own: daily volume and open interest" expandable
        tip="Phoenix’s real daily history from its own exchange statistics. This is Phoenix only, not a share of other venues, and it goes back before collection started."
        note="Phoenix only · real history, not a share" pad>
        {!data ? <Skeleton rows={6} /> : !data.phoenixDaily.length ? <div className="empty">Phoenix history is not available right now.</div> : (
          <TSChart data={data.phoenixDaily.map((d) => ({ t: d.t, volume: d.volume, oi: d.oi }))} height={260}
            series={[{ key: 'volume', name: 'Daily volume', kind: 'bar' }, { key: 'oi', name: 'Open interest', kind: 'line', axis: 'right' }]}
            fmtY={(v) => usd(v)} fmtY2={(v) => usd(v)} fmtX={fmtD} legend />
        )}
      </Panel>

      <VenueSharePanels />

      <Panel snapshot={false} title="How this works" pad>
        <div className="how">
          <p><b>What is counted.</b> Phoenix’s open interest or volume divided by the total across every venue in the compare page. The “all markets” line adds up each venue’s whole book; each market chip is a market Phoenix lists that has a recorded share, and compares that one market only.</p>
          <p><b>Open interest total.</b> It covers the {data?.oiVenues ?? ''} venues that publish open interest.{data?.oiOmitted?.length ? <> {data.oiOmitted.join(', ')} {data.oiOmitted.length === 1 ? 'is' : 'are'} left out of the open-interest total and still counted in volume shares.</> : null}</p>
          <p><b>Honest history.</b> Recording started on the date shown above and adds a point about every hour. Earlier days are not backfilled with guesses. The Phoenix-only chart is the exception: it is Phoenix’s own published daily history, labelled as such.</p>
          <p><b>Weekly and open interest charts.</b> Weekly volume compares Phoenix’s own daily volume with CoinGecko’s daily exchange volume for each venue, over trailing 7-day windows. Open interest shares use the figures each venue reports to DefiLlama, so they go back further than the hourly recording.</p>
          <p><b>Times</b> are shown in your own timezone. The data is also available as JSON at <code>/api/v1/share-history</code>.</p>
        </div>
      </Panel>
    </>
  );
}
