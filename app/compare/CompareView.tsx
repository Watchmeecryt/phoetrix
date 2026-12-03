'use client';
import { Loader } from '@/components/Brand';
import { CatBars } from '@/components/Chart';
import { MarketSelect } from '@/components/MarketSelect';
import { Pager, Panel, Seg, Skeleton, Tip } from '@/components/ui';
import { useApi } from '@/components/useApi';
import { num, pct, price, usd } from '@/lib/fmt';
import type { ComparePayload, Lead, VenueMarket } from '@/lib/compareTypes';
import { VENUE_BY_ID, VENUE_GROUPS, type VenueId } from '@/lib/venues';
import { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { ShareCardButton } from '@/components/ShareCard';

const PAGE = 8;
type Scope = 'all' | 'token';

function Logo({ id, size = 20 }: { id: VenueId; size?: number }) {
  const v = VENUE_BY_ID[id];
  return <img src={v.logo} alt="" width={size} height={size} className={`venue-logo${size >= 32 ? ' lg' : ''}`} />;
}
function Name({ id }: { id: VenueId }) {
  return <span className="vname"><Logo id={id} /><span className="trunc">{VENUE_BY_ID[id].name}</span></span>;
}
function bps(n: number | null | undefined, d = 2) {
  return n == null || !Number.isFinite(n) ? '—' : `${n.toFixed(d)}`;
}
function yr(n: number | null | undefined) {
  return n == null || !Number.isFinite(n) ? '—' : `${n >= 0 ? '+' : ''}${n.toFixed(2)}%`;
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
/** Rank of one venue among the venues that report this figure (1 = highest). */
function rankOf(rows: VenueMarket[], venue: VenueId, pick: (r: VenueMarket) => number | null | undefined) {
  const vals = rows.map((r) => ({ v: r.venue, x: pick(r) })).filter((r): r is { v: VenueId; x: number } => r.x != null && Number.isFinite(r.x) && r.x !== 0);
  vals.sort((a, b) => b.x - a.x);
  const i = vals.findIndex((r) => r.v === venue);
  return i < 0 ? null : { rank: i + 1, of: vals.length, value: vals[i].x };
}
function XLink({ id }: { id: VenueId }) {
  const h = VENUE_BY_ID[id].x;
  return <a className="vx" href={`https://x.com/${h}`} target="_blank" rel="noopener noreferrer" title={`@${h} on X`}><svg viewBox="0 0 24 24" width="12" height="12" aria-hidden="true"><path fill="currentColor" d="M18.2 2.2h3.3l-7.2 8.3 8.5 11.3h-6.7l-5.2-6.8-6 6.8H1.6l7.7-8.8L1.2 2.2h6.8l4.7 6.2 5.5-6.2Zm-1.2 17.6h1.8L7.1 4H5.2l11.8 15.8Z" /></svg><span className="trunc">@{h}</span></a>;
}

const BPS = 'A basis point is 0.01%. 10 bps = 0.10%.';

function ShareRows({ title, rows, pick, tip, empty = 'No figures for this market.' }: { title: string; rows: VenueMarket[]; pick: (r: VenueMarket) => number; tip: string; empty?: string }) {
  const list = rows.filter((r) => pick(r) > 0).sort((a, b) => pick(b) - pick(a));
  const total = list.reduce((s, r) => s + pick(r), 0);
  return (
    <div className="sh-block">
      <div className="sh-title">{title}<Tip text={tip} /></div>
      {!list.length ? <div className="empty">{empty}</div> : list.map((r, i) => {
        const share = total ? (pick(r) / total) * 100 : 0;
        const ph = r.venue === 'phoenix';
        const split = r.longOiUsd != null && r.shortOiUsd != null && title === 'Open interest' && r.longOiUsd + r.shortOiUsd > 0 ? r : null;
        return (
          <div key={r.venue} className={`sh-row${ph ? ' ph' : ''}`}>
            <span className="rk">#{i + 1}</span>
            <Name id={r.venue} />
            <span className="bar"><i style={{ width: `${Math.max(1, share)}%` }} /></span>
            <span className="pc">{share.toFixed(share < 1 ? 2 : 1)}%</span>
            <span className="val">{usd(pick(r))}</span>
            {split ? (
              <div className="sh-split">
                <span className="lbl">Long {usd(split.longOiUsd!)}</span>
                <span className="sbar"><i className="l" style={{ width: `${(split.longOiUsd! / (split.longOiUsd! + split.shortOiUsd!)) * 100}%` }} /><i className="s" /></span>
                <span className="lbl">Short {usd(split.shortOiUsd!)}</span>
              </div>
            ) : null}
          </div>
        );
      })}
    </div>
  );
}

export function CompareView({ initial, symbolParam, initialScope = 'token' }: { initial: ComparePayload | null; symbolParam?: string; initialScope?: Scope }) {
  const router = useRouter();
  const [scope, setScope] = useState<Scope>(initialScope);
  const [symbol, setSymbol] = useState(symbolParam || (initial?.scope === 'all' ? 'BTC' : initial?.selected) || 'BTC');
  const [fPage, setFPage] = useState(1);
  const [gPage, setGPage] = useState(1);
  const url = scope === 'all' ? '/api/compare?scope=all' : `/api/compare?symbol=${encodeURIComponent(symbol)}`;
  const initialOk = initial && ((initialScope === 'all' && initial.scope === 'all' && scope === 'all') || (initialScope !== 'all' && initial.scope !== 'all' && scope === 'token' && symbol === (initial.selected ?? 'BTC')));
  const { data, error } = useApi<ComparePayload>(url, {
    initial: initialOk ? initial ?? undefined : undefined,
    every: 30000,
  });
  const markets = useMemo(() => (data?.markets ?? initial?.markets ?? []).map((m) => ({ symbol: m.symbol, name: m.name ?? m.symbol, logo: m.logo, sector: m.sector })), [data?.markets, initial?.markets]);
  const ready = data && ((scope === 'all' && data.scope === 'all') || (scope === 'token' && data.scope !== 'all'));

  const goScope = (next: Scope) => {
    setScope(next);
    setFPage(1);
    router.replace(next === 'all' ? '/compare' : `/compare?symbol=${encodeURIComponent(symbol)}`, { scroll: false });
  };
  const goSymbol = (s: string) => {
    setSymbol(s);
    setFPage(1);
    if (scope === 'token') router.replace(`/compare?symbol=${encodeURIComponent(s)}`, { scroll: false });
  };

  if (!ready) {
    return error ? <Panel title="Compare exchanges"><div className="empty">{error}</div></Panel> : <Panel title="Compare exchanges"><Skeleton rows={12} /></Panel>;
  }

  const all = scope === 'all';
  const rows = data.rows;
  const volBest = bestOf(rows, (r) => r.volume24h, 'max');
  const oiBest = bestOf(rows, (r) => r.oiUsd, 'max');
  const sprBest = bestOf(rows, (r) => r.book?.spreadBps, 'min');
  const d25Best = bestOf(rows, (r) => r.book?.depth25, 'max');
  const cost = (r: VenueMarket, slip: number | null | undefined, size: number) => slip == null || !r.fees ? null : size * (r.fees.takerBps + slip) / 10_000;
  const c100Best = bestOf(rows, (r) => cost(r, r.book?.slip100k, 100_000), 'min');
  const bookRows = rows.filter((r) => r.book);
  const quoteOnly = (r: VenueMarket) => !!r.book && r.book.depth25 == null;
  const noted = rows.filter((r) => r.bookNote);
  const dep = (r: VenueMarket, v: number | null | undefined) => (v != null ? usd(v) : quoteOnly(r) ? <span className="muted" title={r.bookNote ?? ''}>Quotes only</span> : <span title={r.bookNote ?? ''}>—</span>);
  const slip = (r: VenueMarket, v: number | null | undefined) => (v != null ? `${bps(v)} bps` : quoteOnly(r) ? <span className="muted" title={r.bookNote ?? ''}>Quotes only</span> : <span title={r.bookNote ?? ''}>—</span>);
  const depthData = (['10', '25', '50'] as const).map((band) => {
    const row: Record<string, string | number> = { name: `±${band} bps` };
    for (const r of bookRows) { const v = r.book![`depth${band}`]; if (v != null) row[r.venue] = v; }
    return row;
  });
  const depthSeries = bookRows.filter((r) => r.book!.depth25 != null).map((r) => ({ key: r.venue, name: VENUE_BY_ID[r.venue].name, color: VENUE_BY_ID[r.venue].color }));
  const wide = bookRows.filter((r) => r.book!.spreadBps > 1000);
  const spreadBars = bookRows.filter((r) => r.book!.spreadBps <= 1000).map((r) => ({ name: VENUE_BY_ID[r.venue].name, value: r.book!.spreadBps, color: VENUE_BY_ID[r.venue].color }));

  const ph = rows.find((r) => r.venue === 'phoenix');
  const rkOi = rankOf(rows, 'phoenix', (r) => r.oiUsd);
  const rkVol = rankOf(rows, 'phoenix', (r) => r.volume24h);
  const rkFund = rankOf(rows, 'phoenix', (r) => r.fundingYearly);

  const fundRows = rows.filter((r) => r.fundingYearly != null && Number.isFinite(r.fundingYearly)).sort((a, b) => b.fundingYearly! - a.fundingYearly!);
  const lines = [
    ...fundRows.map((r) => ({ kind: 'row' as const, r })),
    ...rows.filter((r) => !fundRows.includes(r)).map((r) => ({ kind: 'nofund' as const, r })),
    ...data.notListed.map((v) => ({ kind: 'none' as const, v })),
  ];
  const fPages = Math.max(1, Math.ceil(lines.length / PAGE));
  const fp = Math.min(fPage, fPages);
  const fSlice = lines.slice((fp - 1) * PAGE, fp * PAGE);
  const hi = fundRows[0];
  const lo = fundRows.length > 1 ? fundRows[fundRows.length - 1] : null;
  const gapNow = hi && lo ? hi.fundingYearly! - lo.fundingYearly! : null;

  const gaps = data.gaps;
  const gPages = Math.max(1, Math.ceil(gaps.length / PAGE));
  const gp = Math.min(gPage, gPages);

  const rankMetrics = all
    ? [
        { l: 'Open interest', r: rkOi, v: ph ? usd(ph.oiUsd) : '—' },
        { l: '24h volume', r: rkVol, v: ph ? usd(ph.volume24h) : '—' },
      ]
    : [
        { l: 'Open interest', r: rkOi, v: ph ? usd(ph.oiUsd) : '—' },
        { l: '24h volume', r: rkVol, v: ph ? usd(ph.volume24h) : '—' },
        { l: 'Funding (highest first)', r: rkFund, v: yr(ph?.fundingYearly) + ' / yr' },
      ];

  return (
    <>
      <div className="hero">
        <div>
          <h2>Compare exchanges</h2>
          <p>{all
            ? 'Phoenix against other on-chain perp venues and the big centralized exchanges, across every market they list. Volume and open interest totals, then each venue’s share and rank.'
            : 'Phoenix against other on-chain perp venues and the big centralized exchanges, on the markets they share. Volume, open interest and funding first, then order books, fees and every figure.'}</p>
        </div>
        <div className="hero-actions">
          <Seg
            label="Compare by"
            value={scope}
            options={[{ v: 'all' as const, l: 'All markets' }, { v: 'token' as const, l: 'Per token' }]}
            onChange={goScope}
          />
          {all ? null : <MarketSelect markets={markets} value={symbol} onChange={goSymbol} label="Compare market" />}
          {all ? null : <ShareCardButton symbol={data.selected} kind="compare" />}
          {all ? null : <Link className="btn" href={`/alerts?symbol=${encodeURIComponent(data.selected)}`}>Set an alert</Link>}
        </div>
      </div>

      <section className={`rank-strip${all ? ' cols-2' : ''}`} aria-label="Phoenix rank">
        {ph ? (
          <>
            {rankMetrics.map((m) => (
              <div key={m.l} className="rk-card">
                <div className="l">{m.l}</div>
                <div className="rkv">{m.r ? <><b>#{m.r.rank}</b><span> of {m.r.of}</span></> : <span className="muted">Not reported</span>}</div>
                <div className="s trunc">Phoenix · {m.v}</div>
              </div>
            ))}
          </>
        ) : <div className="rk-card wide"><div className="l">Phoenix</div><div className="s">{all ? 'Phoenix figures are not available right now.' : `Phoenix does not list ${data.selected}.`}</div></div>}
      </section>

      <div className="who-leads">
        {data.leads.map((l: Lead) => (
          <div key={l.metric} className="who-card">
            <div className="l">{l.metric}</div>
            <div className="v"><Logo id={l.venue} /><span className="trunc">{VENUE_BY_ID[l.venue].name}</span></div>
            <div className="s">{l.value}</div>
          </div>
        ))}
      </div>

      <Panel
        title={all ? 'Share of open interest and volume · All markets' : `Share of open interest and volume · ${data.selected}`}
        tip={all
          ? 'Each venue’s share of the total across every market it lists. Phoenix is in orange. Variational’s open interest is its traders’ long plus short positions, with the split underneath. Venues that do not publish a full open-interest snapshot are left out of that ranking.'
          : 'Each venue’s share of the total across the venues that list this market. Phoenix is in orange. Variational’s open interest is its traders’ long plus short positions, with the split underneath.'}
        pad expandable
      >
        <div className="grid g-2">
          <ShareRows title="Open interest" rows={rows} pick={(r) => r.oiUsd} tip="Open interest in US dollars. Variational shows the long and short split of its traders’ positions." empty={all ? 'No figures to show.' : 'No figures for this market.'} />
          <ShareRows title="24h volume" rows={rows} pick={(r) => r.volume24h} tip="Traded value over the last 24 hours, in US dollars." empty={all ? 'No figures to show.' : 'No figures for this market.'} />
        </div>
      </Panel>

      {all ? null : (
      <div className="grid g-2">
        <Panel title={`Funding leaderboard · ${data.selected}`} tip="Yearly funding on this market, highest first. Positive: longs pay shorts. Negative: shorts pay longs. Each rate is converted from the venue’s own interval (1h or 8h) to a year." expandable>
          <div className="tbl-wrap">
            <table className="tbl slim">
              <thead>
                <tr><th>Venue</th><th className="r">Funding / year</th><th className="r">Per hour</th><th className="r">Who pays</th></tr>
              </thead>
              <tbody>
                {fSlice.map((ln) => {
                  if (ln.kind === 'none') return <tr key={ln.v}><td><Name id={ln.v} /></td><td className="r muted" colSpan={3}>Not listed</td></tr>;
                  if (ln.kind === 'nofund') return <tr key={ln.r.venue}><td><Name id={ln.r.venue} /></td><td className="r muted" colSpan={3}>No funding reported</td></tr>;
                  const r = ln.r;
                  const longsPay = r.fundingYearly! >= 0;
                  return (
                    <tr key={r.venue} className={r.venue === 'phoenix' ? 'ph-row' : ''}>
                      <td><Name id={r.venue} /></td>
                      <td className={`r ${longsPay ? 'up' : 'down'}`}>{yr(r.fundingYearly)}</td>
                      <td className="r">{r.fundingHourly == null ? '—' : `${r.fundingHourly >= 0 ? '+' : ''}${r.fundingHourly.toFixed(4)}%`}</td>
                      <td className="r"><span className={`tag ${longsPay ? 'up' : 'down'}`}>{longsPay ? 'Longs pay' : 'Shorts pay'}</span></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <Pager page={fp} pages={fPages} total={lines.length} onPage={setFPage} unit="venues" />
        </Panel>

        <Panel title={`Funding spread · ${data.selected}`} tip="The gap between the venue with the lowest funding and the venue with the highest, per year. Going long where funding is lowest and short where it is highest earns the gap before fees. Rates move every hour." pad expandable>
          {hi && lo && gapNow != null ? (
            <div className="spread">
              <div className="sp-leg"><div className="l">Go long on</div><div className="v"><Logo id={lo.venue} /><span className="trunc">{VENUE_BY_ID[lo.venue].name}</span></div><div className={`s ${lo.fundingYearly! >= 0 ? 'up' : 'down'}`}>{yr(lo.fundingYearly)} / yr</div></div>
              <div className="sp-leg"><div className="l">Go short on</div><div className="v"><Logo id={hi.venue} /><span className="trunc">{VENUE_BY_ID[hi.venue].name}</span></div><div className={`s ${hi.fundingYearly! >= 0 ? 'up' : 'down'}`}>{yr(hi.fundingYearly)} / yr</div></div>
              <div className="sp-leg gap"><div className="l">Gap</div><div className="v">{gapNow.toFixed(2)}%</div><div className="s">per year, before fees</div></div>
            </div>
          ) : <div className="empty">Not enough venues report funding for this market.</div>}
        </Panel>
      </div>
      )}

      <Panel title="Where Phoenix funding differs most" tip="For each asset Phoenix lists, the other venue whose yearly funding is furthest from Phoenix’s. Venues that don’t report funding in bulk are left out, and so are markets with under $10k open interest." expandable>
        {!gaps.length ? <div className="empty">No funding gaps to show yet.</div> : (
          <>
            <div className="tbl-wrap">
              <table className="tbl slim">
                <thead>
                  <tr><th>Asset</th><th className="r">Phoenix / yr</th><th>Compared with</th><th className="r">Their rate / yr</th><th className="r">Gap / yr</th><th>Long on</th><th>Short on</th></tr>
                </thead>
                <tbody>
                  {gaps.slice((gp - 1) * PAGE, gp * PAGE).map((g) => (
                    <tr key={g.symbol}>
                      <td><span className="vname">{g.logo ? <img src={g.logo} alt="" width={20} height={20} className="venue-logo" /> : null}<span className="trunc">{g.symbol}</span></span></td>
                      <td className={`r ${g.phoenixYearly >= 0 ? 'up' : 'down'}`}>{yr(g.phoenixYearly)}</td>
                      <td><Name id={g.otherVenue} /></td>
                      <td className={`r ${g.otherYearly >= 0 ? 'up' : 'down'}`}>{yr(g.otherYearly)}</td>
                      <td className="r best-cell">{g.gapYearly.toFixed(2)}%</td>
                      <td><Name id={g.longVenue} /></td>
                      <td><Name id={g.shortVenue} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pager page={gp} pages={gPages} total={gaps.length} onPage={setGPage} unit="assets" />
          </>
        )}
      </Panel>

      {VENUE_GROUPS.map((g) => {
        const list = data.venues.filter((v) => VENUE_BY_ID[v.venue].group === g.id);
        if (!list.length) return null;
        return (
          <section key={g.id}>
            <h3 className="venue-group">{g.label}</h3>
            <div className="venue-cards">
              {list.map((v) => {
                const meta = VENUE_BY_ID[v.venue];
                const absent = !all && data.notListed.includes(v.venue);
                return (
                  <div key={v.venue} className={`venue-card${v.venue === 'phoenix' ? ' ph' : ''}`}>
                    <div className="vh">
                      <Logo id={v.venue} size={36} />
                      <div className="vt"><a className="trunc" href={meta.site} target="_blank" rel="noopener noreferrer">{meta.name}</a><XLink id={v.venue} /></div>
                      {absent ? <span className="badge">Not listed</span> : null}
                      <ShareCardButton kind="venue" venue={v.venue} className="x-btn" label="" />
                    </div>
                    <div className="meta">
                      <div><div className="l">24h volume</div><div className="v">{usd(v.volume24h)}</div></div>
                      <div><div className="l">Open interest</div><div className="v">{v.oiUsd == null ? '—' : usd(v.oiUsd)}</div></div>
                      <div><div className="l">Markets</div><div className="v">{num(v.marketCount, 0)}</div></div>
                      {v.rwaCount != null ? <div><div className="l">RWA markets</div><div className="v">{num(v.rwaCount, 0)}</div></div> : null}
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        );
      })}

      {all ? null : (
      <section>
        <h3 className="venue-group">Order book depth, fees and all figures</h3>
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
                        <td className="r">{r.book ? dep(r, r.book.depth10) : '—'}</td>
                        <Cell win={r.venue === d25Best}>{r.book ? dep(r, r.book.depth25) : '—'}</Cell>
                        <td className="r">{r.book ? dep(r, r.book.depth50) : '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {spreadBars.length ? <div style={{ marginTop: 12 }}><CatBars height={180} fmt={(v) => `${v.toFixed(2)} bps`} data={spreadBars} colorBy={(_, i) => spreadBars[i]?.color} /></div> : null}
              {wide.map((r) => <p key={`w-${r.venue}`} className="src-note"><b>{VENUE_BY_ID[r.venue].name}:</b> its book is too sparse to chart ({bps(r.book!.spreadBps)} bps wide), so it is left off the bars.</p>)}
              {noted.map((r) => <p key={r.venue} className="src-note"><b>{VENUE_BY_ID[r.venue].name}:</b> {r.bookNote}</p>)}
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
                      <td className="r" title={r.fees?.source}>{r.fees ? <>{bps(r.fees.makerBps)} / {bps(r.fees.takerBps)} <Tip text={r.fees.source} /></> : '—'}</td>
                      <td className="r">{r.book ? slip(r, r.book.slip10k) : '—'}</td>
                      <td className="r">{r.book?.slip100k != null ? `${bps(r.book.slip100k)} bps` : '—'}</td>
                      <td className="r">{r.book ? slip(r, r.book.slip1m) : '—'}</td>
                      <Cell win={r.venue === c100Best}>{c == null ? '—' : usd(c)}</Cell>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <p className="src-note">Fees are labelled with their source. Slippage is versus mid, in basis points.</p>
          {noted.map((r) => <p key={r.venue} className="src-note"><b>{VENUE_BY_ID[r.venue].name}:</b> {r.bookNote}</p>)}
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
                  <Cell win={r.venue === oiBest}>{r.oiUsd > 0 ? usd(r.oiUsd) : '—'}</Cell>
                  <Cell win={r.venue === sprBest}>{r.book ? `${bps(r.book.spreadBps)} bps` : '—'}</Cell>
                  <Cell win={r.venue === d25Best}>{r.book ? dep(r, r.book.depth25) : '—'}</Cell>
                  <td className="r" title={r.fees?.source}>{r.fees ? <>{bps(r.fees.takerBps)} bps <Tip text={r.fees.source} /></> : '—'}</td>
                  <Cell win={r.venue === c100Best}>{cost(r, r.book?.slip100k, 100_000) == null ? '—' : usd(cost(r, r.book?.slip100k, 100_000)!)}</Cell>
                  <td className={`r ${r.fundingYearly == null ? '' : r.fundingYearly >= 0 ? 'up' : 'down'}`}>{yr(r.fundingYearly)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="src-note">Public venue APIs only. Fees and books are shown only where a venue provides them. Books are live snapshots; a figure is shown only when the venue returned it.</p>
      </Panel>
      </section>
      )}
    </>
  );
}
