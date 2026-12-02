'use client';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Loader } from '@/components/Brand';
import { Panel, Seg } from '@/components/ui';
import { pct, usd } from '@/lib/fmt';
import type { MarketRow } from '@/lib/types';

export const RWA_SECTORS = new Set(['Stocks', 'ETF', 'Commodities']);
export const isRwa = (m: { sector: string }) => RWA_SECTORS.has(m.sector);
export const rwaTag = (m: { sector: string }) =>
  m.sector === 'Stocks' ? 'Stock' : m.sector === 'ETF' ? 'ETF' : m.sector === 'Commodities' ? 'Commodity' : null;

export function useNow(ms = 1000) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), ms); return () => clearInterval(t); }, [ms]);
  return now;
}

/** Live mm:ss (or h:mm:ss) countdown to the next hourly funding payment. */
export function FundingCountdown({ to, now, compact }: { to: number | null; now?: number; compact?: boolean }) {
  const local = useNow();
  const t = now ?? local;
  if (!to) return <>—</>;
  const s = Math.max(0, Math.round((to - t) / 1000));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  const clock = h > 0
    ? `${h}:${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}`
    : `${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}`;
  const at = new Date(to).toLocaleString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'UTC' }) + ' UTC';
  if (compact) return <span className="num" title={`Next payment at ${at}`}>{clock}</span>;
  return <><span className="num">{clock}</span><span className="muted" style={{ marginLeft: 8, fontSize: 12 }}>at {at}</span></>;
}

const eq = (hourly: number) => ({
  h1: hourly,
  h8: hourly * 8,
  d1: hourly * 24,
  w1: hourly * 24 * 7,
  mo: hourly * 24 * 30,
  y1: hourly * 24 * 365,
});

/** Estimated funding on a position at the current 1-hour rate. Positive = you pay. */
export function holdCost(sizeUsd: number, side: 'long' | 'short', hourlyPct: number) {
  const next = sizeUsd * (hourlyPct / 100) * (side === 'long' ? 1 : -1);
  return { next, day: next * 24, week: next * 24 * 7, month: next * 24 * 30 };
}

function PayLabel({ v }: { v: number }) {
  if (!v) return <span className="muted">No payment at this rate</span>;
  return v > 0 ? <span className="down">You pay {usd(v)}</span> : <span className="up">You receive {usd(Math.abs(v))}</span>;
}

export function FundingDetail({ market, loading, note }: { market: MarketRow | null | undefined; loading?: boolean; note?: ReactNode }) {
  const now = useNow();
  const [size, setSize] = useState('10000');
  const [side, setSide] = useState<'long' | 'short'>('long');
  if (loading && !market) return <Panel title="This market's funding"><Loader label="Loading this market's funding…" height={220} /></Panel>;
  if (!market) return <Panel title="This market's funding"><div className="empty">Pick a market to see its live rate and what it costs to hold.</div></Panel>;

  const h = market.fundingHourly;
  const rates = eq(h);
  const pays = h >= 0 ? 'Longs pay shorts' : 'Shorts pay longs';
  const usdSize = Number(size.replace(/[,$]/g, ''));
  const cost = Number.isFinite(usdSize) && usdSize > 0 ? holdCost(usdSize, side, h) : null;
  const officialYear = market.fundingApr;
  const official8h = market.funding8h;

  return (
    <Panel
      title={`Funding · ${market.symbol}`}
      tip="Phoenix pays funding every hour. A positive 1-hour rate means longs pay shorts; a negative rate means shorts pay longs. The 8-hour and yearly figures are Phoenix's published equivalents. Day, week and month are the current 1-hour rate scaled up. The cost-to-hold numbers are estimates at today's rate — the rate can change every hour."
      note={note}
      pad>
      <div className="fund-head">
        <div className="fund-now">
          <div className="muted" style={{ fontSize: 11, textTransform: 'uppercase', letterSpacing: '.08em' }}>Live 1-hour rate</div>
          <div className={`num ${h >= 0 ? 'up' : 'down'}`} style={{ fontSize: 32, fontWeight: 800, lineHeight: 1.1 }}>{pct(h, 5)}</div>
          <div className={`tag ${h >= 0 ? 'up' : 'down'}`} style={{ marginTop: 8 }}>{pays}</div>
        </div>
        <div className="fund-next">
          <div className="muted" style={{ fontSize: 11, textTransform: 'uppercase', letterSpacing: '.08em' }}>Next payment in</div>
          <div style={{ fontSize: 28, fontWeight: 800, marginTop: 4 }}><FundingCountdown to={market.nextFunding} now={now} /></div>
          <div className="muted" style={{ fontSize: 12, marginTop: 6 }}>Paid every hour, on the hour.</div>
        </div>
      </div>
      <div className="fund-eq" role="list">
        {[
          { l: '1 hour', v: rates.h1, d: 5 },
          { l: '8 hours', v: official8h || rates.h8, d: 4 },
          { l: '1 day', v: rates.d1, d: 4 },
          { l: '1 week', v: rates.w1, d: 3 },
          { l: '1 month', v: rates.mo, d: 3 },
          { l: '1 year', v: officialYear || rates.y1, d: 2 },
        ].map((r) => (
          <div key={r.l} role="listitem">
            <div className="muted">{r.l}</div>
            <div className={`num ${h >= 0 ? 'up' : 'down'}`}>{pct(r.v, r.d)}</div>
          </div>
        ))}
      </div>
      <div className="hold-calc">
        <div>
          <h3>What it costs to hold</h3>
          <p className="muted">Enter a position size in USD and a side. We estimate the next payment, and the cost per day, week and month, at the current 1-hour rate.</p>
          <label className="muted" style={{ display: 'block', margin: '12px 0 4px', fontSize: 11, textTransform: 'uppercase', letterSpacing: '.06em' }}>Position size (USD)</label>
          <input className="input" inputMode="decimal" value={size} onChange={(e) => setSize(e.target.value)} aria-label="Position size in US dollars" placeholder="10000" />
          <div style={{ marginTop: 10 }}>
            <Seg label="Side" value={side} onChange={setSide} options={[{ v: 'long', l: 'Long' }, { v: 'short', l: 'Short' }]} />
          </div>
        </div>
        <div className="hold-out">
          {cost ? (
            <dl>
              <div><dt>At the next payment</dt><dd><PayLabel v={cost.next} /></dd></div>
              <div><dt>Per day</dt><dd><PayLabel v={cost.day} /></dd></div>
              <div><dt>Per week</dt><dd><PayLabel v={cost.week} /></dd></div>
              <div><dt>Per month</dt><dd><PayLabel v={cost.month} /></dd></div>
            </dl>
          ) : <div className="muted">Enter a position size to see the estimate.</div>}
          <p className="muted" style={{ fontSize: 11, marginTop: 10 }}>Estimate only, at the current rate. Know what you are paying before you size in.</p>
        </div>
      </div>
    </Panel>
  );
}
