'use client';
import Link from 'next/link';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ICamera, IExpand } from './icons';
import { snapshotPanel } from './Snapshot';
import { Loader } from './Brand';
import { short, explorerAddr } from '@/lib/fmt';

export function Panel({ title, note, right, children, pad = false, id, tip, expandable = false, snapshot = true, className = '', toolbar }: { title: string; note?: ReactNode; right?: ReactNode; children: ReactNode; pad?: boolean; id?: string; tip?: string; expandable?: boolean; snapshot?: boolean; className?: string; toolbar?: ReactNode }) {
  const [full, setFull] = useState(false);
  const [saving, setSaving] = useState(false);
  const box = useRef<HTMLElement>(null);
  useEffect(() => {
    if (!full) return;
    const k = (e: KeyboardEvent) => e.key === 'Escape' && setFull(false);
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [full]);
  const save = async () => {
    if (!box.current || saving) return;
    setSaving(true);
    try { await snapshotPanel(box.current, title); } finally { setSaving(false); }
  };
  return (
    <section ref={box} className={`panel ${full ? 'full' : ''} ${className}`} id={id}>
      <div className="panel-h">
        <h2>{title}{tip ? <Tip text={tip} /> : null}</h2>
        {note ? <span className="note">{note}</span> : null}
        <span className="sp" />
        {right}
        {snapshot ? (
          <button type="button" className="x-btn" onClick={save} disabled={saving} aria-label="Save chart as image" title="Save chart as image">
            <ICamera />
          </button>
        ) : null}
        {expandable ? (
          <button type="button" className="x-btn" onClick={() => setFull((f) => !f)} aria-label={full ? 'Close full screen' : 'Full screen'} title={full ? 'Close (Esc)' : 'Full screen'}>
            {full ? '✕' : <IExpand />}
          </button>
        ) : null}
      </div>
      {toolbar ? <div className="toolbar">{toolbar}</div> : null}
      {pad ? <div className="panel-b">{children}</div> : children}
    </section>
  );
}

export function Switch({ on, onChange, label }: { on: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button type="button" role="switch" aria-checked={on} className={`switch ${on ? 'on' : ''}`} onClick={() => onChange(!on)} style={{ background: 'none', border: 0, padding: 0 }}>
      <i />
      {label}
    </button>
  );
}

export function Chips<T extends string>({ value, options, onToggle }: { value: T[]; options: { v: T; l: string; img?: string | null; color?: string }[]; onToggle: (v: T) => void }) {
  return (
    <div className="chips">
      {options.map((o) => (
        <button key={o.v} type="button" className={value.includes(o.v) ? 'on' : ''} aria-pressed={value.includes(o.v)} onClick={() => onToggle(o.v)}>
          {o.color ? <i style={{ background: o.color }} /> : null}
          {o.img ? <img src={o.img} alt="" /> : null}
          {o.l}
        </button>
      ))}
    </div>
  );
}

export type Range = '1D' | '7D' | '30D' | '90D' | '1Y' | 'ALL';
export const RANGES: { v: Range; l: string }[] = [
  { v: '7D', l: '7D' },
  { v: '30D', l: '30D' },
  { v: '90D', l: '90D' },
  { v: '1Y', l: '1Y' },
  { v: 'ALL', l: 'All' },
];
export function inRange<T extends { t: number }>(rows: T[], r: Range) {
  if (r === 'ALL') return rows;
  const d = { '1D': 1, '7D': 7, '30D': 30, '90D': 90, '1Y': 365 }[r];
  const cut = Date.now() - d * 86400000;
  return rows.filter((x) => x.t >= cut);
}
export function cumulate<T extends Record<string, number>>(rows: T[], keys: string[]) {
  const acc: Record<string, number> = {};
  return rows.map((r) => {
    const o: Record<string, number> = { ...r };
    for (const k of keys) { acc[k] = (acc[k] || 0) + (Number(r[k]) || 0); o[k] = acc[k]; }
    return o as T;
  });
}

export function Kpi({ label, value, sub, tip, className }: { label: string; value: ReactNode; sub?: ReactNode; tip?: string; className?: string }) {
  return (
    <div className={className ? `kpi ${className}` : 'kpi'}>
      <div className="l">{label}{tip ? <Tip text={tip} /> : null}</div>
      <div className="v">{value}</div>
      {sub ? <div className="s">{sub}</div> : null}
    </div>
  );
}

export function Seg<T extends string>({ value, options, onChange, label }: { value: T; options: { v: T; l: string }[]; onChange: (v: T) => void; label?: string }) {
  return (
    <div className="seg" role="group" aria-label={label}>
      {options.map((o) => (
        <button key={o.v} type="button" className={o.v === value ? 'on' : ''} aria-pressed={o.v === value} onClick={() => onChange(o.v)}>
          {o.l}
        </button>
      ))}
    </div>
  );
}

export function Pager({ page, pages, total, onPage, unit = 'rows' }: { page: number; pages: number; total: number; onPage: (p: number) => void; unit?: string }) {
  if (total === 0) return null;
  return (
    <div className="pager">
      <span>
        Page {page} of {Math.max(1, pages)} · {total.toLocaleString()} {unit}
      </span>
      <span className="sp" />
      <button className="btn" type="button" disabled={page <= 1} onClick={() => onPage(1)} aria-label="First page">«</button>
      <button className="btn" type="button" disabled={page <= 1} onClick={() => onPage(page - 1)}>Prev</button>
      <button className="btn" type="button" disabled={page >= pages} onClick={() => onPage(page + 1)}>Next</button>
    </div>
  );
}

export function paginate<T>(rows: T[], page: number, size = 8) {
  const pages = Math.max(1, Math.ceil(rows.length / size));
  const p = Math.min(Math.max(1, page), pages);
  return { rows: rows.slice((p - 1) * size, p * size), page: p, pages, total: rows.length };
}

export function Sym({ symbol, logo, name, href }: { symbol: string; logo?: string | null; name?: string; href?: string }) {
  const inner = (
    <span className="sym">
      {logo ? <img src={logo} alt="" loading="lazy" /> : <span className="ph">{symbol.slice(0, 2)}</span>}
      {symbol}
      {name && name !== symbol ? <small className="hide-sm">{name}</small> : null}
    </span>
  );
  return href ? <Link href={href}>{inner}</Link> : inner;
}

export function Avatar({ address, size = 20 }: { address: string; size?: number }) {
  return <img className="avatar" src={`/api/avatar/${address}`} alt="" width={size} height={size} loading="lazy" decoding="async" />;
}

export function Addr({ address, profile = true, external = false, avatar = true }: { address: string; profile?: boolean; external?: boolean; avatar?: boolean }) {
  const text = <span className="addr">{avatar ? <Avatar address={address} size={18} /> : null}<span className="mono" title={address}>{short(address)}</span></span>;
  if (external) return <a href={explorerAddr(address)} target="_blank" rel="noreferrer">{text}</a>;
  return profile ? <Link href={`/trader/${address}`} className="accent">{text}</Link> : text;
}

export function Empty({ children }: { children: ReactNode }) {
  return <div className="empty">{children}</div>;
}

export function Skeleton({ rows = 6, label = 'Loading…' }: { rows?: number; label?: string }) {
  return <Loader label={label} height={Math.max(140, rows * 26 + 40)} />;
}

export function SortTh<K extends string>({ k, label, sort, dir, onSort, right = true, className = '' }: { k: K; label: string; sort: K; dir: 1 | -1; onSort: (k: K) => void; right?: boolean; className?: string }) {
  const on = sort === k;
  return (
    <th className={`sortable ${right ? 'r' : ''} ${on ? 'sorted' : ''} ${className}`} onClick={() => onSort(k)} aria-sort={on ? (dir === -1 ? 'descending' : 'ascending') : 'none'}>
      {label}
      {on ? (dir === -1 ? ' ↓' : ' ↑') : ''}
    </th>
  );
}

/** Small "i" marker with a plain-word explanation on hover or focus. */
export function Tip({ text }: { text: string }) {
  return <span className="tip-i" tabIndex={0} data-tip={text} aria-label={text} role="note">i</span>;
}
