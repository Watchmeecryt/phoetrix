'use client';
import { Loader } from '@/components/Brand';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useState } from 'react';
import { Chart } from '@/components/Chart';
import { Empty, Kpi, Panel, Seg, Sym } from '@/components/ui';
import { useApi } from '@/components/useApi';
import { ago, day, explorerTx, num, pct, price, usd } from '@/lib/fmt';
import type { Book, Fill, MarketRow } from '@/lib/types';

export function useStream(symbol: string | null) {
  const [fills, setFills] = useState<Fill[]>([]);
  const [book, setBook] = useState<Book | null>(null);
  const [live, setLive] = useState(false);
  useEffect(() => {
    let alive = true;
    setFills([]);
    setBook(null);
    fetch(`/api/tape${symbol ? `?symbol=${encodeURIComponent(symbol)}` : ''}`)
      .then((r) => r.json())
      .then((j) => { if (alive && Array.isArray(j)) setFills((cur) => (cur.length ? cur : j)); })
      .catch(() => {});
    const es = new EventSource(`/api/stream${symbol ? `?symbol=${encodeURIComponent(symbol)}` : ''}`);
    es.onopen = () => setLive(true);
    es.onerror = () => setLive(false);
    es.addEventListener('fill', (e) => {
      const f = JSON.parse((e as MessageEvent).data) as Fill;
      setFills((cur) => [f, ...cur].slice(0, 60));
    });
    es.addEventListener('book', (e) => setBook(JSON.parse((e as MessageEvent).data)));
    return () => { alive = false; es.close(); };
  }, [symbol]);
  return { fills, book, live };
}

export function Tape({ fills, showSymbol }: { fills: Fill[]; showSymbol: boolean }) {
  const [, tick] = useState(0);
  useEffect(() => { const t = setInterval(() => tick((x) => x + 1), 5000); return () => clearInterval(t); }, []);
  if (!fills.length) return <Empty>Waiting for the next trade…</Empty>;
  return (
    <div className="tbl-wrap">
      <table className="tbl">
        <thead>
          <tr>
            {showSymbol ? <th>Market</th> : null}
            <th>Side</th>
            <th className="r">Price</th>
            <th className="r">Size</th>
            <th className="r">Value</th>
            <th className="r">When</th>
          </tr>
        </thead>
        <tbody>
          {fills.slice(0, 16).map((f, i) => (
            <tr key={f.sig + f.price + f.size + i} className={i === 0 ? 'flash' : ''}>
              {showSymbol ? <td><Link href={`/markets/${f.symbol}`} className="sym">{f.symbol}</Link></td> : null}
              <td><span className={`tag ${f.side === 'buy' ? 'up' : 'down'}`}>{f.side === 'buy' ? 'Buy' : 'Sell'}</span></td>
              <td className="r num">{price(f.price)}</td>
              <td className="r num">{num(f.size, 4)}</td>
              <td className="r num">{usd(f.notional)}</td>
              <td className="r num muted"><a href={explorerTx(f.sig)} target="_blank" rel="noreferrer" title="View transaction">{ago(f.time)}</a></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function OrderBook({ book }: { book: Book | null }) {
  if (!book) return <Loader label="Loading the order book…" height={240} />;
  const asks = book.asks.slice(0, 12);
  const bids = book.bids.slice(0, 12);
  const max = Math.max(...asks.map((a) => a[1] * a[0]), ...bids.map((b) => b[1] * b[0]), 1);
  const spread = asks[0] && bids[0] ? asks[0][0] - bids[0][0] : null;
  return (
    <div>
      <div className="mid">
        <span>Mid <b className="num">{price(book.mid)}</b></span>
        <span className="muted">Spread <span className="num">{spread != null && book.mid ? `${price(spread)} · ${((spread / book.mid) * 1e4).toFixed(1)} bps` : '—'}</span></span>
      </div>
      <div className="book">
        <div>
          <div className="side-h"><span>Bid</span><span style={{ textAlign: 'right' }}>Size</span></div>
          {bids.map(([p, s], i) => (
            <div className="lvl bid" key={i}><i style={{ width: `${((p * s) / max) * 100}%` }} /><span className="num up">{price(p)}</span><span className="num">{num(s, 3)}</span></div>
          ))}
        </div>
        <div style={{ borderLeft: '1px solid var(--border)' }}>
          <div className="side-h"><span>Ask</span><span style={{ textAlign: 'right' }}>Size</span></div>
          {asks.map(([p, s], i) => (
            <div className="lvl ask" key={i}><i style={{ width: `${((p * s) / max) * 100}%` }} /><span className="num down">{price(p)}</span><span className="num">{num(s, 3)}</span></div>
          ))}
        </div>
      </div>
    </div>
  );
}

export function LiveView({ symbol }: { symbol: string | null }) {
  const router = useRouter();
  const { fills, book, live } = useStream(symbol);
  const { data: markets } = useApi<MarketRow[]>('/api/markets', { every: 5000 });
  const [tf, setTf] = useState<'15m' | '1h' | '1d'>('1h');
  const { data: candles } = useApi<{ t: number; c: number }[]>(symbol ? `/api/candles/${symbol}?tf=${tf}` : null, { every: 60000 });
  const m = useMemo(() => markets?.find((x) => x.symbol === symbol), [markets, symbol]);
  const top = useMemo(() => (markets ?? []).slice(0, 12), [markets]);

  const picker = (
    <select className="input" value={symbol ?? ''} onChange={(e) => router.push(e.target.value ? `/markets/${e.target.value}` : "/live")} aria-label="Choose market">
      <option value="">All markets</option>
      {(markets ?? []).map((x) => <option key={x.symbol} value={x.symbol}>{x.symbol} · {x.name}</option>)}
    </select>
  );
  const status = <span className="note"><span className={`live-dot ${live ? '' : 'off'}`} /> {live ? 'Live' : 'Connecting'}</span>;

  if (!symbol) {
    return (
      <>
        <div className="hero"><div><h2>Live trades</h2><p>Every fill on Phoenix as it happens, across all markets. Pick a market for its order book and price chart.</p></div></div>
        <div className="grid g-3">
          <Panel title="All trades" note={status} right={picker}><Tape fills={fills} showSymbol /></Panel>
          <Panel title="Most traded today">
            {top.map((r) => (
              <Link key={r.symbol} href={`/markets/${r.symbol}`} className="list-row">
                <Sym symbol={r.symbol} logo={r.logo} />
                <span className="sp" />
                <span className="num">{usd(r.volume24h)}</span>
                <span className={`num ${r.change24h >= 0 ? 'up' : 'down'}`} style={{ width: 64, textAlign: 'right' }}>{pct(r.change24h)}</span>
              </Link>
            ))}
          </Panel>
        </div>
      </>
    );
  }

  return (
    <>
      <div className="hero" style={{ justifyContent: 'space-between' }}>
        <div>
          <h2><Sym symbol={symbol} logo={m?.logo} name={m?.name} /></h2>
          <p>Live order book and trades for {m?.name ?? symbol}. Prices are Phoenix mark prices.</p>
        </div>
        {picker}
      </div>
      <div className="grid g-kpi">
        <Kpi label="Price" value={price(m?.mark)} sub={<span className={(m?.change24h ?? 0) >= 0 ? 'up' : 'down'}>{pct(m?.change24h)} in 24h</span>} />
        <Kpi label="24h volume" value={usd(m?.volume24h)} />
        <Kpi label="Open interest" value={usd(m?.oiUsd)} sub={m ? `${num(m.oiBase, 2)} ${symbol}` : undefined} />
        <Kpi label="Funding / 8h" value={<span className={(m?.funding8h ?? 0) >= 0 ? 'up' : 'down'}>{pct(m?.funding8h, 4)}</span>} sub={`${pct(m?.fundingApr, 1)} a year · ${(m?.fundingApr ?? 0) >= 0 ? 'longs pay' : 'shorts pay'}`} />
        <Kpi label="Max leverage" value={m?.maxLeverage ? `${m.maxLeverage}×` : '—'} sub={m ? `fees ${(m.makerFee * 100).toFixed(3)}% / ${(m.takerFee * 100).toFixed(3)}%` : undefined} />
      </div>
      <Panel title="Price" tip="Phoenix mark price over time. Hover for the exact price at each point." right={<Seg label="Timeframe" value={tf} onChange={setTf} options={[{ v: '15m', l: '15m' }, { v: '1h', l: '1h' }, { v: '1d', l: '1d' }]} />} pad>
        <Chart
          key={tf}
          type="area"
          series={[{ name: symbol, color: '#ff7a00', points: (candles ?? []).map((c) => ({ t: c.t, v: c.c })) }]}
          height={240}
          fmtY={(v) => price(v)}
          fmtX={(t) => (tf === '1d' ? day(t) : new Date(t).toLocaleString('en-GB', { day: '2-digit', hour: '2-digit', minute: '2-digit', timeZone: 'UTC' }))}
        />
      </Panel>
      <div className="grid g-2">
        <Panel title="Order book" note={status} tip="Resting buy (bid) and sell (ask) orders nearest the price. Bar length shows the dollar value at each level."><OrderBook book={book} /></Panel>
        <Panel title="Trades" note={status} tip="Each fill on this market as it happens, streamed from Phoenix. Click the time to open the Solana transaction."><Tape fills={fills} showSymbol={false} /></Panel>
      </div>
    </>
  );
}
