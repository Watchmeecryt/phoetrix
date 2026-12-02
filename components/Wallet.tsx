'use client';
import Link from 'next/link';
import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { IWallet } from './icons';
import { short } from '@/lib/fmt';

type Provider = {
  isPhantom?: boolean;
  isSolflare?: boolean;
  isBackpack?: boolean;
  publicKey?: { toString(): string } | null;
  connect: (o?: { onlyIfTrusted?: boolean }) => Promise<{ publicKey?: { toString(): string } } | void>;
  disconnect?: () => Promise<void>;
};

function providers(): { name: string; p: Provider }[] {
  if (typeof window === 'undefined') return [];
  const w = window as unknown as Record<string, any>;
  const list: { name: string; p: Provider }[] = [];
  if (w.phantom?.solana) list.push({ name: 'Phantom', p: w.phantom.solana });
  if (w.solflare?.connect) list.push({ name: 'Solflare', p: w.solflare });
  if (w.backpack?.solana) list.push({ name: 'Backpack', p: w.backpack.solana });
  if (!list.length && w.solana?.connect) list.push({ name: 'Solana wallet', p: w.solana });
  return list;
}

const Ctx = createContext<{ address: string | null }>({ address: null });
export const useWallet = () => useContext(Ctx);

export function WalletProvider({ children }: { children: ReactNode }) {
  const [address, setAddress] = useState<string | null>(null);
  useEffect(() => {
    const saved = localStorage.getItem('es-wallet');
    if (saved) setAddress(saved);
    const onSet = (e: Event) => setAddress((e as CustomEvent<string | null>).detail);
    window.addEventListener('es-wallet', onSet);
    return () => window.removeEventListener('es-wallet', onSet);
  }, []);
  return <Ctx.Provider value={{ address }}>{children}</Ctx.Provider>;
}

function setGlobal(a: string | null) {
  if (a) localStorage.setItem('es-wallet', a);
  else localStorage.removeItem('es-wallet');
  window.dispatchEvent(new CustomEvent('es-wallet', { detail: a }));
}

/** Read-only wallet button: it only reads your public address to open your profile. It never asks you to sign. */
export function WalletButton() {
  const { address } = useWallet();
  const [open, setOpen] = useState(false);
  const [list, setList] = useState<{ name: string; p: Provider }[]>([]);
  const [msg, setMsg] = useState<string | null>(null);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const close = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false); };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, []);

  async function connect(p: Provider) {
    setMsg(null);
    try {
      const r = await p.connect();
      const key = (r && 'publicKey' in r && r.publicKey) || p.publicKey;
      if (key) { setGlobal(key.toString()); setOpen(false); }
    } catch {
      setMsg('The wallet did not share an address.');
    }
  }

  return (
    <div className="wallet" ref={ref}>
      <button
        type="button"
        className={address ? 'btn' : 'btn primary'}
        onClick={() => { setList(providers()); setOpen((o) => !o); setMsg(null); }}
        aria-haspopup="menu"
        aria-expanded={open}
      >
        <IWallet />
        <span className={address ? 'mono' : 'wallet-label'}>{address ? short(address) : 'Connect wallet'}</span>
      </button>
      {open ? (
        <div className="pop" role="menu">
          {address ? (
            <>
              <Link href={`/trader/${address}`} onClick={() => setOpen(false)}>My profile</Link>
              <Link href={`/versus?a=${address}`} onClick={() => setOpen(false)}>Put me in Versus</Link>
              <button type="button" onClick={() => { navigator.clipboard?.writeText(address); setOpen(false); }}>Copy address</button>
              <button type="button" onClick={() => { setGlobal(null); setOpen(false); }}>Disconnect</button>
            </>
          ) : list.length ? (
            <>
              <p>Read-only. We only read your address to show your stats. Nothing to sign.</p>
              {list.map((w) => (
                <button key={w.name} type="button" onClick={() => connect(w.p)}>{w.name}</button>
              ))}
            </>
          ) : (
            <p>No Solana wallet found in this browser. You can still search any trader by address or .sol name.</p>
          )}
          {msg ? <p>{msg}</p> : null}
        </div>
      ) : null}
    </div>
  );
}
