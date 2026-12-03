import { ImageResponse } from 'next/og';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { getVenueCard, type VenueCardData } from '@/lib/server/venueCard';
import { VENUE_BY_ID, type VenueId } from '@/lib/venues';

export const dynamic = 'force-dynamic';

const W = 1200, H = 675;
const ORANGE = '#FF7A00';
const BG = '#0b0b0d';
const CARD = '#15151a';
const LINE = '#2a2a31';
const MUTED = '#9a9aa3';
const FG = '#f4f4f5';
const DIM = '#7c7c86';

const FONT_DIR = join(process.cwd(), 'lib/fonts');
function fontBuf(name: string) {
  return readFileSync(join(FONT_DIR, name));
}
const fonts = [
  { name: 'Space Grotesk', data: fontBuf('SpaceGrotesk-Regular.ttf'), weight: 400 as const, style: 'normal' as const },
  { name: 'Space Grotesk', data: fontBuf('SpaceGrotesk-Medium.ttf'), weight: 500 as const, style: 'normal' as const },
  { name: 'Space Grotesk', data: fontBuf('SpaceGrotesk-Bold.ttf'), weight: 700 as const, style: 'normal' as const },
  { name: 'IBM Plex Mono', data: fontBuf('IBMPlexMono-Regular.ttf'), weight: 400 as const, style: 'normal' as const },
  { name: 'IBM Plex Mono', data: fontBuf('IBMPlexMono-SemiBold.ttf'), weight: 600 as const, style: 'normal' as const },
];

let phoetrixLogo = '';
function brandLogo() {
  if (!phoetrixLogo) {
    try { phoetrixLogo = `data:image/png;base64,${readFileSync(join(process.cwd(), 'public/logo.png')).toString('base64')}`; }
    catch { phoetrixLogo = ''; }
  }
  return phoetrixLogo;
}

const venueLogoCache = new Map<string, string>();
function venueLogo(id: VenueId) {
  const hit = venueLogoCache.get(id);
  if (hit != null) return hit;
  const rel = VENUE_BY_ID[id].logo;
  let uri = '';
  try {
    const buf = readFileSync(join(process.cwd(), 'public', rel.replace(/^\//, '')));
    const mime = rel.endsWith('.svg') ? 'image/svg+xml' : 'image/png';
    uri = `data:${mime};base64,${buf.toString('base64')}`;
  } catch { uri = ''; }
  venueLogoCache.set(id, uri);
  return uri;
}

const usd = (n: number) => (n >= 1e12 ? `$${(n / 1e12).toFixed(2)}T` : n >= 1e9 ? `$${(n / 1e9).toFixed(2)}B` : n >= 1e6 ? `$${(n / 1e6).toFixed(2)}M` : n >= 1e3 ? `$${(n / 1e3).toFixed(1)}K` : `$${n.toFixed(0)}`);
const pct = (n: number) => `${n.toFixed(n < 1 ? 2 : 1)}%`;
function asOf(at: number) {
  const d = new Date(at);
  const body = d.toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'UTC' });
  return `${body} UTC`;
}

function Tile({ label, value, accent, last }: { label: string; value: string; accent: string; last?: boolean }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', flex: 1, background: CARD, border: `2px solid ${LINE}`, borderRadius: 12, padding: '14px 18px', marginRight: last ? 0 : 12 }}>
      <div style={{ display: 'flex', fontFamily: 'Space Grotesk', fontSize: 15, fontWeight: 700, letterSpacing: 1, textTransform: 'uppercase', color: MUTED }}>{label}</div>
      <div style={{ display: 'flex', fontFamily: 'IBM Plex Mono', fontSize: 36, fontWeight: 600, color: accent, marginTop: 6 }}>{value}</div>
    </div>
  );
}

function Card({ data }: { data: VenueCardData }) {
  const accent = data.color || ORANGE;
  const brand = brandLogo();
  const vlogo = venueLogo(data.venue);
  const group = data.group === 'onchain' ? 'On-chain' : 'Centralized';
  const tiles: { label: string; value: string }[] = [];
  if (data.volumeRank) tiles.push({ label: 'Volume rank', value: `#${data.volumeRank.rank} of ${data.volumeRank.of}` });
  if (data.oiRank) tiles.push({ label: 'Open interest rank', value: `#${data.oiRank.rank} of ${data.oiRank.of}` });
  if (data.volumeSharePct != null) tiles.push({ label: 'Share of volume', value: pct(data.volumeSharePct) });
  if (data.oiSharePct != null) tiles.push({ label: 'Share of open interest', value: pct(data.oiSharePct) });
  const row1 = tiles.slice(0, 2);
  const row2 = tiles.slice(2, 4);
  const topLabel = data.top.by === 'oi' ? 'Top markets by open interest' : 'Top markets by 24h volume';

  return (
    <div style={{ width: W, height: H, display: 'flex', background: BG, color: FG }}>
      <div style={{ display: 'flex', width: 10, height: H, background: accent }} />
      <div style={{ display: 'flex', flexDirection: 'column', flex: 1, padding: '32px 44px 26px 36px', fontFamily: 'Space Grotesk' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <div style={{ display: 'flex', alignItems: 'center' }}>
            {brand ? <img src={brand} width={40} height={40} style={{ borderRadius: 8, marginRight: 12 }} /> : null}
            <div style={{ display: 'flex', fontSize: 26, fontWeight: 700, letterSpacing: 2, color: ORANGE }}>PHOETRIX</div>
          </div>
          <div style={{ display: 'flex', fontSize: 18, color: MUTED, fontWeight: 500 }}>Compare · All markets</div>
        </div>

        <div style={{ display: 'flex', height: 4, background: accent, marginTop: 18, marginBottom: 20, width: '100%' }} />

        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <div style={{ display: 'flex', alignItems: 'center' }}>
            {vlogo ? <img src={vlogo} width={56} height={56} style={{ borderRadius: 12, marginRight: 16 }} /> : null}
            <div style={{ display: 'flex', flexDirection: 'column' }}>
              <div style={{ display: 'flex', fontSize: 44, fontWeight: 700, color: FG, lineHeight: 1.05 }}>{data.name}</div>
            </div>
          </div>
          <div style={{ display: 'flex', border: `2px solid ${accent}`, color: accent, borderRadius: 999, padding: '6px 14px', fontSize: 16, fontWeight: 700, letterSpacing: 1, textTransform: 'uppercase' }}>{group}</div>
        </div>

        <div style={{ display: 'flex', flex: 1, marginTop: 22 }}>
          <div style={{ display: 'flex', flexDirection: 'column', width: 380, marginRight: 28, justifyContent: 'center' }}>
            <div style={{ display: 'flex', flexDirection: 'column', marginBottom: 16 }}>
              <div style={{ display: 'flex', fontSize: 15, fontWeight: 700, letterSpacing: 1, textTransform: 'uppercase', color: MUTED }}>24h volume</div>
              <div style={{ display: 'flex', fontFamily: 'IBM Plex Mono', fontSize: 52, fontWeight: 600, color: FG, marginTop: 2, lineHeight: 1.1 }}>{usd(data.volume24h)}</div>
            </div>
            {data.oiUsd != null ? (
              <div style={{ display: 'flex', flexDirection: 'column', marginBottom: 16 }}>
                <div style={{ display: 'flex', fontSize: 15, fontWeight: 700, letterSpacing: 1, textTransform: 'uppercase', color: MUTED }}>Open interest</div>
                <div style={{ display: 'flex', fontFamily: 'IBM Plex Mono', fontSize: 52, fontWeight: 600, color: FG, marginTop: 2, lineHeight: 1.1 }}>{usd(data.oiUsd)}</div>
              </div>
            ) : null}
            <div style={{ display: 'flex', flexDirection: 'column' }}>
              <div style={{ display: 'flex', fontSize: 15, fontWeight: 700, letterSpacing: 1, textTransform: 'uppercase', color: MUTED }}>Markets</div>
              <div style={{ display: 'flex', fontFamily: 'IBM Plex Mono', fontSize: 32, fontWeight: 600, color: FG, marginTop: 2 }}>{data.marketCount.toLocaleString('en-US')}{data.rwaCount ? ` · ${data.rwaCount} RWA` : ''}</div>
            </div>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', flex: 1, justifyContent: 'center' }}>
            {row1.length ? (
              <div style={{ display: 'flex', marginBottom: row2.length ? 12 : 0 }}>
                {row1.map((t, i) => <Tile key={t.label} label={t.label} value={t.value} accent={accent} last={i === row1.length - 1} />)}
              </div>
            ) : null}
            {row2.length ? (
              <div style={{ display: 'flex' }}>
                {row2.map((t, i) => <Tile key={t.label} label={t.label} value={t.value} accent={accent} last={i === row2.length - 1} />)}
              </div>
            ) : null}
          </div>
        </div>

        {data.top.markets.length ? (
          <div style={{ display: 'flex', flexDirection: 'column', marginTop: 8 }}>
            <div style={{ display: 'flex', fontSize: 15, fontWeight: 700, letterSpacing: 1, textTransform: 'uppercase', color: MUTED, marginBottom: 8 }}>{topLabel}</div>
            <div style={{ display: 'flex' }}>
              {data.top.markets.map((m, i) => (
                <div key={m.symbol} style={{ display: 'flex', flexDirection: 'column', flex: 1, background: CARD, border: `2px solid ${i === 0 ? accent : LINE}`, borderRadius: 10, padding: '10px 14px', marginRight: i === data.top.markets.length - 1 ? 0 : 10 }}>
                  <div style={{ display: 'flex', fontSize: 18, fontWeight: 700, color: i === 0 ? accent : FG }}>{m.symbol}</div>
                  <div style={{ display: 'flex', fontFamily: 'IBM Plex Mono', fontSize: 18, fontWeight: 600, color: MUTED, marginTop: 2 }}>{usd(m.value)}</div>
                </div>
              ))}
            </div>
          </div>
        ) : null}

        {data.categories.length ? (
          <div style={{ display: 'flex', marginTop: 12, alignItems: 'center' }}>
            {data.categories.map((c, i) => (
              <div key={c.label} style={{ display: 'flex', alignItems: 'baseline', marginRight: 22 }}>
                <div style={{ display: 'flex', fontSize: 14, fontWeight: 700, letterSpacing: 1, textTransform: 'uppercase', color: MUTED, marginRight: 8 }}>{c.label}</div>
                <div style={{ display: 'flex', fontFamily: 'IBM Plex Mono', fontSize: 16, fontWeight: 600, color: i === 0 ? accent : FG }}>{usd(c.oiUsd)}</div>
              </div>
            ))}
          </div>
        ) : null}

        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 16, color: DIM, marginTop: 16 }}>
          <div style={{ display: 'flex' }}>As of {asOf(data.at)} · Public venue APIs</div>
          <div style={{ display: 'flex', color: ORANGE, fontWeight: 700, letterSpacing: 1 }}>phoetrix</div>
        </div>
      </div>
    </div>
  );
}

export async function GET(_req: Request, ctx: { params: Promise<{ venue: string }> }) {
  const raw = ((await ctx.params).venue || '').toLowerCase();
  if (!Object.prototype.hasOwnProperty.call(VENUE_BY_ID, raw)) {
    return new Response('Unknown venue', { status: 404 });
  }
  const venue = raw as VenueId;
  try {
    const data = await getVenueCard(venue);
    if (!data) return new Response('No figures for this venue yet', { status: 502 });
    const img = new ImageResponse(<Card data={data} />, { width: W, height: H, fonts });
    const buf = await img.arrayBuffer();
    return new Response(buf, {
      headers: {
        'content-type': 'image/png',
        'cache-control': 'public, max-age=60, s-maxage=60',
        'content-disposition': `inline; filename="phoetrix-${venue}.png"`,
      },
    });
  } catch (e) {
    console.error('[share-card]', e instanceof Error ? e.message : e);
    return new Response('Could not draw this card', { status: 502 });
  }
}
