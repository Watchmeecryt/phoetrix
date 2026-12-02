'use client';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useState } from 'react';
import { Loader } from '@/components/Brand';
import { FundingCountdown, FundingDetail } from '@/components/FundingDetail';
import { Depth, Gauge, LiqLevels, PALETTE, TSChart, UP, DOWN } from '@/components/Chart';
import { MarketSelect } from '@/components/MarketSelect';
import { ShareCardButton } from '@/components/ShareCard';
import { Empty, Kpi, Panel, Seg, Sym, inRange, type Range, clampRange, historyStartOf } from '@/components/ui';
import { useApi } from '@/components/useApi';
import { OrderBook, Tape, useStream } from '@/app/live/LiveView';
import { day, num, pct, price, usd } from '@/lib/fmt';
import type { MarketRow } from '@/lib/types';

type Candle = { t: number; o: number; h: number; l: number; c: number; v: number; m: number; n: number };
type LiqMap = { ready: boolean; symbol: string; mark: number; rows: { price: number; long: number; short: number }[]; source?: 'positions' | 'fills' | 'none' };
const tfFmt = (tf: string) => (t: number) => (tf === '1d' ? day(t) : new Date(t).toLocaleString('en-GB', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'UTC' }));


export function MarketDetail({ symbol }: { symbol: string }) {
  const router = useRouter();
  const { fills, book, live } = useStream(symbol);
  const { data: markets } = useApi<MarketRow[]>('/api/markets', { every: 5000 });
  const [tf, setTf] = useState<'15m' | '1h' | '1d'>('1h');
  const [metric, setMetric] = useState<'price' | 'trades'>('price');
  const { data: candles, error: cErr } = useApi<Candle[]>(`/api/candles/${symbol}?tf=${tf}`, { every: 60000 });
  const cLoad = !candles && !cErr ? `Loading ${tf} candles…` : false;
  const { data: c1h } = useApi<Candle[]>(`/api/candles/${symbol}?tf=1h`, { every: 120000 });
  const { data: funding, error: fErr, loading: fLoad } = useApi<{ t: number; rate: number }[]>(`/api/funding/${symbol}`, { every: 300000, retry: true });
  const { data: liqmap } = useApi<LiqMap>(`/api/liqmap/${symbol}`, { every: 60000 });
  const [fRange, setFRange] = useState<Range>('ALL');
  const m = useMemo(() => markets?.find((x) => x.symbol === symbol), [markets, symbol]);

  const range24 = useMemo(() => {
    const last = (c1h ?? []).slice(-24);
    return last.length ? { lo: Math.min(...last.map((c) => c.l)), hi: Math.max(...last.map((c) => c.h)), trades: last.reduce((s, c) => s + c.n, 0) } : null;
  }, [c1h]);
  const fmtX = tfFmt(tf);
  const rows = (candles ?? []).map((c) => ({ t: c.t, close: c.c, mark: c.m, volume: c.v, trades: c.n, hi: c.h, lo: c.l, premium: c.m ? ((c.c - c.m) / c.m) * 1e4 : 0 }));
  const fundStart = historyStartOf(funding);
  const fRangeC = clampRange(fRange, fundStart);
  const fRows = useMemo(() => {
    const r = inRange(funding ?? [], fRangeC).map((p) => ({ t: p.t, rate: p.rate, apr: p.rate * 24 * 365 }));
    let run = 0;
    return r.map((p) => ({ ...p, cum: (run += p.rate) }));
  }, [funding, fRangeC]);
  const bidUsd = (book?.bids ?? []).reduce((s, [p, q]) => s + p * q, 0);
  const askUsd = (book?.asks ?? []).reduce((s, [p, q]) => s + p * q, 0);
  const imb = bidUsd + askUsd ? (bidUsd / (bidUsd + askUsd)) * 100 : 50;
  const spreadBps = book?.asks[0] && book?.bids[0] && book.mid ? ((book.asks[0][0] - book.bids[0][0]) / book.mid) * 1e4 : null;
  const band = (pctBand: number) => {
    if (!book?.mid) return { b: 0, a: 0 };
    const lo = book.mid * (1 - pctBand / 100), hi = book.mid * (1 + pctBand / 100);
    return { b: book.bids.filter(([p]) => p >= lo).reduce((s, [p, q]) => s + p * q, 0), a: book.asks.filter(([p]) => p <= hi).reduce((s, [p, q]) => s + p * q, 0) };
  };
  const basis = m?.oracle ? ((m.mark - m.oracle) / m.oracle) * 100 : null;
  const status = <span className="note"><span className={`live-dot ${live ? '' : 'off'}`} /> {live ? 'Live' : 'Connecting'}</span>;

  return (
    <>
      <div className="hero" style={{ justifyContent: 'space-between' }}>
        <div>
          <h2><Sym symbol={symbol} logo={m?.logo} name={m?.name} /></h2>
          <p>{m ? `${m.sector} · ${m.status} · up to ${m.maxLeverage}× leverage` : 'Loading market…'}</p>
        </div>
        <div className="hero-actions">
          <MarketSelect markets={markets ?? []} value={symbol} onChange={(s) => router.push(`/markets/${s}`)} />
          <ShareCardButton symbol={symbol} kind="market" />
        </div>
      </div>
      <div className="grid g-kpi">
        <Kpi label="Mark price" tip="Phoenix's mark price, used for PnL and liquidations." value={price(m?.mark)} sub={<span className={(m?.change24h ?? 0) >= 0 ? 'up' : 'down'}>{pct(m?.change24h)} in 24h</span>} />
        <Kpi label="24h range" tip="Lowest and highest trade over the last 24 hourly candles." value={range24 ? <span style={{ fontSize: 16 }}>{price(range24.lo)} – {price(range24.hi)}</span> : '—'} sub={range24 ? `${num(range24.trades, 0)} trades` : ''} />
        <Kpi label="24h volume" tip="Value traded in the last 24 hours." value={usd(m?.volume24h)} />
        <Kpi label="Open interest" tip="Value of open positions, and how much of Phoenix's open-interest cap is used." value={usd(m?.oiUsd)} sub={m?.util != null ? `${pct(m.util, 1, false)} of ${usd(m.oiCapUsd)} cap` : m ? `${num(m.oiBase, 2)} ${symbol}` : ''} />
        <Kpi label="Funding / 1h" tip="Live 1-hour funding rate. Positive means longs pay shorts; negative means shorts pay longs. Paid every hour." value={<span className={(m?.fundingHourly ?? 0) >= 0 ? 'up' : 'down'}>{pct(m?.fundingHourly, 5)}</span>} sub={m ? <>{m.fundingHourly >= 0 ? 'Longs pay' : 'Shorts pay'} · next <FundingCountdown to={m.nextFunding} compact /></> : ''} />
        <Kpi label="Mark vs oracle" tip="How far Phoenix's mark price sits from the external oracle price." value={basis != null ? <span className={basis >= 0 ? 'up' : 'down'}>{pct(basis, 3)}</span> : '—'} sub={m?.oracle ? `oracle ${price(m.oracle)}` : 'no oracle price'} />
        <Kpi label="Spread" tip="Gap between the best ask and best bid, in basis points of the mid price." value={spreadBps != null ? `${spreadBps.toFixed(1)} bps` : '—'} sub={book?.mid ? `mid ${price(book.mid)}` : ''} />
        <Kpi label="Fees" tip="Phoenix's listed maker and taker fees on this market." value={m ? `${(m.takerFee * 100).toFixed(3)}%` : '—'} sub={m ? `taker · maker ${(m.makerFee * 100).toFixed(3)}%` : ''} />
      </div>

      <Panel title={metric === 'price' ? 'Price and volume' : 'Trades and volume'} expandable
        tip="Last trade (area) and mark price (dashed) per candle, with traded value as bars on the right axis. Drag the bar below to zoom."
        right={<><Seg label="Metric" value={metric} onChange={setMetric} options={[{ v: 'price', l: 'Price' }, { v: 'trades', l: 'Trades' }]} /><Seg label="Timeframe" value={tf} onChange={setTf} options={[{ v: '15m', l: '15m' }, { v: '1h', l: '1h' }, { v: '1d', l: '1d' }]} /></>} pad>
        <TSChart key={tf + metric} data={rows} loading={cLoad} empty={cErr ? 'Phoenix did not return candles. Retrying shortly.' : 'No trades in this window yet.'} height={380} fmtX={fmtX} fmtY={metric === 'price' ? (v) => price(v) : (v) => num(v, 0)} fmtY2={(v) => usd(v)} brush
          series={metric === 'price'
            ? [{ key: 'close', name: 'Last trade', kind: 'area', color: PALETTE[0] }, { key: 'mark', name: 'Mark', kind: 'line', dashed: true, color: PALETTE[1] }, { key: 'volume', name: 'Volume', kind: 'bar', axis: 'right', color: PALETTE[8] }]
            : [{ key: 'trades', name: 'Trades', kind: 'bar', color: PALETTE[0] }, { key: 'volume', name: 'Volume', kind: 'line', axis: 'right', color: PALETTE[1] }]}
          yDomain={metric === 'price' ? ['auto', 'auto'] : [0, 'auto']} />
      </Panel>

      <FundingDetail market={m ?? null} loading={!m} />

      <div className="grid g-2 wide-3">
        <Panel title="Funding history" expandable tip="Phoenix's hourly funding rate per period (bars) and the running total paid by longs (line). Positive = longs pay. 24 hours, 7 days and 1 month use real payments from Phoenix." pad
          right={<Seg label="Range" value={fRangeC} onChange={setFRange} options={[{ v: '1D', l: '24H' }, { v: '7D', l: '7D' }, { v: '30D', l: '1M' }, { v: 'ALL', l: 'All' }]} start={fundStart} />}>
          {fRangeC === '30D' && fRows.length > 0 && (fRows[fRows.length-1].t - fRows[0].t) < 25*86400000 ? <p className="muted" style={{ margin: '0 0 8px', fontSize: 12 }}>Loading older payments so the 1-month view can fill in…</p> : null}
          <TSChart key={fRangeC} data={fRows} loading={!funding || fLoad ? (fErr ? 'Retrying funding history…' : 'Loading funding history…') : false} empty="No funding periods in this range." height={280}
            fmtX={fRangeC === '1D' ? (t: number) => new Date(t).toLocaleString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'UTC' }) + ' UTC' : day}
            fmtY={(v) => `${v.toFixed(4)}%`} fmtY2={(v) => `${v.toFixed(2)}%`} zero brush
            series={[{ key: 'rate', name: 'Rate / hour', kind: 'bar', color: UP, signColor: true }, { key: 'cum', name: 'Cumulative', kind: 'line', axis: 'right', color: PALETTE[0] }]} />
        </Panel>
        <Panel title="Trade vs mark premium" expandable tip="How far each candle's last trade closed above (+) or below (−) the mark price, in basis points." pad>
          <TSChart key={tf} data={rows} loading={cLoad ? `Loading ${tf} premium…` : false} empty="No trades to compare with mark in this window." height={280} fmtX={fmtX} fmtY={(v) => `${v.toFixed(1)} bps`} zero brush series={[{ key: 'premium', name: 'Premium', kind: 'bar', color: PALETTE[0], signColor: true }]} />
        </Panel>
        <Panel title="Market depth" note={status} expandable tip="Cumulative resting bids (green) and asks (red) away from the mid price." pad>
          {book ? <Depth bids={book.bids} asks={book.asks} height={280} fmtPrice={price} /> : <Loader label="Loading order book…" height={280} />}
        </Panel>
      </div>

      <div className="grid g-3">
        <Panel title="Liquidation map" expandable tip="These levels are estimates, not a forecast: for each tracked open position we take Phoenix's liquidation price when it looks usable, otherwise entry × (1 −/+ 1/leverage + maintenance). Longs sit below the mark (green), shorts above (red). Only scanned accounts are included, so a quiet market may have no bars." pad>
          {liqmap?.ready && liqmap.rows.some((r) => r.long || r.short) ? (
            <LiqLevels rows={liqmap.rows} mark={liqmap.mark} height={420} fmt={(v) => usd(v)} fmtPrice={price} />
          ) : !liqmap || !liqmap.ready ? <Loader label="Mapping liquidation levels…" height={420} /> : <Empty>No estimated liquidation levels for this market: none of the scanned accounts have an open position here, and there were no recent liquidations to plot.</Empty>}
        </Panel>
        <Panel title="Book balance" tip="Share of resting order value on the bid side versus the ask side, and liquidity within bands around the mid." pad>
          <Gauge value={imb} label="bid share of book" color={imb >= 50 ? UP : DOWN} />
          <div className="split" style={{ margin: '10px 0' }}><span style={{ width: `${imb}%`, background: UP }} /><span style={{ width: `${100 - imb}%`, background: DOWN }} /></div>
          <table className="tbl">
            <thead><tr><th>Band</th><th className="r">Bids</th><th className="r">Asks</th></tr></thead>
            <tbody>
              {[0.1, 0.5, 1, 2].map((b) => { const x = band(b); return <tr key={b}><td>±{b}%</td><td className="r num up">{usd(x.b)}</td><td className="r num down">{usd(x.a)}</td></tr>; })}
            </tbody>
          </table>
        </Panel>
      </div>

      <div className="grid g-2">
        <Panel title="Order book" note={status} tip="Resting buy (bid) and sell (ask) orders nearest the price."><OrderBook book={book} /></Panel>
        <Panel title="Trades" note={status} tip="Each fill on this market as it happens, streamed from Phoenix."><Tape fills={fills} showSymbol={false} /></Panel>
      </div>
    </>
  );
}
