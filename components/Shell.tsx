'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState, type ReactNode } from 'react';
import { IFunding, ILive, IMarkets, IMenu, IMoon, IPulse, IShield, ISun, ITrophy, IUser, IVersus } from './icons';
import { Ticker } from './Ticker';
import { WalletButton, WalletProvider } from './Wallet';

const NAV = [
  { href: '/', label: 'Pulse', icon: IPulse },
  { href: '/markets', label: 'Markets', icon: IMarkets },
  { href: '/live', label: 'Live', icon: ILive },
  { href: '/funding', label: 'Funding', icon: IFunding },
  { href: '/risk', label: 'Risk', icon: IShield },
  { href: '/leaderboard', label: 'Leaderboard', icon: ITrophy },
  { href: '/trader', label: 'Traders', icon: IUser },
  { href: '/versus', label: 'Versus', icon: IVersus },
];

function title(path: string) {
  if (path === '/') return 'Pulse';
  const hit = NAV.find((n) => n.href !== '/' && path.startsWith(n.href));
  if (path.startsWith('/live/')) return `Live · ${decodeURIComponent(path.split('/')[2] || '')}`;
  return hit?.label ?? 'Emberscope';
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

export function Shell({ children }: { children: ReactNode }) {
  const path = usePathname() || '/';
  const [open, setOpen] = useState(false);
  useEffect(() => setOpen(false), [path]);
  return (
    <WalletProvider>
      <div className="app">
        <aside className={`side ${open ? 'open' : ''}`} aria-label="Main">
          <Link href="/" className="brand">
            <img src="/logo.png" alt="" width={32} height={32} />
            <span>
              <b>Emberscope</b>
              <small>Phoenix perps analytics</small>
            </span>
          </Link>
          <nav className="nav">
            {NAV.map(({ href, label, icon: Icon }) => {
              const on = href === '/' ? path === '/' : path.startsWith(href);
              return (
                <Link key={href} href={href} className={on ? 'on' : ''} title={label} aria-current={on ? 'page' : undefined}>
                  <Icon />
                  <span>{label}</span>
                </Link>
              );
            })}
          </nav>
          <div className="side-foot">
            Live data from Phoenix on Solana. Read-only.
            <br />
            <a className="accent" href="https://www.phoenix.trade" target="_blank" rel="noreferrer">Trade on Phoenix ↗</a>
          </div>
        </aside>
        <div className="scrim" onClick={() => setOpen(false)} />
        <div className="main">
          <header className="top">
            <div className="topbar">
              <button type="button" className="btn icon menu-btn" onClick={() => setOpen(true)} aria-label="Open menu"><IMenu /></button>
              <h1>{title(path)}</h1>
              <span className="sp" />
              <ThemeToggle />
              <WalletButton />
            </div>
            <Ticker />
          </header>
          <main className="content">{children}</main>
        </div>
      </div>
    </WalletProvider>
  );
}
