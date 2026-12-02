'use client';
import { useMemo, useState } from 'react';
import { CatBars, Gauge, PALETTE, TSChart } from '@/components/Chart';
import { Empty, Kpi, Panel, Seg, Skeleton, Sym } from '@/components/ui';
import { useApi } from '@/components/useApi';
import { day, pct, price, usd } from '@/lib/fmt';

type Pt = { t: number; v: number };
type Coin = { symbol: string; name: string; logo: string; price: number | null; cap?: number; change: number | null };
type G = {
  global: null | { cap: number; volume: number; btcDom: number; ethDom: number; capChange: number; coins: number; markets: number };
  top: Coin[] | null; trending: Coin[] | null; btc: Pt[] | null; fng: (Pt & { label: string })[] | null; chains: { name: string; tvl: number }[] | null; solTvl: Pt[] | null;
  phoenixTvl: Pt[]; phoenixTvlNow: number | null;
};

export function GlobalView() {
  const { data, error } = useApi<G>('/api/global', { every: 300000 });
  const [tv, setTv] = useState<'sol' | 'phx' | 'both'>('both');
  const tvl = useMemo(() => {
    const m = new Map<number, Record<string, number>>();
    for (const p of data?.solTvl ?? []) m.set(Math.floor(p.t / 864e5), { t: p.t, sol: p.v });
    for (const p of data?.phoenixTvl ?? []) { const k = Math.floor(p.t / 864e5); const r = m.get(k); if (r) r.phx = p.v; }
    return [...m.values()].sort((a, b) => a.t - b.t);
  }, [data]);
  if (!data) return <Panel title="Global">{error ? <Empty>{error}</Empty> : <Skeleton rows={8} />}</Panel>;
  const g = data.global;
  const f = data.fng?.at(-1);
  const sol = data.solTvl?.at(-1)?.v;
  return (
    <>
      <div className="hero"><div><h2>Global market context</h2><p>The wider crypto market Phoenix traders are reacting to. <b>Not Phoenix data:</b> market caps, prices and trending coins come from CoinGecko, TVL from DefiLlama and the Fear &amp; Greed index from alternative.me.</p></div></div>
      <div className="grid g-kpi">
        <Kpi label="Crypto market cap" tip="Total market value of all coins tracked by CoinGecko." value={g ? usd(g.cap) : '—'} sub={g ? <span className={g.capChange >= 0 ? 'up' : 'down'}>{pct(g.capChange, 2)} 24h</span> : 'unavailable'} />
        <Kpi label="24h spot volume" tip="Total traded volume across CoinGecko-tracked markets." value={g ? usd(g.volume) : '—'} />
        <Kpi label="BTC dominance" tip="Bitcoin's share of total crypto market cap." value={g ? pct(g.btcDom, 1, false) : '—'} sub={g ? `ETH ${pct(g.ethDom, 1, false)}` : ''} />
        <Kpi label="Fear & Greed" tip="alternative.me's sentiment index: 0 extreme fear, 100 extreme greed." value={f ? String(f.v) : '—'} sub={f?.label} />
        <Kpi label="Solana TVL" tip="Value locked in Solana DeFi, from DefiLlama." value={sol ? usd(sol) : '—'} />
        <Kpi label="Phoenix share of Solana" tip="Phoenix Perps TVL as a share of all Solana DeFi TVL." value={sol && data.phoenixTvlNow ? pct((data.phoenixTvlNow / sol) * 100, 3, false) : '—'} sub={usd(data.phoenixTvlNow)} />
      </div>
      <div className="grid g-3">
        <Panel title="Bitcoin · 90 days" expandable pad tip="BTC daily price in USD from CoinGecko.">
          {data.btc?.length ? <TSChart data={data.btc.map((p) => ({ t: p.t, btc: p.v }))} height={300} fmtX={day} fmtY={(v) => price(v)} brush series={[{ key: 'btc', name: 'BTC', kind: 'area', color: '#f7931a' }]} /> : <Empty>CoinGecko is not responding.</Empty>}
        </Panel>
        <Panel title="Fear & Greed" pad tip="Today's reading and the last 30 days.">
          {f ? <Gauge value={f.v} label={f.label} color={f.v >= 55 ? '#22c55e' : f.v <= 45 ? '#ef4444' : '#f59e0b'} /> : <Empty>Unavailable.</Empty>}
          {data.fng?.length ? <TSChart data={data.fng.map((p) => ({ t: p.t, v: p.v }))} height={120} fmtX={day} fmtY={(v) => String(v)} yDomain={[0, 100]} legend={false} series={[{ key: 'v', name: 'Index', kind: 'bar', color: PALETTE[0] }]} /> : null}
        </Panel>
      </div>
      <div className="grid g-2">
        <Panel title="TVL · Solana and Phoenix" expandable pad tip="Solana DeFi TVL (left axis) and Phoenix Perps TVL (right axis) from DefiLlama, last 180 days."
          right={<Seg label="Series" value={tv} onChange={setTv} options={[{ v: 'both', l: 'Both' }, { v: 'sol', l: 'Solana' }, { v: 'phx', l: 'Phoenix' }]} />}>
          <TSChart key={tv} data={tvl} height={300} fmtX={day} fmtY={(v) => usd(v)} fmtY2={(v) => usd(v)} brush
            series={[...(tv !== 'phx' ? [{ key: 'sol', name: 'Solana TVL', kind: 'area' as const, color: '#9945ff' }] : []), ...(tv !== 'sol' ? [{ key: 'phx', name: 'Phoenix TVL', kind: 'line' as const, axis: tv === 'both' ? ('right' as const) : ('left' as const), color: PALETTE[0] }] : [])]} />
        </Panel>
        <Panel title="Chains by TVL" expandable pad tip="Top 15 chains by DeFi TVL from DefiLlama; Solana highlighted.">
          {data.chains?.length ? <CatBars horizontal height={360} fmt={(v) => usd(v)} data={data.chains.map((c) => ({ name: c.name, value: c.tvl }))} colorBy={(r) => (r.name === 'Solana' ? '#9945ff' : PALETTE[8])} /> : <Empty>Unavailable.</Empty>}
        </Panel>
      </div>
      <div className="grid g-2">
        {[{ title: 'Top 10 by market cap', rows: data.top, cap: true }, { title: 'Trending on CoinGecko', rows: data.trending, cap: false }].map((b) => (
          <Panel key={b.title} title={b.title}>
            {b.rows?.length ? (
              <div className="tbl-wrap">
                <table className="tbl">
                  <thead><tr><th>Coin</th><th className="r">Price</th><th className="r">24h</th>{b.cap ? <th className="r hide-sm">Market cap</th> : null}</tr></thead>
                  <tbody>
                    {b.rows.map((c) => (
                      <tr key={c.symbol + c.name}>
                        <td><Sym symbol={c.symbol} logo={c.logo} name={c.name} /></td>
                        <td className="r num">{price(c.price)}</td>
                        <td className={`r num ${(c.change ?? 0) >= 0 ? 'up' : 'down'}`}>{pct(c.change)}</td>
                        {b.cap ? <td className="r num hide-sm">{usd(c.cap)}</td> : null}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : <Empty>Unavailable right now.</Empty>}
          </Panel>
        ))}
      </div>
    </>
  );
}
