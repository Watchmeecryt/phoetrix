'use client';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  IBuilding, ICollapse, IDrop, IFees, IFunding, IGlobe, ILayers, ILive, IMarkets, IMenu, IMoon, IOverview, ISearch, IShield, ISun, ITrophy, IUser, IVersus,
} from './icons';
import { Ticker } from './Ticker';
import { WalletButton, WalletProvider } from './Wallet';
import type { MarketRow } from '@/lib/types';

export const NAV_GROUPS = [
  {
    label: 'Markets',
    items: [
      { href: '/', label: 'Overview', icon: IOverview },
      { href: '/markets', label: 'Perp markets', icon: IMarkets },
      { href: '/rwa', label: 'Stocks & commodities', icon: IBuilding },
      { href: '/funding', label: 'Funding & carry', icon: IFunding },
      { href: '/open-interest', label: 'Open interest', icon: ILayers },
      { href: '/live', label: 'Live trades', icon: ILive },
    ],
  },
  {
    label: 'Traders & risk',
    items: [
      { href: '/traders', label: 'Traders', icon: ITrophy },
      { href: '/trader', label: 'Trader lookup', icon: IUser },
      { href: '/versus', label: 'Versus', icon: IVersus },
      { href: '/risk', label: 'Risk', icon: IShield },
      { href: '/liquidations', label: 'Liquidations', icon: IDrop },
    ],
  },
  {
    label: 'Protocol',
    items: [
      { href: '/fees', label: 'Fees & TVL', icon: IFees },
      { href: '/global', label: 'Global context', icon: IGlobe },
    ],
  },
];
const NAV = NAV_GROUPS.flatMap((g) => g.items);

function isOn(href: string, path: string) {
  if (href === '/') return path === '/';
  if (href === '/trader') return path === '/trader' || path.startsWith('/trader/');
  return path === href || path.startsWith(href + '/');
}

function title(path: string) {
  if (path.startsWith('/markets/')) return `Market · ${decodeURIComponent(path.split('/')[2] || '')}`;
  if (path.startsWith('/trader/')) return 'Trader profile';
  return NAV.find((n) => isOn(n.href, path))?.label ?? 'Emberscope';
}

function ThemeToggle() {
  const [theme, setTheme] = useState<'dark' | 'light'>('dark');
  useEffect(() => setTheme((document.documentElement.dataset.theme as 'dark' | 'light') || 'dark'), []);
  const flip = () => {
    const next = theme === 'dark' ? 'light' : 'dark';
    document.documentElement.dataset.theme = next;
    localStorage.setItem('es-theme', next);
    setTheme(next);
  };
  return (
    <button type="button" className="btn icon" onClick={flip} aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'} title="Theme">
      {theme === 'dark' ? <ISun /> : <IMoon />}
    </button>
  );
}

/* ---------------- Command palette (⌘K / Ctrl+K) ---------------- */

type Hit = { href: string; label: string; sub: string; logo?: string | null };

function Palette({ open, onClose }: { open: boolean; onClose: () => void }) {
  const router = useRouter();
  const [q, setQ] = useState('');
  const [sel, setSel] = useState(0);
  const [markets, setMarkets] = useState<MarketRow[]>([]);
  const [busy, setBusy] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (!open) return;
    setQ('');
    setSel(0);
    setTimeout(() => inputRef.current?.focus(), 10);
    if (!markets.length) fetch('/api/markets').then((r) => r.json()).then((m) => Array.isArray(m) && setMarkets(m)).catch(() => {});
  }, [open, markets.length]);
  const hits = useMemo<Hit[]>(() => {
    const s = q.trim().toLowerCase();
    const pages = NAV.map((n) => ({ href: n.href, label: n.label, sub: 'Page' }));
    const mk = markets.map((m) => ({ href: `/markets/${m.symbol}`, label: m.symbol, sub: `${m.name} · ${m.sector}`, logo: m.logo }));
    if (!s) return [...pages, ...mk.slice(0, 8)];
    const out: Hit[] = [];
    if (s.length >= 32 || s.endsWith('.sol')) out.push({ href: `__trader:${q.trim()}`, label: q.trim().length > 20 ? `${q.trim().slice(0, 6)}…${q.trim().slice(-6)}` : q.trim(), sub: 'Open trader profile' });
    out.push(...pages.filter((p) => p.label.toLowerCase().includes(s)));
    out.push(...mk.filter((m) => m.label.toLowerCase().startsWith(s) || m.sub.toLowerCase().includes(s)).slice(0, 12));
    return out;
  }, [q, markets]);
  const go = async (h: Hit | undefined) => {
    if (!h) return;
    if (h.href.startsWith('__trader:')) {
      setBusy(true);
      try {
        const r = await fetch(`/api/resolve?q=${encodeURIComponent(h.href.slice(9))}`);
        const j = await r.json();
        if (r.ok && j.address) router.push(`/trader/${j.address}`);
      } finally {
        setBusy(false);
      }
    } else router.push(h.href);
    onClose();
  };
  if (!open) return null;
  return (
    <div className="pal-wrap" onClick={onClose} role="presentation">
      <div className="pal" role="dialog" aria-modal="true" aria-label="Search and jump" onClick={(e) => e.stopPropagation()}>
        <div className="pal-in">
          <ISearch />
          <input
            ref={inputRef}
            value={q}
            onChange={(e) => { setQ(e.target.value); setSel(0); }}
            placeholder="Jump to a page, a market, a wallet or name.sol…"
            onKeyDown={(e) => {
              if (e.key === 'ArrowDown') { e.preventDefault(); setSel((s) => Math.min(hits.length - 1, s + 1)); }
              if (e.key === 'ArrowUp') { e.preventDefault(); setSel((s) => Math.max(0, s - 1)); }
              if (e.key === 'Enter') void go(hits[sel]);
              if (e.key === 'Escape') onClose();
            }}
          />
          <kbd>esc</kbd>
        </div>
        <ul className="pal-list">
          {hits.map((h, i) => (
            <li key={h.href + h.label}>
              <button type="button" className={i === sel ? 'on' : ''} onMouseEnter={() => setSel(i)} onClick={() => void go(h)}>
                {h.logo ? <img src={h.logo} alt="" /> : <span className="ph">{h.sub === 'Page' ? '↗' : '◎'}</span>}
                <b>{h.label}</b>
                <small>{busy && h.href.startsWith('__trader:') ? 'Looking up…' : h.sub}</small>
              </button>
            </li>
          ))}
          {!hits.length ? <li className="muted" style={{ padding: 14 }}>Nothing matches.</li> : null}
        </ul>
      </div>
    </div>
  );
}

export function Shell({ children }: { children: ReactNode }) {
  const path = usePathname() || '/';
  const [drawer, setDrawer] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const [pal, setPal] = useState(false);
  useEffect(() => setDrawer(false), [path]);
  useEffect(() => {
    setCollapsed(localStorage.getItem('es-side') === 'mini');
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setPal((p) => !p); }
      if (e.key === 'Escape') setDrawer(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  const toggleMenu = () => {
    // Phones: slide-in drawer. Tablets and desktops: collapse the sidebar to an icon rail and back.
    if (window.matchMedia('(max-width: 760px)').matches) setDrawer((d) => !d);
    else setCollapsed((c) => { localStorage.setItem('es-side', c ? 'full' : 'mini'); return !c; });
  };
  return (
    <WalletProvider>
      <div className={`app ${collapsed ? 'mini' : ''}`}>
        <aside className={`side ${drawer ? 'open' : ''}`} aria-label="Main">
          <Link href="/" className="brand">
            <img src="/logo.png" alt="" width={32} height={32} />
            <span>
              <b>Emberscope</b>
              <small>Phoenix perps analytics</small>
            </span>
          </Link>
          <nav className="nav">
            {NAV_GROUPS.map((g) => (
              <div key={g.label} className="nav-g">
                <div className="nav-l">{g.label}</div>
                {g.items.map(({ href, label, icon: Icon }) => {
                  const on = isOn(href, path);
                  return (
                    <Link key={href} href={href} className={on ? 'on' : ''} title={label} aria-current={on ? 'page' : undefined}>
                      <Icon />
                      <span>{label}</span>
                    </Link>
                  );
                })}
              </div>
            ))}
          </nav>
          <button type="button" className="side-search" onClick={() => setPal(true)} title="Search (Ctrl K)">
            <ISearch /><span>Search</span><kbd>⌘K</kbd>
          </button>
          <div className="side-foot">
            <span>Live data from Phoenix on Solana. Read-only.</span>
          </div>
        </aside>
        <div className="scrim" onClick={() => setDrawer(false)} />
        <div className="main">
          <header className="top">
            <div className="topbar">
              <button type="button" className="btn icon" onClick={toggleMenu} aria-label={collapsed ? 'Expand menu' : 'Toggle menu'} aria-expanded={drawer || !collapsed} title="Menu">
                <span className="only-sm"><IMenu /></span>
                <span className="hide-sm"><ICollapse /></span>
              </button>
              <h1>{title(path)}</h1>
              <span className="live-dot hide-sm" title="Prices stream live; panels refresh every 30 seconds">Live · auto refresh 30s</span>
              <span className="sp" />
              <button type="button" className="search-btn" onClick={() => setPal(true)} aria-label="Search">
                <ISearch /><span className="hide-sm">Search markets, wallets…</span><kbd className="hide-sm">⌘K</kbd>
              </button>
              <ThemeToggle />
              <WalletButton />
              <a className="btn primary hide-sm" href="https://www.phoenix.trade" target="_blank" rel="noreferrer">Trade ↗</a>
            </div>
            <Ticker />
          </header>
          <main className="content">{children}</main>
          <footer className="foot">Data from Phoenix&apos;s public API and WebSocket on Solana; TVL and fees from DefiLlama; global context from CoinGecko and alternative.me. Unofficial, read-only.</footer>
        </div>
      </div>
      <Palette open={pal} onClose={() => setPal(false)} />
    </WalletProvider>
  );
}
