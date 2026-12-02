'use client';
import { LoadOrEmpty, Watermark } from './Brand';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import {
  Area, Bar, Brush, CartesianGrid, Cell, ComposedChart, Legend as _L, Line, Pie, PieChart, ReferenceLine, ResponsiveContainer,
  Scatter, ScatterChart, Tooltip, XAxis, YAxis, ZAxis, BarChart,
} from 'recharts';

void _L;
/** 30 distinct series colours, Phoenix-orange first. Dark = brighter on black; light = deeper on white. */
export const PALETTE_DARK = [
  '#ff7a00', '#60a5fa', '#22c55e', '#f472b6', '#facc15', '#a78bfa', '#2dd4bf', '#f87171', '#fb923c', '#38bdf8',
  '#84cc16', '#e879f9', '#34d399', '#fbbf24', '#818cf8', '#fb7185', '#22d3ee', '#c084fc', '#4ade80', '#f59e0b',
  '#67e8f9', '#fda4af', '#a3e635', '#c4b5fd', '#fdba74', '#5eead4', '#fcd34d', '#93c5fd', '#d8b4fe', '#86efac',
];
export const PALETTE_LIGHT = [
  '#e05e00', '#2563eb', '#16a34a', '#db2777', '#ca8a04', '#7c3aed', '#0f766e', '#dc2626', '#ea580c', '#0284c7',
  '#4d7c0f', '#c026d3', '#059669', '#d97706', '#4f46e5', '#e11d48', '#0e7490', '#7e22ce', '#15803d', '#b45309',
  '#155e75', '#be123c', '#3f6212', '#5b21b6', '#c2410c', '#115e59', '#a16207', '#1d4ed8', '#6b21a8', '#047857',
];
export const PALETTE = PALETTE_DARK;
export const OTHER_DARK = '#64748b';
export const OTHER_LIGHT = '#57534e';
export const UP = '#22c55e';
export const DOWN = '#ef4444';

/** Theme-aware 30-colour palette plus the grey used for the leftover "Other" series. */
export function usePalette(): { colors: string[]; other: string } {
  const [light, setLight] = useState(false);
  useEffect(() => {
    const read = () => setLight(document.documentElement.dataset.theme === 'light');
    read();
    const mo = new MutationObserver(read);
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    return () => mo.disconnect();
  }, []);
  return { colors: light ? PALETTE_LIGHT : PALETTE_DARK, other: light ? OTHER_LIGHT : OTHER_DARK };
}

const VARS = ['--muted', '--border', '--border-strong', '--hover', '--down', '--up', '--fg', '--bg', '--card'] as const;
type Theme = Record<(typeof VARS)[number], string>;
const FALLBACK: Theme = { '--muted': '#9ca3af', '--border': '#2e2e2e', '--border-strong': '#404040', '--hover': 'rgba(255,122,0,.08)', '--down': '#ef4444', '--up': '#22c55e', '--fg': '#fff', '--bg': '#000', '--card': '#141414' };

/** SVG attributes can't use CSS variables, so read the theme colours and follow theme changes. */
export function useTheme(): Theme {
  const [th, setTh] = useState<Theme>(FALLBACK);
  useEffect(() => {
    const read = () => {
      const cs = getComputedStyle(document.documentElement);
      setTh(Object.fromEntries(VARS.map((v) => [v, cs.getPropertyValue(v).trim() || FALLBACK[v]])) as Theme);
    };
    read();
    const mo = new MutationObserver(read);
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    return () => mo.disconnect();
  }, []);
  return th;
}

const tipStyle = { background: 'var(--bg)', border: '1px solid var(--border-strong)', borderRadius: 0, fontSize: 12, fontFamily: 'var(--font-mono)', boxShadow: '0 8px 24px rgba(0,0,0,.35)' };
const anim = (ms = 150) => ({ isAnimationActive: ms > 0, animationDuration: ms, animationEasing: 'ease-out' as const });

/* ---------------- Composed time series ---------------- */

export type SeriesSpec = {
  key: string;
  name?: string;
  color?: string;
  kind?: 'bar' | 'line' | 'area';
  axis?: 'left' | 'right';
  stack?: string;
  dashed?: boolean;
  signColor?: boolean; // bars: red when negative
};

/** One chart for bars, lines and areas (stacked or not, one or two axes) with crosshair tooltip,
 * clickable legend to hide series and an optional brush to zoom into a window. */

/** Evenly spaced ticks with unique formatted labels, so a long range does not repeat "25 Nov" four times. */
function uniqueTicks(data: Record<string, number>[], xKey: string, fmt: (t: number) => string, max = 7) {
  const times = data.map((d) => Number(d[xKey])).filter((t) => Number.isFinite(t));
  if (times.length < 2) return undefined;
  const groups: { l: string; t: number }[] = [];
  for (const t of times) {
    const l = fmt(t);
    if (!groups.length || groups[groups.length - 1].l !== l) groups.push({ l, t });
  }
  if (groups.length <= 1) return undefined;
  if (groups.length <= max) return groups.map((g) => g.t);
  return Array.from({ length: max }, (_, i) => groups[Math.round(i * (groups.length - 1) / (max - 1))].t)
    .filter((t, i, a) => a.indexOf(t) === i);
}

/** Custom tooltip: values sorted by size, first `limit` series, plus Other when present. */
function RankedTooltip({
  active, payload, label, fmtX, fmtY, fmtY2, specs, limit = 15,
}: {
  active?: boolean;
  payload?: { dataKey?: string | number; name?: string; value?: number; color?: string }[];
  label?: string | number;
  fmtX: (t: number) => string;
  fmtY: (v: number) => string;
  fmtY2?: (v: number) => string;
  specs: { key: string; name?: string; color?: string; axis?: string }[];
  limit?: number;
}) {
  if (!active || !payload?.length) return null;
  const rows = payload.map((p) => {
    const key = String(p.dataKey ?? p.name ?? '');
    const spec = specs.find((x) => x.key === key);
    return {
      key,
      name: String(p.name ?? spec?.name ?? key),
      value: Number(p.value),
      color: String(p.color ?? spec?.color ?? '#888'),
      right: spec?.axis === 'right',
    };
  }).filter((r) => r.key && r.key !== 't' && Number.isFinite(r.value));
  const isOther = (r: { key: string; name: string }) => r.key === 'Other' || r.name === 'Other';
  const main = rows.filter((r) => !isOther(r)).sort((a, b) => Math.abs(b.value) - Math.abs(a.value));
  const other = rows.find(isOther);
  const shown = main.slice(0, limit);
  if (other) shown.push(other);
  const fmt = (r: (typeof rows)[number]) => (r.right && fmtY2 ? fmtY2 : fmtY)(r.value);
  return (
    <div className="chart-tip">
      <div className="chart-tip-label">{fmtX(Number(label))}</div>
      <ul>
        {shown.map((r) => (
          <li key={r.key}><i style={{ background: r.color }} /><span>{r.name}</span><b>{fmt(r)}</b></li>
        ))}
      </ul>
    </div>
  );
}

export function TSChart({
  data, series, height = 280, fmtY, fmtY2, fmtX, brush = false, legend, zero = false, onPick, xKey = 't', yDomain, refY, loading, empty, tooltipRank, animationMs = 150,
}: {
  loading?: boolean | string;
  empty?: string;
  data: Record<string, number>[];
  series: SeriesSpec[];
  height?: number;
  fmtY: (v: number) => string;
  fmtY2?: (v: number) => string;
  fmtX: (t: number) => string;
  brush?: boolean;
  legend?: boolean;
  zero?: boolean;
  onPick?: (t: number) => void;
  xKey?: string;
  yDomain?: [number | string, number | string];
  refY?: { y: number; label: string };
  tooltipRank?: number;
  animationMs?: number;
}) {
  const th = useTheme();
  const pal = usePalette();
  const [hidden, setHidden] = useState<Set<string>>(new Set());
  const specs = series.map((s, i) => ({ kind: 'line' as const, axis: 'left' as const, color: pal.colors[i % pal.colors.length], name: s.key, ...s }));
  const showLegend = legend ?? specs.length > 1;
  const hasRight = specs.some((s) => s.axis === 'right');
  if (!data.length) return <LoadOrEmpty loading={loading} empty={empty} height={height} />;
  const tick = { fill: th['--muted'], fontSize: 10 };
  return (
    <div className="viz">
      {showLegend ? (
        <div className="legend" role="group" aria-label="Series">
          {specs.map((s) => (
            <button key={s.key} type="button" className={hidden.has(s.key) ? 'off' : ''} aria-pressed={!hidden.has(s.key)}
              onClick={() => setHidden((h) => { const n = new Set(h); if (n.has(s.key)) n.delete(s.key); else n.add(s.key); return n; })}>
              <i style={{ background: s.color }} className={s.kind === 'line' ? 'ln' : ''} />{s.name}
            </button>
          ))}
          {hidden.size ? <button type="button" className="reset" onClick={() => setHidden(new Set())}>Show all</button> : null}
        </div>
      ) : null}
      <div className="chart" style={{ height }}>
        <Watermark />
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart data={data} margin={{ top: 8, right: hasRight ? 4 : 10, left: 0, bottom: 0 }} barCategoryGap="12%" stackOffset="sign"
            onClick={onPick ? (e: { activeLabel?: string | number }) => { if (e?.activeLabel != null) onPick(Number(e.activeLabel)); } : undefined}
            style={onPick ? { cursor: 'pointer' } : undefined}>
            <defs>
              {specs.map((s) => (
                <linearGradient key={s.key} id={`g-${s.key.replace(/[^a-z0-9]/gi, '')}`} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor={s.color} stopOpacity={s.stack ? 0.75 : 0.35} />
                  <stop offset="100%" stopColor={s.color} stopOpacity={s.stack ? 0.35 : 0.02} />
                </linearGradient>
              ))}
            </defs>
            <CartesianGrid stroke={th['--border']} vertical={false} />
            <XAxis dataKey={xKey} tickFormatter={fmtX} ticks={uniqueTicks(data, xKey, fmtX)} minTickGap={28} tick={tick} tickLine={false} axisLine={{ stroke: th['--border'] }} interval="preserveStartEnd" />
            <YAxis yAxisId="left" tickFormatter={fmtY} width={66} tick={tick} tickLine={false} axisLine={false} domain={yDomain ?? ['auto', 'auto']} />
            {hasRight ? <YAxis yAxisId="right" orientation="right" tickFormatter={fmtY2 ?? fmtY} width={66} tick={tick} tickLine={false} axisLine={false} /> : null}
            <Tooltip
              cursor={{ stroke: th['--muted'], strokeDasharray: '3 3', fill: th['--hover'] }}
              contentStyle={tipStyle}
              labelStyle={{ color: th['--muted'], marginBottom: 4 }}
              itemStyle={{ padding: 0 }}
              labelFormatter={(t) => fmtX(Number(t))}
              formatter={(v: number, name: string, item: { dataKey?: string | number }) => {
                const s = specs.find((x) => x.key === item.dataKey);
                return [(s?.axis === 'right' && fmtY2 ? fmtY2 : fmtY)(v), name];
              }}
              {...(tooltipRank ? { content: <RankedTooltip fmtX={fmtX} fmtY={fmtY} fmtY2={fmtY2} specs={specs} limit={tooltipRank} /> } : {})}
            />
            {zero ? <ReferenceLine yAxisId="left" y={0} stroke={th['--muted']} strokeDasharray="3 3" /> : null}
            {refY ? <ReferenceLine yAxisId="left" y={refY.y} stroke="#ff7a00" strokeDasharray="4 3" label={{ value: refY.label, fill: '#ff7a00', fontSize: 10, position: 'insideTopRight' }} /> : null}
            {specs.filter((s) => !hidden.has(s.key)).map((s) => {
              const common = { key: s.key, dataKey: s.key, name: s.name, yAxisId: s.axis, ...anim(animationMs) };
              if (s.kind === 'bar')
                return (
                  <Bar {...common} fill={s.color} stackId={s.stack} maxBarSize={36} radius={0}>
                    {s.signColor ? data.map((r, i) => <Cell key={i} fill={(r[s.key] ?? 0) < 0 ? DOWN : s.color} />) : null}
                  </Bar>
                );
              if (s.kind === 'area')
                return <Area {...common} type="monotone" stroke={s.color} strokeWidth={s.stack ? 1 : 2} fill={`url(#g-${s.key.replace(/[^a-z0-9]/gi, '')})`} stackId={s.stack} dot={false} activeDot={{ r: 3 }} connectNulls />;
              return <Line {...common} type="monotone" stroke={s.color} strokeWidth={2} strokeDasharray={s.dashed ? '5 4' : undefined} dot={false} activeDot={{ r: 3 }} connectNulls />;
            })}
            {brush && data.length > 12 ? (
              <Brush dataKey={xKey} height={22} stroke="#ff7a00" fill={th['--card']} travellerWidth={8} tickFormatter={fmtX} />
            ) : null}
          </ComposedChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}

/* ---------------- Back-compat single/multi series wrapper ---------------- */

export type Series = { name: string; color: string; points: { t: number; v: number }[] };

export function Chart({ series, type = 'line', height = 240, fmtY, fmtX, zero = false, brush = false, loading, empty }: {
  loading?: boolean | string; empty?: string;
  series: Series[]; type?: 'line' | 'bar' | 'area'; height?: number; fmtY: (v: number) => string; fmtX: (t: number) => string; zero?: boolean; brush?: boolean;
}) {
  const rows = useMemo(() => {
    const map = new Map<number, Record<string, number>>();
    for (const s of series) for (const p of s.points) {
      const r = map.get(p.t) ?? { t: p.t };
      r[s.name] = p.v;
      map.set(p.t, r);
    }
    return [...map.values()].sort((a, b) => a.t - b.t);
  }, [series]);
  return (
    <TSChart data={rows} loading={loading} empty={empty} height={height} fmtY={fmtY} fmtX={fmtX} zero={zero} brush={brush} legend={series.length > 1}
      series={series.map((s) => ({ key: s.name, name: s.name, color: s.color, kind: type, signColor: type === 'bar' }))} />
  );
}

/* ---------------- Donut ---------------- */

export function Donut({ data, height = 240, fmt, center, sub, loading, empty }: { loading?: boolean | string; empty?: string; data: { name: string; value: number; color?: string }[]; height?: number; fmt: (v: number) => string; center?: ReactNode; sub?: ReactNode }) {
  const th = useTheme();
  const total = data.reduce((s, d) => s + d.value, 0) || 1;
  if (!data.length) return <LoadOrEmpty loading={loading} empty={empty} height={height} />;
  const rows = data.map((d, i) => ({ ...d, color: d.color ?? PALETTE[i % PALETTE.length] }));
  return (
    <div className="donut">
      <Watermark />
      <div className="donut-c" style={{ height }}>
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie data={rows} dataKey="value" nameKey="name" innerRadius="62%" outerRadius="92%" paddingAngle={1} stroke={th['--card']} strokeWidth={2} {...anim(800)}>
              {rows.map((r) => <Cell key={r.name} fill={r.color} />)}
            </Pie>
            <Tooltip contentStyle={tipStyle} itemStyle={{ color: th['--fg'] }} formatter={(v: number, n: string) => [`${fmt(v)} · ${((v / total) * 100).toFixed(1)}%`, n]} />
          </PieChart>
        </ResponsiveContainer>
        {center ? <div className="donut-mid"><b>{center}</b>{sub ? <small>{sub}</small> : null}</div> : null}
      </div>
      <ul className="donut-legend">
        {rows.map((r) => (
          <li key={r.name}><i style={{ background: r.color }} /><span>{r.name}</span><b className="num">{fmt(r.value)}</b><small className="num">{((r.value / total) * 100).toFixed(1)}%</small></li>
        ))}
      </ul>
    </div>
  );
}

/* ---------------- Category bars (vertical or horizontal) ---------------- */

export function CatBars({ data, height = 260, fmt, horizontal = false, colorBy, series, loading, empty }: {
  loading?: boolean | string; empty?: string;
  data: Record<string, string | number>[];
  height?: number;
  fmt: (v: number) => string;
  horizontal?: boolean;
  colorBy?: (row: Record<string, string | number>, i: number) => string;
  series?: { key: string; name: string; color: string; stack?: string }[];
}) {
  const th = useTheme();
  const tick = { fill: th['--muted'], fontSize: 10 };
  const sers = series ?? [{ key: 'value', name: 'Value', color: PALETTE[0] }];
  if (!data.length) return <LoadOrEmpty loading={loading} empty={empty} height={height} />;
  return (
    <div className="chart" style={{ height }}>
      <Watermark />
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} layout={horizontal ? 'vertical' : 'horizontal'} margin={{ top: 6, right: 12, left: 0, bottom: 0 }} barCategoryGap="18%" stackOffset="sign">
          <CartesianGrid stroke={th['--border']} horizontal={!horizontal} vertical={horizontal} />
          {horizontal
            ? [
                <XAxis key="x" type="number" tickFormatter={fmt} tick={tick} tickLine={false} axisLine={false} />,
                <YAxis key="y" type="category" dataKey="name" width={78} tick={{ ...tick, fill: th['--fg'] }} tickLine={false} axisLine={false} interval={0} />,
              ]
            : [
                <XAxis key="x" dataKey="name" tick={tick} tickLine={false} axisLine={{ stroke: th['--border'] }} interval={0} angle={data.length > 12 ? -45 : 0} textAnchor={data.length > 12 ? 'end' : 'middle'} height={data.length > 12 ? 48 : 24} />,
                <YAxis key="y" tickFormatter={fmt} width={64} tick={tick} tickLine={false} axisLine={false} />,
              ]}
          <Tooltip cursor={{ fill: th['--hover'] }} contentStyle={tipStyle} labelStyle={{ color: th['--muted'] }} formatter={(v: number, n: string) => [fmt(v), n]} />
          {sers.map((s) => (
            <Bar key={s.key} dataKey={s.key} name={s.name} fill={s.color} stackId={s.stack} maxBarSize={44} {...anim(150)}>
              {!series && colorBy ? data.map((r, i) => <Cell key={i} fill={colorBy(r, i)} />) : null}
            </Bar>
          ))}
          {sers.length > 1 ? <_L wrapperStyle={{ fontSize: 11 }} iconSize={10} iconType="square" /> : null}
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

/* ---------------- Scatter (funding pressure map) ---------------- */

export function Bubbles({ groups, height = 320, fmtX, fmtY, xLabel, yLabel, loading, empty }: {
  loading?: boolean | string; empty?: string;
  groups: { name: string; color: string; points: { x: number; y: number; z: number; label: string }[] }[];
  height?: number; fmtX: (v: number) => string; fmtY: (v: number) => string; xLabel: string; yLabel: string;
}) {
  const th = useTheme();
  const tick = { fill: th['--muted'], fontSize: 10 };
  if (!groups.some((g) => g.points.length)) return <LoadOrEmpty loading={loading} empty={empty} height={height} />;
  return (
    <div className="chart" style={{ height }}>
      <Watermark />
      <ResponsiveContainer width="100%" height="100%">
        <ScatterChart margin={{ top: 10, right: 16, left: 0, bottom: 10 }}>
          <CartesianGrid stroke={th['--border']} />
          <XAxis type="number" dataKey="x" scale="log" domain={['auto', 'auto']} tickFormatter={fmtX} tick={tick} name={xLabel} allowDataOverflow />
          <YAxis type="number" dataKey="y" tickFormatter={fmtY} tick={tick} width={60} name={yLabel} />
          <ZAxis type="number" dataKey="z" range={[30, 900]} />
          <ReferenceLine y={0} stroke={th['--muted']} strokeDasharray="3 3" />
          <Tooltip cursor={{ strokeDasharray: '3 3' }} contentStyle={tipStyle}
            content={({ payload }) => {
              const p = payload?.[0]?.payload as { x: number; y: number; z: number; label: string } | undefined;
              if (!p) return null;
              return <div style={{ ...tipStyle, padding: '6px 8px' }}><b>{p.label}</b><br />{xLabel}: {fmtX(p.x)}<br />{yLabel}: {fmtY(p.y)}</div>;
            }} />
          {groups.map((g) => <Scatter key={g.name} name={g.name} data={g.points} fill={g.color} fillOpacity={0.75} {...anim(150)} />)}
          <_L wrapperStyle={{ fontSize: 11 }} iconSize={10} payload={groups.map((g) => ({ value: g.name, type: 'square' as const, color: g.color, id: g.name }))} />
        </ScatterChart>
      </ResponsiveContainer>
    </div>
  );
}

/* ---------------- Liquidation price map: longs vs shorts by price level ---------------- */

export function LiqLevels({ rows, mark, height = 420, fmt, fmtPrice, loading, empty }: { loading?: boolean | string; empty?: string; rows: { price: number; long: number; short: number }[]; mark: number; height?: number; fmt: (v: number) => string; fmtPrice: (v: number) => string }) {
  const th = useTheme();
  const tick = { fill: th['--muted'], fontSize: 10 };
  const data = rows.map((r) => ({ name: fmtPrice(r.price), price: r.price, long: r.long, short: r.short }));
  let markName: string | undefined;
  let best = Infinity;
  for (const d of data) { const g = Math.abs(d.price - mark); if (g < best) { best = g; markName = d.name; } }
  if (!rows.some((r) => r.long || r.short)) return <LoadOrEmpty loading={loading} empty={empty ?? 'No estimated liquidation levels in this market.'} height={height} />;
  return (
    <div className="chart" style={{ height }}>
      <Watermark />
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} layout="vertical" margin={{ top: 4, right: 16, left: 4, bottom: 0 }} barCategoryGap={1}>
          <CartesianGrid stroke={th['--border']} horizontal={false} />
          <XAxis type="number" domain={[0, (max: number) => (max > 0 ? max * 1.08 : 1)]} tickFormatter={fmt} tick={tick} tickLine={false} axisLine={false} />
          <YAxis type="category" dataKey="name" width={84} tick={tick} tickLine={false} axisLine={false} interval={Math.max(0, Math.floor(data.length / 18))} />
          <Tooltip cursor={{ fill: th['--hover'] }} contentStyle={tipStyle} labelFormatter={(l) => `Liquidation price ≈ ${l}`} formatter={(v: number, n: string) => [fmt(v), n]} />
          {markName ? <ReferenceLine y={markName} stroke="#ff7a00" strokeDasharray="4 3" label={{ value: `mark ${fmtPrice(mark)}`, fill: '#ff7a00', fontSize: 10, position: 'insideRight' }} /> : null}
          <Bar dataKey="long" name="Longs liquidated (price falls)" stackId="x" fill={UP} {...anim(150)} />
          <Bar dataKey="short" name="Shorts liquidated (price rises)" stackId="x" fill={DOWN} {...anim(150)} />
          <_L wrapperStyle={{ fontSize: 11 }} iconSize={10} iconType="square" />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

/* ---------------- Order book depth ---------------- */

export function Depth({ bids, asks, height = 240, fmtPrice }: { bids: [number, number][]; asks: [number, number][]; height?: number; fmtPrice: (v: number) => string }) {
  const th = useTheme();
  const data = useMemo(() => {
    const b: { p: number; bid?: number; ask?: number }[] = [];
    let c = 0;
    for (const [p, s] of [...bids].sort((x, y) => y[0] - x[0])) { c += s; b.push({ p, bid: c }); }
    const a: { p: number; bid?: number; ask?: number }[] = [];
    c = 0;
    for (const [p, s] of [...asks].sort((x, y) => x[0] - y[0])) { c += s; a.push({ p, ask: c }); }
    return [...b.reverse(), ...a];
  }, [bids, asks]);
  if (!data.length) return <LoadOrEmpty label="Loading order book…" empty="The book is empty right now." height={height} />;
  const tick = { fill: th['--muted'], fontSize: 10 };
  return (
    <div className="chart" style={{ height }}>
      <Watermark />
      <ResponsiveContainer width="100%" height="100%">
        <ComposedChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
          <CartesianGrid stroke={th['--border']} vertical={false} />
          <XAxis dataKey="p" type="number" domain={['dataMin', 'dataMax']} tickFormatter={fmtPrice} tick={tick} minTickGap={40} />
          <YAxis tick={tick} width={50} tickLine={false} axisLine={false} />
          <Tooltip contentStyle={tipStyle} labelFormatter={(p) => fmtPrice(Number(p))} formatter={(v: number, n: string) => [v.toLocaleString('en-US', { maximumFractionDigits: 4 }), n]} />
          <Area type="stepAfter" dataKey="bid" name="Bids (cumulative size)" stroke={UP} fill={UP} fillOpacity={0.18} isAnimationActive={false} connectNulls={false} />
          <Area type="stepBefore" dataKey="ask" name="Asks (cumulative size)" stroke={DOWN} fill={DOWN} fillOpacity={0.18} isAnimationActive={false} connectNulls={false} />
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  );
}

/* ---------------- Sparkline & gauge (plain SVG, cheap for long tables) ---------------- */

export function Spark({ values, w = 96, h = 28, color }: { values: number[]; w?: number; h?: number; color?: string }) {
  if (values.length < 2) return <span className="muted">—</span>;
  const min = Math.min(...values), max = Math.max(...values);
  const span = max - min || 1;
  const pts = values.map((v, i) => `${((i / (values.length - 1)) * w).toFixed(1)},${(h - 2 - ((v - min) / span) * (h - 4)).toFixed(1)}`);
  const c = color ?? (values.at(-1)! >= values[0] ? UP : DOWN);
  return (
    <svg className="spark" width={w} height={h} viewBox={`0 0 ${w} ${h}`} aria-hidden>
      <polygon points={`0,${h} ${pts.join(' ')} ${w},${h}`} fill={c} opacity={0.12} />
      <polyline points={pts.join(' ')} fill="none" stroke={c} strokeWidth={1.5} />
    </svg>
  );
}

export function Gauge({ value, min = 0, max = 100, label, color }: { value: number; min?: number; max?: number; label: ReactNode; color?: string }) {
  const k = Math.max(0, Math.min(1, (value - min) / (max - min)));
  const a = Math.PI * (1 - k);
  const r = 70, cx = 90, cy = 86;
  const x = cx + r * Math.cos(a), y = cy - r * Math.sin(a);
  const c = color ?? (k < 0.25 ? DOWN : k < 0.45 ? '#f59e0b' : k < 0.55 ? '#facc15' : UP);
  return (
    <svg viewBox="0 0 180 110" className="gauge" role="img">
      <path d={`M ${cx - r} ${cy} A ${r} ${r} 0 0 1 ${cx + r} ${cy}`} fill="none" stroke="var(--card-2)" strokeWidth={14} />
      <path d={`M ${cx - r} ${cy} A ${r} ${r} 0 0 1 ${x.toFixed(2)} ${y.toFixed(2)}`} fill="none" stroke={c} strokeWidth={14} className="gauge-arc" />
      <text x={cx} y={cy - 8} textAnchor="middle" fontSize="28" fontWeight="800" fill={c} fontFamily="var(--font-mono)">{Math.round(value)}</text>
      <text x={cx} y={cy + 14} textAnchor="middle" fontSize="11" fill="var(--muted)">{label}</text>
    </svg>
  );
}
