import { ImageResponse } from 'next/og';
import { readFileSync } from 'node:fs';
import { getCompare } from '@/lib/server/compare';
import { rankIn } from '@/lib/rank';
import { VENUE_BY_ID } from '@/lib/venues';
import type { ComparePayload, VenueMarket } from '@/lib/compareTypes';
export const dynamic = 'force-dynamic';

const ORANGE = '#FF7A00';
const W = 1200, H = 675;
let logo: string | null = null;
function logoUri() {
  if (!logo) { try { logo = `data:image/png;base64,${readFileSync(`${process.cwd()}/public/logo.png`).toString('base64')}`; } catch { logo = ''; } }
  return logo;
}
const usd = (n: number) => (n >= 1e9 ? `$${(n / 1e9).toFixed(2)}B` : n >= 1e6 ? `$${(n / 1e6).toFixed(2)}M` : n >= 1e3 ? `$${(n / 1e3).toFixed(1)}K` : `$${n.toFixed(0)}`);
const yr = (n: number | null | undefined) => (n == null ? '—' : `${n >= 0 ? '+' : ''}${n.toFixed(2)}%`);
const px = (n: number) => `$${n >= 100 ? n.toLocaleString('en-US', { maximumFractionDigits: 2 }) : n.toPrecision(5)}`;

function Frame({ title, sub, children }: { title: string; sub: string; children: React.ReactNode }) {
  const l = logoUri();
  return (
    <div style={{ width: W, height: H, display: 'flex', flexDirection: 'column', background: '#0b0b0d', color: '#f4f4f5', padding: 44, fontFamily: 'sans-serif', borderTop: `8px solid ${ORANGE}` }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <div style={{ display: 'flex', alignItems: 'center' }}>
          {l ? <img src={l} width={44} height={44} style={{ borderRadius: 10, marginRight: 14 }} /> : null}
          <div style={{ display: 'flex', fontSize: 30, fontWeight: 800, letterSpacing: 1 }}>PHOETRIX</div>
        </div>
        <div style={{ display: 'flex', fontSize: 20, color: '#9a9aa3' }}>{sub}</div>
      </div>
      <div style={{ display: 'flex', fontSize: 50, fontWeight: 800, marginTop: 12, color: '#fff' }}>{title}</div>
      <div style={{ display: 'flex', flexDirection: 'column', flex: 1, marginTop: 12, overflow: 'hidden' }}>{children}</div>
      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 18, color: '#7c7c86', marginTop: 10 }}>
        <div style={{ display: 'flex' }}>Phoenix perps on Solana · public venue data · not financial advice</div>
        <div style={{ display: 'flex' }}>phoetrix</div>
      </div>
    </div>
  );
}

function Tile({ label, rank, of, value }: { label: string; rank: number | null; of: number | null; value: string }) {
  const first = rank === 1;
  return (
    <div style={{ display: 'flex', flexDirection: 'column', flex: 1, background: first ? 'rgba(255,122,0,0.16)' : '#15151a', border: `2px solid ${first ? ORANGE : '#2a2a31'}`, borderRadius: 14, padding: '14px 24px', marginRight: 16 }}>
      <div style={{ display: 'flex', fontSize: 20, color: '#9a9aa3', textTransform: 'uppercase', letterSpacing: 1 }}>{label}</div>
      <div style={{ display: 'flex', alignItems: 'baseline', marginTop: 8 }}>
        <div style={{ display: 'flex', fontSize: 64, fontWeight: 800, color: ORANGE }}>{rank ? `#${rank}` : '—'}</div>
        <div style={{ display: 'flex', fontSize: 26, color: '#9a9aa3', marginLeft: 10 }}>{of ? `of ${of}` : 'not reported'}</div>
      </div>
      <div style={{ display: 'flex', fontSize: 24, color: '#d4d4d8', marginTop: 4 }}>{value}</div>
    </div>
  );
}

function ranksCard(c: ComparePayload, kind: string) {
  const ph = c.rows.find((r) => r.venue === 'phoenix');
  const pos = (f: (r: VenueMarket) => number | null | undefined, dir: 'asc' | 'desc') => rankIn(c.rows.map((r) => ({ venue: r.venue, x: f(r) })).filter((x) => x.x != null && x.x !== 0), 'phoenix', dir);
  const oi = pos((r) => r.oiUsd, 'desc'), vol = pos((r) => r.volume24h, 'desc'), fu = pos((r) => r.fundingYearly, 'desc');
  const venues = c.rows.length;
  return (
    <Frame title={`Phoenix on ${c.selected}`} sub={kind === 'market' ? 'Market snapshot' : `vs ${Math.max(0, venues - 1)} other venues`}>
      <div style={{ display: 'flex' }}>
        <Tile label="Open interest" rank={oi?.rank ?? null} of={oi?.of ?? null} value={ph ? usd(ph.oiUsd) : '—'} />
        <Tile label="24h volume" rank={vol?.rank ?? null} of={vol?.of ?? null} value={ph ? usd(ph.volume24h) : '—'} />
        <div style={{ display: 'flex', flex: 1, marginRight: -16 }}><Tile label="Funding (highest first)" rank={fu?.rank ?? null} of={fu?.of ?? null} value={ph ? `${yr(ph.fundingYearly)} / yr` : '—'} /></div>
      </div>
      <div style={{ display: 'flex', marginTop: 18, background: '#15151a', border: '2px solid #2a2a31', borderRadius: 14, padding: '16px 28px', justifyContent: 'space-between' }}>
        {[['Mark price', ph ? px(ph.mark) : '—'], ['Funding per hour', ph?.fundingHourly != null ? `${ph.fundingHourly >= 0 ? '+' : ''}${ph.fundingHourly.toFixed(4)}%` : '—'], ['Spread', ph?.book ? `${ph.book.spreadBps.toFixed(2)} bps` : '—'], ['Taker fee', ph?.fees ? `${ph.fees.takerBps.toFixed(1)} bps` : '—']].map(([l, v]) => (
          <div key={l} style={{ display: 'flex', flexDirection: 'column' }}>
            <div style={{ display: 'flex', fontSize: 20, color: '#9a9aa3' }}>{l}</div>
            <div style={{ display: 'flex', fontSize: 38, fontWeight: 700, marginTop: 4 }}>{v}</div>
          </div>
        ))}
      </div>
      <div style={{ display: 'flex', marginTop: 16, fontSize: 22, color: '#d4d4d8' }}>
        {ph && c.notListed.length + venues > 0 ? `Compared across ${venues} venues that list ${c.selected}. Updated ${new Date(c.at).toUTCString().slice(5, 22)} UTC.` : ''}
      </div>
    </Frame>
  );
}

type Bar = { venue: string; label: string; value: number; text: string };
function barsCard(title: string, sub: string, bars: Bar[], note: string) {
  const shown = (() => {
    const s = bars.slice(0, 7);
    const ph = bars.find((b) => b.venue === 'phoenix');
    if (ph && !s.includes(ph)) s[s.length - 1] = ph;
    return s;
  })();
  const max = Math.max(...shown.map((b) => Math.abs(b.value)), 1e-9);
  return (
    <Frame title={title} sub={sub}>
      <div style={{ display: 'flex', flexDirection: 'column', flex: 1, justifyContent: 'center' }}>
        {shown.map((b) => {
          const ph = b.venue === 'phoenix';
          return (
            <div key={b.venue} style={{ display: 'flex', alignItems: 'center', height: 46 }}>
              <div style={{ display: 'flex', width: 210, fontSize: 26, fontWeight: ph ? 800 : 500, color: ph ? ORANGE : '#d4d4d8' }}>{b.label}</div>
              <div style={{ display: 'flex', flex: 1, height: 26, background: '#1b1b21', borderRadius: 6 }}>
                <div style={{ display: 'flex', width: `${Math.max(1.5, (Math.abs(b.value) / max) * 100)}%`, height: 26, borderRadius: 6, background: ph ? ORANGE : b.value < 0 ? '#ef4444' : '#6b7280' }} />
              </div>
              <div style={{ display: 'flex', width: 190, justifyContent: 'flex-end', fontSize: 26, fontWeight: 700, color: ph ? ORANGE : '#f4f4f5' }}>{b.text}</div>
            </div>
          );
        })}
      </div>
      <div style={{ display: 'flex', fontSize: 22, color: '#9a9aa3', marginTop: 6 }}>{note}</div>
    </Frame>
  );
}

function alertCard(c: ComparePayload, type: string, metric: string, t: string) {
  const name = (v: string) => VENUE_BY_ID[v as keyof typeof VENUE_BY_ID]?.name ?? v;
  const ph = c.rows.find((r) => r.venue === 'phoenix');
  const sym = c.selected;
  if (type === 'discount' && ph) {
    const bars = c.rows.filter((r) => r.mark > 0).map((r) => ({ venue: r.venue, label: name(r.venue), value: ((r.mark - ph.mark) / ph.mark) * 1e4, text: r.venue === 'phoenix' ? px(r.mark) : `${((r.mark - ph.mark) / ph.mark * 1e4) >= 0 ? '+' : ''}${(((r.mark - ph.mark) / ph.mark) * 1e4).toFixed(1)} bps` })).sort((a, b) => a.value - b.value);
    return barsCard(`Price gap · ${sym}`, 'Each venue’s price against Phoenix', bars, `Bars show how far each venue’s price sits above Phoenix.${t ? ` Your alert: ${t} bps.` : ''}`);
  }
  if (type === 'rank1') {
    const m = metric === 'spread' || metric === 'oi' ? metric : 'volume';
    const bars = c.rows.map((r) => ({ r, v: m === 'spread' ? r.book?.spreadBps : m === 'oi' ? r.oiUsd : r.volume24h })).filter((x) => x.v != null && x.v > 0)
      .sort((a, b) => (m === 'spread' ? a.v! - b.v! : b.v! - a.v!))
      .map((x) => ({ venue: x.r.venue, label: name(x.r.venue), value: x.v!, text: m === 'spread' ? `${x.v!.toFixed(2)} bps` : usd(x.v!) }));
    return barsCard(`${m === 'spread' ? 'Tightest spread' : m === 'oi' ? 'Open interest' : '24h volume'} · ${sym}`, 'Phoenix against the other venues', bars, m === 'spread' ? 'Smaller is better.' : 'Larger is better.');
  }
  const f = c.rows.filter((r) => r.fundingYearly != null).map((r) => ({ venue: r.venue, label: name(r.venue), value: r.fundingYearly!, text: yr(r.fundingYearly) }));
  const asc = type === 'bestLong';
  f.sort((a, b) => (asc ? a.value - b.value : b.value - a.value));
  const title = type === 'bestLong' ? `Funding for longs · ${sym}` : type === 'bestShort' ? `Funding for shorts · ${sym}` : `Funding gap · ${sym}`;
  const note = type === 'bestLong' ? 'Lowest first: the cheapest place to hold a long.' : type === 'bestShort' ? 'Highest first: the best place to hold a short.' : `Yearly funding by venue.${t ? ` Your alert: ${t}% a year.` : ''}`;
  return barsCard(title, 'Yearly funding rate by venue', f, note);
}

export async function GET(req: Request) {
  const u = new URL(req.url);
  const symbol = (u.searchParams.get('symbol') || 'BTC').slice(0, 24);
  const kind = u.searchParams.get('kind') || 'compare';
  try {
    const c = await getCompare(symbol);
    const el = kind === 'alert' ? alertCard(c, u.searchParams.get('type') || 'gap', u.searchParams.get('metric') || '', (u.searchParams.get('t') || '').slice(0, 8)) : ranksCard(c, kind);
    const img = new ImageResponse(el, { width: W, height: H });
    const buf = await img.arrayBuffer();
    return new Response(buf, { headers: { 'content-type': 'image/png', 'cache-control': 'public, max-age=60, s-maxage=60', ...(u.searchParams.get('dl') ? { 'content-disposition': `attachment; filename="phoetrix-${c.selected}.png"` } : {}) } });
  } catch (e) {
    console.error('[card]', e instanceof Error ? e.message : e);
    return new Response('Could not draw this card', { status: 502 });
  }
}
