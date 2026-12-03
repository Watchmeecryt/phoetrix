import { ImageResponse } from 'next/og';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { getVenueCard, type VenueCardData } from '@/lib/server/venueCard';
import { VENUE_BY_ID, type VenueId } from '@/lib/venues';
import type { DayBar } from '@/lib/server/venueVolume';

export const dynamic = 'force-dynamic';

const W = 1200, H = 675;
const ORANGE = '#FF7A00';
const BG = '#0b0b0d';
const CARD = '#15151a';
const LINE = '#2a2a31';
const MUTED = '#9a9aa3';
const FG = '#f4f4f5';
const DIM = '#7c7c86';
const UP = '#34d399';
const DOWN = '#f87171';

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
function usdShort(n: number) {
  if (n >= 1e12) { const v = n / 1e12; return `$${v >= 10 ? v.toFixed(0) : v.toFixed(1)}T`; }
  if (n >= 1e9) { const v = n / 1e9; return `$${v >= 10 ? v.toFixed(0) : v.toFixed(1)}B`; }
  if (n >= 1e6) { const v = n / 1e6; return `$${v >= 10 ? v.toFixed(0) : v.toFixed(1)}M`; }
  if (n >= 1e3) { const v = n / 1e3; return `$${v >= 10 ? v.toFixed(0) : v.toFixed(1)}K`; }
  return `$${n.toFixed(0)}`;
}
function usdAxis(n: number) {
  const raw = n >= 1e12 ? [n / 1e12, 'T'] : n >= 1e9 ? [n / 1e9, 'B'] : n >= 1e6 ? [n / 1e6, 'M'] : n >= 1e3 ? [n / 1e3, 'K'] : [n, ''];
  const [v, u] = raw as [number, string];
  const s = n === 0 ? '0' : (Number.isInteger(v) || v >= 10 ? v.toFixed(0) : v.toFixed(1));
  return `$${s}${u}`;
}
const pct = (n: number) => `${n.toFixed(n < 1 && n > -1 ? 2 : 1)}%`;
function asOf(at: number) {
  const d = new Date(at);
  const body = d.toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'UTC' });
  return `${body} UTC`;
}
function shortDate(t: number) {
  return new Date(t).toLocaleString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
}

function niceMax(n: number): number {
  if (!(n > 0)) return 1;
  const exp = Math.pow(10, Math.floor(Math.log10(n)));
  const m = n / exp;
  const nice = m <= 1 ? 1 : m <= 2 ? 2 : m <= 2.5 ? 2.5 : m <= 5 ? 5 : 10;
  return nice * exp;
}

function Label({ children }: { children: string }) {
  return (
    <div style={{ display: 'flex', fontSize: 12, fontWeight: 700, letterSpacing: 1, textTransform: 'uppercase', color: MUTED }}>{children}</div>
  );
}

function HatchBar({ width, height, color }: { width: number; height: number; color: string }) {
  const sw = 3;
  const n = Math.max(4, Math.ceil(width / (sw * 2)));
  return (
    <div style={{ display: 'flex', width, height, overflow: 'hidden', background: color, borderRadius: '3px 3px 0 0' }}>
      {Array.from({ length: n }, (_, i) => (
        <div key={i} style={{ display: 'flex', width: sw, height, background: 'rgba(11,11,13,0.72)', marginRight: sw }} />
      ))}
    </div>
  );
}

function VolumeChart({ days, accent }: { days: DayBar[]; accent: string }) {
  const axisW = 56;
  const plotW = 620 - axisW;
  const gap = 8;
  const barW = Math.floor((plotW - gap * (days.length - 1)) / days.length);
  const used = barW * days.length + gap * (days.length - 1);
  const maxV = Math.max(...days.map((d) => d.v), 0);
  const top = niceMax(maxV);
  const barH = 168;
  const full = days.filter((d) => !d.partial);
  const latestFull = full.length ? full[full.length - 1] : null;
  const peak = full.length ? full.reduce((a, b) => (b.v > a.v ? b : a)) : null;
  const labelled: { t: number; v: number; high: boolean }[] = [];
  if (latestFull && latestFull.v > 0) labelled.push({ t: latestFull.t, v: latestFull.v, high: false });
  if (peak && peak.v > 0 && peak.t !== latestFull?.t) {
    const pi = days.findIndex((d) => d.t === peak.t);
    const li = latestFull ? days.findIndex((d) => d.t === latestFull.t) : -99;
    labelled.push({ t: peak.t, v: peak.v, high: Math.abs(pi - li) < 2 });
  }
  const labelOf = (t0: number) => labelled.find((x) => x.t === t0);
  const yTicks = [top, top / 2, 0];
  const mid = Math.floor(days.length / 2);
  const dateIdx = new Set([0, mid, days.length - 1]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', flex: 1, minWidth: 0 }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
        <div style={{ display: 'flex', flexDirection: 'column' }}>
          <Label>Daily volume</Label>
          <div style={{ display: 'flex', fontSize: 12, color: DIM, marginTop: 2 }}>Last {days.length} UTC days</div>
        </div>
        <div style={{ display: 'flex', alignItems: 'center' }}>
          <div style={{ display: 'flex', width: 14, height: 10, overflow: 'hidden', background: accent, marginRight: 6 }}>
            <div style={{ display: 'flex', width: 3, height: 10, background: 'rgba(11,11,13,0.55)', marginRight: 3 }} />
            <div style={{ display: 'flex', width: 3, height: 10, background: 'rgba(11,11,13,0.55)' }} />
          </div>
          <div style={{ display: 'flex', fontSize: 11, fontWeight: 600, color: MUTED }}>Today (partial)</div>
        </div>
      </div>
      <div style={{ display: 'flex', flex: 1 }}>
        <div style={{ display: 'flex', flexDirection: 'column', justifyContent: 'space-between', width: axisW, height: barH, marginTop: 22, paddingRight: 8 }}>
          {yTicks.map((n) => (
            <div key={String(n)} style={{ display: 'flex', fontFamily: 'IBM Plex Mono', fontSize: 11, color: DIM, justifyContent: 'flex-end', width: axisW - 8 }}>{usdAxis(n)}</div>
          ))}
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', width: used }}>
          <div style={{ display: 'flex', height: 26, width: used }}>
            {days.map((d, i) => {
              const lab = labelOf(d.t);
              return (
                <div key={d.t} style={{ display: 'flex', width: barW, marginRight: i === days.length - 1 ? 0 : gap, justifyContent: 'center', alignItems: lab?.high ? 'flex-start' : 'flex-end' }}>
                  {lab ? (
                    <div style={{ display: 'flex', fontFamily: 'IBM Plex Mono', fontSize: 11, fontWeight: 600, color: FG }}>{usdShort(lab.v)}</div>
                  ) : null}
                </div>
              );
            })}
          </div>
          <div style={{ display: 'flex', alignItems: 'flex-end', height: barH, width: used, borderBottom: `1px solid ${LINE}` }}>
            {days.map((d, i) => {
              const h = top > 0 ? Math.max(d.v > 0 ? 3 : 0, Math.round((d.v / top) * barH)) : 0;
              return (
                <div key={d.t} style={{ display: 'flex', width: barW, height: h, marginRight: i === days.length - 1 ? 0 : gap, alignItems: 'flex-end' }}>
                  {d.partial ? <HatchBar width={barW} height={h} color={accent} /> : (
                    <div style={{ display: 'flex', width: barW, height: h, background: accent, borderRadius: '3px 3px 0 0' }} />
                  )}
                </div>
              );
            })}
          </div>
          <div style={{ display: 'flex', width: used, marginTop: 6 }}>
            {days.map((d, i) => (
              <div key={d.t} style={{ display: 'flex', width: barW, marginRight: i === days.length - 1 ? 0 : gap, justifyContent: 'center', fontSize: 11, color: DIM }}>
                {dateIdx.has(i) ? shortDate(d.t) : ''}
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

function Card({ data }: { data: VenueCardData }) {
  const accent = data.color || ORANGE;
  const brand = brandLogo();
  const vlogo = venueLogo(data.venue);
  const group = data.group === 'onchain' ? 'On-chain' : 'Centralized';
  const hasChart = data.daily.length >= 7;
  const hasTypes = data.categories.length > 0;
  const hasTop = data.top.markets.length > 0;
  const topLabel = data.top.by === 'oi' ? 'Top markets by open interest' : 'Top markets by 24h volume';
  const change = data.volumeChangePct;
  const changeTxt = change == null ? undefined : `${change > 0 ? '+' : change < 0 ? '−' : ''}${pct(Math.abs(change))}`;
  const changeColor = change == null ? undefined : change > 0 ? UP : change < 0 ? DOWN : MUTED;

  const ranks: { label: string; value: string }[] = [];
  if (data.volumeRank) ranks.push({ label: 'Volume rank', value: `#${data.volumeRank.rank} of ${data.volumeRank.of}` });
  if (data.oiRank) ranks.push({ label: 'Open interest rank', value: `#${data.oiRank.rank} of ${data.oiRank.of}` });
  if (data.volumeSharePct != null) ranks.push({ label: 'Share of volume', value: pct(data.volumeSharePct) });
  if (data.oiSharePct != null) ranks.push({ label: 'Share of open interest', value: pct(data.oiSharePct) });

  const typeW = data.categories.length <= 2 ? 230 : data.categories.length === 3 ? 200 : 170;

  return (
    <div style={{ width: W, height: H, display: 'flex', background: BG, color: FG, fontFamily: 'Space Grotesk' }}>
      <div style={{ display: 'flex', width: 8, height: H, background: accent }} />
      <div style={{ display: 'flex', flexDirection: 'column', width: 1192, height: H, padding: '22px 30px 16px 26px' }}>

        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', width: 1136, height: 44 }}>
          <div style={{ display: 'flex', alignItems: 'center' }}>
            {brand ? <img src={brand} width={32} height={32} style={{ borderRadius: 7, marginRight: 10 }} /> : null}
            <div style={{ display: 'flex', fontSize: 18, fontWeight: 700, letterSpacing: 2, color: ORANGE }}>PHOETRIX</div>
            <div style={{ display: 'flex', width: 1, height: 22, background: LINE, margin: '0 14px' }} />
            {vlogo ? <img src={vlogo} width={36} height={36} style={{ borderRadius: 8, marginRight: 10 }} /> : null}
            <div style={{ display: 'flex', fontSize: 28, fontWeight: 700, color: FG, lineHeight: 1 }}>{data.name}</div>
            <div style={{ display: 'flex', marginLeft: 12, border: `1.5px solid ${accent}`, color: accent, borderRadius: 999, padding: '3px 10px', fontSize: 12, fontWeight: 700, letterSpacing: 0.8, textTransform: 'uppercase' }}>{group}</div>
          </div>
          <div style={{ display: 'flex', fontSize: 14, color: MUTED, fontWeight: 500 }}>As of {asOf(data.at)}</div>
        </div>

        <div style={{ display: 'flex', height: 12, width: 1136 }} />
        <div style={{ display: 'flex', height: 3, background: accent, width: 1136, borderRadius: 2 }} />
        <div style={{ display: 'flex', height: 16, width: 1136 }} />

        <div style={{ display: 'flex', width: 1136, height: 292 }}>
          <div style={{ display: 'flex', flexDirection: 'column', width: 420, height: 292, justifyContent: 'center' }}>
            <div style={{ display: 'flex', flexDirection: 'column', marginBottom: 10 }}>
              <Label>24h volume</Label>
              <div style={{ display: 'flex', alignItems: 'baseline', marginTop: 2 }}>
                <div style={{ display: 'flex', fontFamily: 'IBM Plex Mono', fontSize: 36, fontWeight: 600, color: FG, lineHeight: 1.05 }}>{usd(data.volume24h)}</div>
                {changeTxt ? (
                  <div style={{ display: 'flex', fontFamily: 'IBM Plex Mono', fontSize: 18, fontWeight: 600, color: changeColor, marginLeft: 10 }}>{changeTxt}</div>
                ) : null}
              </div>
            </div>
            {data.oiUsd != null ? (
              <div style={{ display: 'flex', flexDirection: 'column', marginBottom: 10 }}>
                <Label>Open interest</Label>
                <div style={{ display: 'flex', fontFamily: 'IBM Plex Mono', fontSize: 36, fontWeight: 600, color: FG, lineHeight: 1.05, marginTop: 2 }}>{usd(data.oiUsd)}</div>
              </div>
            ) : null}
            <div style={{ display: 'flex', flexDirection: 'column', marginBottom: hasChart ? 12 : 0 }}>
              <Label>Markets</Label>
              <div style={{ display: 'flex', fontFamily: 'IBM Plex Mono', fontSize: 28, fontWeight: 600, color: FG, marginTop: 2 }}>
                {`${data.marketCount.toLocaleString('en-US')}${data.rwaCount ? ` · ${data.rwaCount} RWA` : ''}`}
              </div>
            </div>
            {hasChart ? (
              <div style={{ display: 'flex', flexDirection: 'column', width: 420 }}>
                {[ranks.slice(0, 2), ranks.slice(2, 4)].filter((row) => row.length).map((row, ri) => (
                  <div key={ri} style={{ display: 'flex', marginTop: 8 }}>
                    {row.map((r, i) => (
                      <div
                        key={r.label}
                        style={{
                          display: 'flex', flexDirection: 'column',
                          width: 202, height: 58,
                          background: CARD, border: `1px solid ${LINE}`, borderRadius: 10,
                          padding: '8px 12px',
                          marginRight: i === row.length - 1 ? 0 : 8,
                        }}
                      >
                        <div style={{ display: 'flex', fontSize: 11, fontWeight: 700, letterSpacing: 0.8, textTransform: 'uppercase', color: MUTED }}>{r.label}</div>
                        <div style={{ display: 'flex', fontFamily: 'IBM Plex Mono', fontSize: 20, fontWeight: 600, color: accent, marginTop: 2 }}>{r.value}</div>
                      </div>
                    ))}
                  </div>
                ))}
              </div>
            ) : null}
          </div>
          {hasChart ? (
            <div style={{ display: 'flex', width: 688, height: 292, marginLeft: 28 }}>
              <VolumeChart days={data.daily} accent={accent} />
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', width: 688, height: 292, marginLeft: 28, justifyContent: 'center' }}>
              {[ranks.slice(0, 2), ranks.slice(2, 4)].filter((row) => row.length).map((row, ri) => (
                <div key={ri} style={{ display: 'flex', marginBottom: ri === 0 ? 10 : 0 }}>
                  {row.map((r, i) => (
                    <div
                      key={r.label}
                      style={{
                        display: 'flex', flexDirection: 'column',
                        width: 260, height: 72,
                        background: CARD, border: `1px solid ${LINE}`, borderRadius: 10,
                        padding: '12px 16px',
                        marginRight: i === row.length - 1 ? 0 : 12,
                      }}
                    >
                      <div style={{ display: 'flex', fontSize: 12, fontWeight: 700, letterSpacing: 0.8, textTransform: 'uppercase', color: MUTED }}>{r.label}</div>
                      <div style={{ display: 'flex', fontFamily: 'IBM Plex Mono', fontSize: 26, fontWeight: 600, color: accent, marginTop: 4 }}>{r.value}</div>
                    </div>
                  ))}
                </div>
              ))}
            </div>
          )}
        </div>

        {hasTypes ? (
          <div style={{ display: 'flex', flexDirection: 'column', width: 1136, marginTop: 12 }}>
            <Label>Open interest by market type</Label>
            <div style={{ display: 'flex', marginTop: 8 }}>
              {data.categories.map((c, i) => (
                <div
                  key={c.label}
                  style={{
                    display: 'flex', flexDirection: 'column',
                    width: typeW, height: 78,
                    background: CARD, border: `1px solid ${LINE}`, borderRadius: 10, overflow: 'hidden',
                    marginRight: i === data.categories.length - 1 ? 0 : 10,
                  }}
                >
                  <div style={{ display: 'flex', height: 5, width: '100%', background: accent }} />
                  <div style={{ display: 'flex', flexDirection: 'column', padding: '8px 14px 0' }}>
                    <div style={{ display: 'flex', fontSize: 12, fontWeight: 700, letterSpacing: 0.8, textTransform: 'uppercase', color: MUTED }}>{c.label}</div>
                    <div style={{ display: 'flex', fontFamily: 'IBM Plex Mono', fontSize: 24, fontWeight: 600, color: FG, marginTop: 2 }}>{usd(c.oiUsd)}</div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        ) : null}

        {hasTop ? (
          <div style={{ display: 'flex', flexDirection: 'column', width: 1136, marginTop: 12 }}>
            <Label>{topLabel}</Label>
            <div style={{ display: 'flex', marginTop: 8 }}>
              {data.top.markets.map((m, i) => (
                <div
                  key={m.symbol}
                  style={{
                    display: 'flex', flexDirection: 'column',
                    width: 210, height: 56,
                    background: CARD, border: `1px solid ${i === 0 ? accent : LINE}`, borderRadius: 10,
                    padding: '8px 12px', marginRight: i === data.top.markets.length - 1 ? 0 : 10,
                  }}
                >
                  <div style={{ display: 'flex', fontSize: 16, fontWeight: 700, color: i === 0 ? accent : FG }}>{m.symbol}</div>
                  <div style={{ display: 'flex', fontFamily: 'IBM Plex Mono', fontSize: 15, fontWeight: 600, color: MUTED, marginTop: 2 }}>{usd(m.value)}</div>
                </div>
              ))}
            </div>
          </div>
        ) : null}

        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', width: 1136, height: 24, fontSize: 13, color: DIM, marginTop: 10 }}>
          <div style={{ display: 'flex' }}>
            {hasChart
              ? 'Figures from official public venue APIs · daily volume from official candles · today is a partial UTC day'
              : 'Figures from official public venue APIs'}
          </div>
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
    console.error('[share-card]', e instanceof Error ? (e.stack || e.message) : e);
    return new Response('Could not draw this card', { status: 502 });
  }
}
