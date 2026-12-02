'use client';
import { Loader } from '@/components/Brand';
import { CatBars, Donut } from '@/components/Chart';
import { MarketSelect } from '@/components/MarketSelect';
import { Panel, Skeleton, Tip } from '@/components/ui';
import { useApi } from '@/components/useApi';
import { num, pct, price, usd } from '@/lib/fmt';
import type { ComparePayload, Lead, VenueMarket } from '@/lib/compareTypes';
import { VENUE_BY_ID, VENUE_GROUPS, type VenueId } from '@/lib/venues';
import { useMemo, useState } from 'react';

function Logo({ id, size = 20 }: { id: VenueId; size?: number }) {
  const v = VENUE_BY_ID[id];
  return <img src={v.logo} alt="" width={size} height={size} className={`venue-logo${size >= 32 ? ' lg' : ''}`} />;
}
function Name({ id }: { id: VenueId }) {
  return <><Logo id={id} /><span>{VENUE_BY_ID[id].name}</span></>;
}
function bps(n: number | null | undefined, d = 2) {
  return n == null || !Number.isFinite(n) ? '—' : `${n.toFixed(d)}`;
}
function bestOf(rows: VenueMarket[], pick: (r: VenueMarket) => number | null | undefined, dir: 'min' | 'max') {
  let id: VenueId | null = null;
  let val = dir === 'min' ? Infinity : -Infinity;
  for (const r of rows) {
    const v = pick(r);
    if (v == null || !Number.isFinite(v)) continue;
    if (dir === 'min' ? v < val : v > val) { val = v; id = r.venue; }
  }
  return id;
}
function Cell({ children, win }: { children: React.ReactNode; win?: boolean }) {
  return <td className={`r${win ? ' best-cell' : ''}`}>{children}</td>;
}

const BPS = 'A basis point is 0.01%. 10 bps = 0.10%.';

export function CompareView({ initial }: { initial: ComparePayload | null }) {
  const [symbol, setSymbol] = useState(initial?.selected ?? 'BTC');
  const { data, error } = useApi<ComparePayload>(`/api/compare?symbol=${encodeURIComponent(symbol)}`, {
    initial: symbol === (initial?.selected ?? 'BTC') ? initial ?? undefined : undefined,
    every: 30000,
  });
  const markets = useMemo(() => (data?.markets ?? initial?.markets ?? []).map((m) => ({ symbol: m.symbol, name: m.name ?? m.symbol, logo: m.logo, sector: m.sector })), [data?.markets, initial?.markets]);

  if (!data) {
    return error ? <Panel title="Compare exchanges"><div className="empty">{error}</div></Panel> : <Panel title="Compare exchanges"><Skeleton rows={12} /></Panel>;
  }

  const rows = data.rows;
  const volBest = bestOf(rows, (r) => r.volume24h, 'max');
  const oiBest = bestOf(rows, (r) => r.oiUsd, 'max');
  const sprBest = bestOf(rows, (r) => r.book?.spreadBps, 'min');
  const d25Best = bestOf(rows, (r) => r.book?.depth25, 'max');
  const cost = (r: VenueMarket, slip: number | null | undefined, size: number) => slip == null ? null : size * (r.fees.takerBps + slip) / 10_000;
  const c100Best = bestOf(rows, (r) => cost(r, r.book?.slip100k, 100_000), 'min');
  const fundBest = bestOf(rows, (r) => r.fundingHourly, 'min');
  const volTot = rows.reduce((s, r) => s + r.volume24h, 0);
  const oiTot = rows.reduce((s, r) => s + r.oiUsd, 0);
  const donutVol = rows.map((r) => ({ name: VENUE_BY_ID[r.venue].name, value: r.volume24h, color: VENUE_BY_ID[r.venue].color }));
  const donutOi = rows.map((r) => ({ name: VENUE_BY_ID[r.venue].name, value: r.oiUsd, color: VENUE_BY_ID[r.venue].color }));
  const bookRows = rows.filter((r) => r.book);
  const depthData = (['10', '25', '50'] as const).map((band) => {
    const row: Record<string, string | number> = { name: `±${band} bps` };
    for (const r of bookRows) row[r.venue] = r.book![`depth${band}`];
    return row;
  });
  const depthSeries = bookRows.map((r) => ({ key: r.venue, name: VENUE_BY_ID[r.venue].name, color: VENUE_BY_ID[r.venue].color }));
  const spreadBars = bookRows.map((r) => ({ name: VENUE_BY_ID[r.venue].name, value: r.book!.spreadBps, color: VENUE_BY_ID[r.venue].color }));

  return (
    <>
      <div className="hero">
        <div>
          <h2>Compare exchanges</h2>
          <p>Phoenix against other on-chain perp venues and the big centralized exchanges, on the markets they share — volume, open interest, book depth, fees and funding, from each venue’s public API.</p>
        </div>
        <MarketSelect markets={markets} value={symbol} onChange={setSymbol} label="Compare market" />
      </div>

      <div className="who-leads">
        {data.leads.map((l: Lead) => (
          <div key={l.metric} className="who-card">
            <div className="l">{l.metric}</div>
            <div className="v"><Logo id={l.venue} /><span>{VENUE_BY_ID[l.venue].name}</span></div>
            <div className="s">{l.value}</div>
          </div>
        ))}
      </div>

      {VENUE_GROUPS.map((g) => {
        const list = data.venues.filter((v) => VENUE_BY_ID[v.venue].group === g.id);
        if (!list.length) return null;
        return (
          <section key={g.id}>
            <h3 className="venue-group">{g.label}</h3>
            <div className="venue-cards">
              {list.map((v) => {
                const meta = VENUE_BY_ID[v.venue];
                return (
                  <div key={v.venue} className="venue-card">
                    <div className="vh"><Logo id={v.venue} size={36} /><span>{meta.name}</span></div>
                    <div className="meta">
                      <div><div className="l">24h volume</div><div className="v">{usd(v.volume24h)}</div></div>
                      <div><div className="l">Open interest</div><div className="v">{usd(v.oiUsd)}</div></div>
                      <div><div className="l">Markets</div><div className="v">{num(v.marketCount, 0)}</div></div>
                      {v.rwaCount != null ? <div><div className="l">RWA markets</div><div className="v">{num(v.rwaCount, 0)}</div></div> : null}
                      <div>
                        <div className="l">Maker / taker <Tip text={`${v.fees.source}. A basis point is 0.01%.`} /></div>
                        <div className="v">{bps(v.fees.makerBps)} / {bps(v.fees.takerBps)} bps</div>
                      </div>
                    </div>
                    <p className="src-note">{v.fees.source}</p>
                  </div>
                );
              })}
            </div>
          </section>
        );
      })}

      <div className="grid g-2">
        <Panel title="Volume and open interest" tip="24-hour traded value and current open interest on this market, per venue. The bar is each venue’s share of the total shown." pad expandable>
          {!rows.length ? <Loader label="Loading venues…" height={240} /> : (
            <>
              <ul className="cmp-legend">{rows.map((r) => <li key={r.venue}><Logo id={r.venue} />{VENUE_BY_ID[r.venue].name}</li>)}</ul>
              <div className="tbl-wrap">
                <table className="tbl slim">
                  <thead>
                    <tr>
                      <th>Venue</th>
                      <th className="r">24h volume</th>
                      <th className="r">Share</th>
                      <th className="r">Open interest</th>
                      <th className="r">Share</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((r) => (
                      <tr key={r.venue}>
                        <td><span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}><Name id={r.venue} /></span></td>
                        <Cell win={r.venue === volBest}>{usd(r.volume24h)}</Cell>
                        <td className="r">{volTot ? pct((r.volume24h / volTot) * 100, 1, false) : '—'}</td>
                        <Cell win={r.venue === oiBest}>{usd(r.oiUsd)}</Cell>
                        <td className="r">{oiTot ? pct((r.oiUsd / oiTot) * 100, 1, false) : '—'}</td>
                      </tr>
                    ))}
                    <tr>
                      <td>Total</td>
                      <td className="r">{usd(volTot)}</td>
                      <td />
                      <td className="r">{usd(oiTot)}</td>
                      <td />
                    </tr>
                  </tbody>
                </table>
              </div>
              <div style={{ marginTop: 12 }}>
                <div className="l muted" style={{ fontSize: 11, fontWeight: 700, letterSpacing: '.06em', textTransform: 'uppercase', marginBottom: 6 }}>Volume share</div>
                <div className="share-bar">{rows.map((r) => <span key={r.venue} style={{ width: `${volTot ? (r.volume24h / volTot) * 100 : 0}%`, background: VENUE_BY_ID[r.venue].color }} title={VENUE_BY_ID[r.venue].name} />)}</div>
              </div>
            </>
          )}
        </Panel>
        <Panel title="Share" tip="How this market’s 24h volume and open interest split across the venues that list it." pad expandable>
          <div className="grid g-2">
            <Donut height={200} fmt={(v) => usd(v)} center="Vol" sub="24h" data={donutVol} />
            <Donut height={200} fmt={(v) => usd(v)} center="OI" sub="now" data={donutOi} />
          </div>
        </Panel>
      </div>

      <div className="grid g-2">
        <Panel title="Liquidity" tip={`Spread and depth from each venue’s public order book. Depth is the notional sitting within a given distance of mid. ${BPS}`} pad expandable>
          {!rows.some((r) => r.book) ? <div className="empty">No book data for this market yet.</div> : (
            <>
              <div className="tbl-wrap">
                <table className="tbl slim">
                  <thead>
                    <tr>
                      <th>Venue</th>
                      <th className="r">Spread <Tip text={BPS} /></th>
                      <th className="r">±10 bps</th>
                      <th className="r">±25 bps</th>
                      <th className="r">±50 bps</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((r) => (
                      <tr key={r.venue}>
                        <td><span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}><Name id={r.venue} /></span></td>
                        <Cell win={r.venue === sprBest}>{r.book ? `${bps(r.book.spreadBps)} bps` : '—'}</Cell>
                        <td className="r">{r.book ? usd(r.book.depth10) : '—'}</td>
                        <Cell win={r.venue === d25Best}>{r.book ? usd(r.book.depth25) : '—'}</Cell>
                        <td className="r">{r.book ? usd(r.book.depth50) : '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {spreadBars.length ? <div style={{ marginTop: 12 }}><CatBars height={180} fmt={(v) => `${v.toFixed(2)} bps`} data={spreadBars} colorBy={(_, i) => spreadBars[i]?.color} /></div> : null}
            </>
          )}
        </Panel>
        <Panel title="Depth by band" tip="Notional available within ±10, ±25 and ±50 basis points of mid, from each live book." pad expandable>
          {bookRows.length ? <CatBars height={280} fmt={(v) => usd(v)} data={depthData} series={depthSeries} /> : <div className="empty" style={{ height: 280 }}>No depth to chart.</div>}
        </Panel>
      </div>

      <div className="grid g-2">
        <Panel title="Cost to trade" tip={`Taker fee plus estimated slippage from walking the public book. If the book cannot fill the size, that cell is left blank. ${BPS}`} pad expandable>
          <div className="tbl-wrap">
            <table className="tbl slim">
              <thead>
                <tr>
                  <th>Venue</th>
                  <th className="r">Maker / taker <Tip text={BPS} /></th>
                  <th className="r">Slip $10k</th>
                  <th className="r">Slip $100k</th>
                  <th className="r">Slip $1M</th>
                  <th className="r">$100k cost</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => {
                  const c = cost(r, r.book?.slip100k, 100_000);
                  return (
                    <tr key={r.venue}>
                      <td><span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}><Name id={r.venue} /></span></td>
                      <td className="r" title={r.fees.source}>{bps(r.fees.makerBps)} / {bps(r.fees.takerBps)} <Tip text={r.fees.source} /></td>
                      <td className="r">{r.book?.slip10k != null ? `${bps(r.book.slip10k)} bps` : '—'}</td>
                      <td className="r">{r.book?.slip100k != null ? `${bps(r.book.slip100k)} bps` : '—'}</td>
                      <td className="r">{r.book?.slip1m != null ? `${bps(r.book.slip1m)} bps` : '—'}</td>
                      <Cell win={r.venue === c100Best}>{c == null ? '—' : usd(c)}</Cell>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <p className="src-note">Fees are labelled with their source. Slippage is versus mid, in basis points.</p>
        </Panel>
        <Panel title="Funding" tip="Current hourly funding rate and the same rate expressed over a year (hourly × 24 × 365). Positive means longs pay shorts." pad expandable>
          <div className="tbl-wrap">
            <table className="tbl slim">
              <thead>
                <tr>
                  <th>Venue</th>
                  <th className="r">1h</th>
                  <th className="r">Yearly</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.venue}>
                    <td><span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}><Name id={r.venue} /></span></td>
                    <Cell win={r.venue === fundBest}>{r.fundingHourly == null ? '—' : `${r.fundingHourly >= 0 ? '+' : ''}${r.fundingHourly.toFixed(4)}%`}</Cell>
                    <td className={`r ${r.fundingYearly == null ? '' : r.fundingYearly >= 0 ? 'up' : 'down'}`}>{r.fundingYearly == null ? '—' : `${r.fundingYearly >= 0 ? '+' : ''}${r.fundingYearly.toFixed(2)}%`}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Panel>
      </div>

      <Panel title={`All figures · ${data.selected}`} tip="Every figure that is actually available for this market. The best value in each column is highlighted. Missing figures mean that venue did not return the data." expandable>
        <div className="tbl-wrap">
          <table className="tbl slim">
            <thead>
              <tr>
                <th>Venue</th>
                <th className="r">Mark</th>
                <th className="r">24h volume</th>
                <th className="r">Open interest</th>
                <th className="r">Spread</th>
                <th className="r">±25 bps depth</th>
                <th className="r">Taker</th>
                <th className="r">$100k cost</th>
                <th className="r">Funding / year</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.venue}>
                  <td><span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}><Name id={r.venue} /></span></td>
                  <td className="r">{price(r.mark)}</td>
                  <Cell win={r.venue === volBest}>{usd(r.volume24h)}</Cell>
                  <Cell win={r.venue === oiBest}>{usd(r.oiUsd)}</Cell>
                  <Cell win={r.venue === sprBest}>{r.book ? `${bps(r.book.spreadBps)} bps` : '—'}</Cell>
                  <Cell win={r.venue === d25Best}>{r.book ? usd(r.book.depth25) : '—'}</Cell>
                  <td className="r" title={r.fees.source}>{bps(r.fees.takerBps)} bps <Tip text={r.fees.source} /></td>
                  <Cell win={r.venue === c100Best}>{cost(r, r.book?.slip100k, 100_000) == null ? '—' : usd(cost(r, r.book?.slip100k, 100_000)!)}</Cell>
                  <Cell win={r.venue === fundBest}>{r.fundingYearly == null ? '—' : `${r.fundingYearly.toFixed(2)}%`}</Cell>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="src-note">Phoenix, Hyperliquid, Lighter and Extended public APIs only. Books are live snapshots; a figure is shown only when the venue returned it.</p>
      </Panel>
    </>
  );
}
