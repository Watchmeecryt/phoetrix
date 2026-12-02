'use client';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { short, explorerAddr } from '@/lib/fmt';

export function Panel({ title, note, right, children, pad = false, id, tip }: { title: string; note?: ReactNode; right?: ReactNode; children: ReactNode; pad?: boolean; id?: string; tip?: string }) {
  return (
    <section className="panel" id={id}>
      <div className="panel-h">
        <h2>{title}{tip ? <Tip text={tip} /> : null}</h2>
        {note ? <span className="note">{note}</span> : null}
        <span className="sp" />
        {right}
      </div>
      {pad ? <div className="panel-b">{children}</div> : children}
    </section>
  );
}

export function Kpi({ label, value, sub, tip }: { label: string; value: ReactNode; sub?: ReactNode; tip?: string }) {
  return (
    <div className="kpi">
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

export function Addr({ address, profile = true, external = false }: { address: string; profile?: boolean; external?: boolean }) {
  const text = <span className="mono" title={address}>{short(address)}</span>;
  if (external) return <a href={explorerAddr(address)} target="_blank" rel="noreferrer">{text}</a>;
  return profile ? <Link href={`/trader/${address}`} className="accent">{text}</Link> : text;
}

export function Empty({ children }: { children: ReactNode }) {
  return <div className="empty">{children}</div>;
}

export function Skeleton({ rows = 6 }: { rows?: number }) {
  return (
    <div className="panel-b" style={{ display: 'grid', gap: 12 }}>
      {Array.from({ length: rows }).map((_, i) => (
        <div className="skeleton" key={i} style={{ width: `${70 + ((i * 13) % 30)}%` }} />
      ))}
    </div>
  );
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
