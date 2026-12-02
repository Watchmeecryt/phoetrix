'use client';
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { rwaTag } from '@/components/FundingDetail';
import { ISearch } from '@/components/icons';
import { Sym } from '@/components/ui';

export type MarketOption = { symbol: string; name: string; logo?: string | null; sector?: string };

function matches(m: MarketOption, q: string) {
  if (!q) return true;
  const tag = m.sector ? rwaTag({ sector: m.sector }) : null;
  const hay = `${m.symbol} ${m.name} ${m.sector ?? ''} ${tag ?? ''}`.toLowerCase();
  return q.split(/\s+/).filter(Boolean).every((w) => hay.includes(w));
}

export function MarketSelect({
  markets,
  value,
  onChange,
  allowEmpty = false,
  emptyLabel = 'All markets',
  label = 'Choose market',
}: {
  markets: MarketOption[];
  value: string;
  onChange: (symbol: string) => void;
  allowEmpty?: boolean;
  emptyLabel?: string;
  label?: string;
}) {
  const rid = useId();
  const listId = `${rid}-list`;
  const btnRef = useRef<HTMLButtonElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const [hi, setHi] = useState(0);
  const [pos, setPos] = useState<{ top: number; left: number; width: number; maxH: number } | null>(null);

  const selected = markets.find((m) => m.symbol === value) ?? null;
  const rows = useMemo(() => {
    const items: { symbol: string; name: string; logo?: string | null; sector?: string; empty?: boolean }[] = [];
    if (allowEmpty) items.push({ symbol: '', name: emptyLabel, empty: true });
    items.push(...markets.filter((m) => matches(m, q.trim().toLowerCase())));
    return items;
  }, [markets, q, allowEmpty, emptyLabel]);

  const place = () => {
    const btn = btnRef.current;
    if (!btn) return;
    const r = btn.getBoundingClientRect();
    const width = Math.min(Math.max(r.width, 280), Math.min(400, window.innerWidth - 16));
    const left = Math.min(Math.max(8, r.right - width), window.innerWidth - width - 8);
    const spaceBelow = window.innerHeight - r.bottom - 12;
    const spaceAbove = r.top - 12;
    const flip = spaceBelow < 220 && spaceAbove > spaceBelow;
    const maxH = Math.min(380, Math.max(160, flip ? spaceAbove : spaceBelow));
    const top = flip ? r.top - 4 : r.bottom + 4;
    setPos({ top, left, width, maxH });
  };

  useEffect(() => {
    if (!open) return;
    place();
    const t = window.setTimeout(() => searchRef.current?.focus(), 0);
    const on = () => place();
    window.addEventListener('resize', on);
    window.addEventListener('scroll', on, true);
    const down = (e: MouseEvent) => {
      const t = e.target as Node;
      if (btnRef.current?.contains(t) || listRef.current?.contains(t)) return;
      setOpen(false);
    };
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.preventDefault(); setOpen(false); btnRef.current?.focus(); } };
    document.addEventListener('mousedown', down);
    document.addEventListener('keydown', key);
    return () => {
      window.clearTimeout(t);
      window.removeEventListener('resize', on);
      window.removeEventListener('scroll', on, true);
      document.removeEventListener('mousedown', down);
      document.removeEventListener('keydown', key);
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const i = Math.max(0, rows.findIndex((r) => r.symbol === value));
    setHi(i);
  }, [open, value, rows]);

  useEffect(() => {
    if (!open) return;
    const el = listRef.current?.querySelector(`[data-idx="${hi}"]`);
    el?.scrollIntoView({ block: 'nearest' });
  }, [hi, open]);

  const choose = (symbol: string) => {
    onChange(symbol);
    setOpen(false);
    setQ('');
    btnRef.current?.focus();
  };

  const move = (dir: number) => {
    if (!rows.length) return;
    setHi((i) => (i + dir + rows.length) % rows.length);
  };

  const onSearchKey = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); move(1); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); move(-1); }
    else if (e.key === 'Home') { e.preventDefault(); setHi(0); }
    else if (e.key === 'End') { e.preventDefault(); setHi(rows.length - 1); }
    else if (e.key === 'Enter') { e.preventDefault(); if (rows[hi]) choose(rows[hi].symbol); }
  };

  const flipped = !!(pos && btnRef.current && pos.top < btnRef.current.getBoundingClientRect().top);

  return (
    <div className="msel">
      <button
        ref={btnRef}
        type="button"
        className="msel-btn"
        aria-label={label}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        onClick={() => { setOpen((o) => !o); setQ(''); }}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown' || e.key === 'Enter' || e.key === ' ') {
            if (!open) { e.preventDefault(); setOpen(true); }
          }
        }}
      >
        {selected ? (
          <Sym symbol={selected.symbol} logo={selected.logo} name={selected.name} />
        ) : allowEmpty ? (
          <span className="muted">{emptyLabel}</span>
        ) : (
          <span className="muted">Select a market</span>
        )}
        <span className="msel-chev" aria-hidden>▾</span>
      </button>
      {open && pos && createPortal(
        <div
          ref={listRef}
          className={`msel-pop ${flipped ? 'up' : ''}`}
          style={{
            top: flipped ? undefined : pos.top,
            bottom: flipped ? window.innerHeight - pos.top : undefined,
            left: pos.left,
            width: pos.width,
          }}
          role="presentation"
        >
          <div className="msel-search">
            <ISearch />
            <input
              ref={searchRef}
              className="input"
              value={q}
              onChange={(e) => { setQ(e.target.value); setHi(0); }}
              onKeyDown={onSearchKey}
              placeholder="Search markets"
              aria-label="Search markets"
              aria-controls={listId}
              aria-activedescendant={rows[hi] ? `${rid}-opt-${hi}` : undefined}
              autoComplete="off"
              spellCheck={false}
            />
          </div>
          <div id={listId} role="listbox" className="msel-list" style={{ maxHeight: pos.maxH - 52 }} aria-label={label}>
            {rows.length === 0 ? <div className="msel-empty">No markets match “{q}”.</div> : rows.map((m, i) => {
              const tag = m.sector && !m.empty ? rwaTag({ sector: m.sector }) : null;
              const isSel = m.symbol === value;
              return (
                <button
                  key={m.empty ? '__all' : m.symbol}
                  type="button"
                  role="option"
                  id={`${rid}-opt-${i}`}
                  data-idx={i}
                  aria-selected={isSel}
                  className={`msel-opt ${i === hi ? 'on' : ''} ${isSel ? 'cur' : ''}`}
                  onMouseEnter={() => setHi(i)}
                  onClick={() => choose(m.symbol)}
                >
                  {m.empty ? <span>{m.name}</span> : (
                    <>
                      <Sym symbol={m.symbol} logo={m.logo} name={m.name} />
                      {tag ? <span className="tag rwa">{tag}</span> : null}
                    </>
                  )}
                </button>
              );
            })}
          </div>
        </div>,
        document.body,
      )}
    </div>
  );
}
