'use client';
import { useMemo } from 'react';
import {
  Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from 'recharts';

export type Series = { name: string; color: string; points: { t: number; v: number }[] };

/** Recharts wrapper in the Phoenix orange style: crosshair tooltip, animated transitions. */
export function Chart({
  series,
  type = 'line',
  height = 240,
  fmtY,
  fmtX,
  zero = false,
}: {
  series: Series[];
  type?: 'line' | 'bar' | 'area';
  height?: number;
  fmtY: (v: number) => string;
  fmtX: (t: number) => string;
  zero?: boolean;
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
  if (!rows.length) return <div className="empty" style={{ height }}>No data yet.</div>;

  const axis = { stroke: 'var(--muted)', fontSize: 10, fontFamily: 'var(--font-mono)', tickLine: false, axisLine: false } as const;
  const common = (
    <>
      <CartesianGrid stroke="var(--border)" vertical={false} />
      <XAxis dataKey="t" tickFormatter={fmtX} minTickGap={40} {...axis} />
      <YAxis tickFormatter={fmtY} width={64} {...axis} domain={zero || type === 'bar' ? ['auto', 'auto'] : ['auto', 'auto']} />
      <Tooltip
        cursor={type === 'bar' ? { fill: 'var(--hover)' } : { stroke: 'var(--muted)', strokeDasharray: '3 3' }}
        contentStyle={{ background: 'var(--bg)', border: '1px solid var(--border-strong)', borderRadius: 0, fontSize: 12, fontFamily: 'var(--font-mono)' }}
        labelStyle={{ color: 'var(--muted)' }}
        itemStyle={{ color: 'var(--fg)', padding: 0 }}
        labelFormatter={(t) => fmtX(Number(t))}
        formatter={(v: number, name: string) => [fmtY(v), series.length > 1 ? name : '']}
        separator={series.length > 1 ? ': ' : ''}
      />
      {zero ? <ReferenceLine y={0} stroke="var(--muted)" strokeDasharray="3 3" /> : null}
    </>
  );
  const anim = { isAnimationActive: true, animationDuration: 500, animationEasing: 'ease-out' as const };

  return (
    <div className="chart" style={{ height }}>
      <ResponsiveContainer width="100%" height="100%">
        {type === 'bar' ? (
          <BarChart data={rows} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
            {common}
            {series.map((s) => (
              <Bar key={s.name} dataKey={s.name} fill={s.color} maxBarSize={28} {...anim}>
                {rows.map((r, i) => <Cell key={i} fill={(r[s.name] ?? 0) < 0 ? 'var(--down)' : s.color} />)}
              </Bar>
            ))}
          </BarChart>
        ) : type === 'area' ? (
          <AreaChart data={rows} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
            <defs>
              {series.map((s, i) => (
                <linearGradient key={s.name} id={`fill${i}`} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor={s.color} stopOpacity={0.28} />
                  <stop offset="100%" stopColor={s.color} stopOpacity={0} />
                </linearGradient>
              ))}
            </defs>
            {common}
            {series.map((s, i) => (
              <Area key={s.name} type="monotone" dataKey={s.name} stroke={s.color} strokeWidth={2} fill={`url(#fill${i})`} dot={false} activeDot={{ r: 3 }} connectNulls {...anim} />
            ))}
          </AreaChart>
        ) : (
          <LineChart data={rows} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
            {common}
            {series.map((s) => (
              <Line key={s.name} type="monotone" dataKey={s.name} stroke={s.color} strokeWidth={2} dot={false} activeDot={{ r: 3 }} connectNulls {...anim} />
            ))}
          </LineChart>
        )}
      </ResponsiveContainer>
    </div>
  );
}
