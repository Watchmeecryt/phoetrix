'use client';
import Link from 'next/link';
import { useMemo, useState } from 'react';
import { Chart } from '@/components/Chart';
import { Kpi, Panel, Seg, Skeleton, Sym } from '@/components/ui';
import { CountUp } from '@/components/CountUp';
import { useApi } from '@/components/useApi';
import { day, heatColor, pct, price, usd } from '@/lib/fmt';
import type { MarketRow } from '@/lib/types';

type Pulse = {
  kpis: { volume24h: number; oiUsd: number; cumulativeVolume: number; cumulativeReady: boolean; cumulativeLoaded: number; marketCount: number; activeCount: number; status: string; longsPay: number; shortsPay: number };
  volume: { daily: { t: number; v: number }[]; hourly: { t: number; v: number }[]; ready: boolean; updatedAt: string | null; startMs: number };
  oiLeaders: MarketRow[];
  gainers: MarketRow[];
  losers: MarketRow[];
  heat: MarketRow[];
  funding: MarketRow[];
  updatedAt: string;
};

const RANGES = [
  { v: '24h', l: '24H' },
  { v: '7', l: '7D' },
  { v: '30', l: '30D' },
  { v: 'all', l: 'All' },
] as const;
const hour = (t: number) => new Date(t).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'UTC' }) + ' UTC';

export function PulseView({ initial }: { initial?: Pulse }) {
  const { data, error } = useApi<Pulse>('/api/pulse', { initial, every: 10000 });
  const [range, setRange] = useState<(typeof RANGES)[number]['v']>('30');
  const [cum, setCum] = useState<'daily' | 'cum'>('daily');

  const src = range === '24h' ? data?.volume.hourly ?? [] : data?.volume.daily ?? [];
  const vol = useMemo(() => {
    const sliced = range === 'all' || range === '24h' ? src : src.slice(-Number(range));
    let run = 0;
    return sliced.map((p) => ({ t: p.t, v: cum === 'cum' ? (run += p.v) : p.v }));
  }, [src, range, cum]);
  const rangeTotal = useMemo(() => {
    const s = range === 'all' || range === '24h' ? src : src.slice(-Number(range));
    return s.reduce((a, p) => a + p.v, 0);
  }, [src, range]);

  if (!data) return error ? <Panel title="Pulse"><div className="empty">{error}</div></Panel> : <Panel title="Pulse"><Skeleton rows={8} /></Panel>;
  const k = data.kpis;
  const oiMax = data.oiLeaders[0]?.oiUsd || 1;
  const heatMax = Math.max(...data.heat.map((r) => Math.abs(r.change24h)), 1);
  const fundMax = Math.max(...data.funding.map((r) => Math.abs(r.fundingApr)), 1);
  const volTop = data.heat[0]?.volume24h || 1;

  return (
    <>
      <div className="hero">
        <div>
          <h2>Phoenix market pulse</h2>
          <p>Every Phoenix perp market at a glance: how much is trading, where the open positions sit, who is paying funding and what is moving today.</p>
        </div>
      </div>

      <div className="grid g-kpi">
        <Kpi label="24h volume" tip="Value of all trades on Phoenix in the last 24 hours." value={<CountUp value={k.volume24h} format={(v) => usd(v)} />} sub={`across ${k.activeCount} live markets`} />
        <Kpi label="Open interest" tip="Value of all open positions right now: open contracts times the mark price." value={<CountUp value={k.oiUsd} format={(v) => usd(v)} />} sub="value of open positions" />
        <Kpi
          label="Volume since launch"
          tip="All trading volume since 19 Nov 2025, added up from daily candles for every market."
          value={k.cumulativeReady || k.cumulativeVolume > 0 ? <CountUp value={k.cumulativeVolume} format={(v) => usd(v)} /> : '…'}
          sub={k.cumulativeReady ? 'since 19 Nov 2025' : `adding up history · ${k.cumulativeLoaded}/${k.marketCount} markets`}
        />
        <Kpi label="Markets" tip="Perp markets listed on Phoenix, and whether the exchange is trading." value={<CountUp value={k.marketCount} format={(v) => String(Math.round(v))} />} sub={k.status} />
        <Kpi label="Funding" tip="How many markets have longs paying shorts (green) versus shorts paying longs (red) right now." value={<><span className="up">{k.longsPay}</span> / <span className="down">{k.shortsPay}</span></>} sub="markets where longs / shorts pay" />
      </div>

      <div className="grid g-3">
        <Panel
          title="Trading volume"
          note={`${usd(rangeTotal)} in range`}
          tip="Total value of trades on Phoenix, added up from each market's candles. Running total adds each period to the one before it." 
          right={
            <>
              <Seg label="Per period or running total" value={cum} onChange={setCum} options={[{ v: 'daily', l: range === '24h' ? 'Hourly' : 'Daily' }, { v: 'cum', l: 'Cumulative' }]} />
              <Seg label="Range" value={range} onChange={setRange} options={RANGES.map((r) => ({ v: r.v, l: r.l }))} />
            </>
          }
          pad
        >
          {vol.length ? (
            <Chart key={range + cum} series={[{ name: 'Volume', color: '#ff7a00', points: vol }]} type={cum === 'cum' ? 'area' : 'bar'} height={260} fmtY={(v) => usd(v)} fmtX={range === '24h' ? hour : day} />
          ) : (
            <div className="empty" style={{ height: 260 }}>Adding up daily volume for every market. This takes a couple of minutes after a restart.</div>
          )}
        </Panel>
        <Panel title="Open interest leaders" note="value of open positions" tip="Markets with the most money in open positions, at the current mark price.">
          <div className="bars">
            {data.oiLeaders.map((r) => (
              <Link key={r.symbol} href={`/live/${r.symbol}`} className="bar-row">
                <Sym symbol={r.symbol} logo={r.logo} />
                <div className="bar-track"><div className="bar-fill" style={{ width: `${(r.oiUsd / oiMax) * 100}%` }} /></div>
                <span className="num" style={{ textAlign: 'right' }}>{usd(r.oiUsd)}</span>
              </Link>
            ))}
          </div>
        </Panel>
      </div>

      <div className="grid g-3">
        <Panel title="Market heatmap" note="size = 24h volume · colour = 24h price change" tip="Bigger tiles traded more in the last 24 hours. Green rose, red fell; stronger colour means a bigger move." pad>
          <div className="heat">
            {data.heat.map((r) => {
              const share = Math.sqrt(r.volume24h / volTop);
              return (
                <Link
                  key={r.symbol}
                  href={`/live/${r.symbol}`}
                  style={{ background: heatColor(r.change24h, heatMax), flexGrow: Math.max(1, share * 10), flexBasis: `${Math.max(72, share * 220)}px`, minHeight: Math.max(52, share * 110) }}
                  title={`${r.symbol} · ${usd(r.volume24h)} · ${pct(r.change24h)}`}
                >
                  <b>{r.symbol}</b>
                  <span>{pct(r.change24h)}</span>
                  <span>{usd(r.volume24h)}</span>
                </Link>
              );
            })}
          </div>
        </Panel>
        <div className="grid" style={{ gap: 16 }}>
          <Panel title="Top gainers · 24h">
            {data.gainers.map((r) => (
              <Link key={r.symbol} href={`/live/${r.symbol}`} className="list-row">
                <Sym symbol={r.symbol} logo={r.logo} />
                <span className="sp" />
                <span className="num muted">{price(r.mark)}</span>
                <span className="num up" style={{ width: 70, textAlign: 'right' }}>{pct(r.change24h)}</span>
              </Link>
            ))}
          </Panel>
          <Panel title="Top losers · 24h">
            {data.losers.map((r) => (
              <Link key={r.symbol} href={`/live/${r.symbol}`} className="list-row">
                <Sym symbol={r.symbol} logo={r.logo} />
                <span className="sp" />
                <span className="num muted">{price(r.mark)}</span>
                <span className="num down" style={{ width: 70, textAlign: 'right' }}>{pct(r.change24h)}</span>
              </Link>
            ))}
          </Panel>
        </div>
      </div>

       <Panel title="Funding heatmap" note="yearly rate · green = longs pay · red = shorts pay" tip="Current funding rate turned into a yearly figure. Shows the 24 markets with the strongest rates." right={<Link href="/funding" className="btn">All funding</Link>} pad>
        <div className="fheat">
          {data.funding.map((r) => (
            <Link key={r.symbol} href={`/funding?m=${r.symbol}`} style={{ background: heatColor(r.fundingApr, fundMax) }} title={`${r.symbol} · ${pct(r.fundingApr)} a year`}>
              <b>{r.symbol}</b>
              <span>{pct(r.fundingApr, 1)}</span>
            </Link>
          ))}
        </div>
      </Panel>
    </>
  );
}
