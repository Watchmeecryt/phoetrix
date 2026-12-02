'use client';
import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { showToast } from './Snapshot';

const XIcon = () => <svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true"><path fill="currentColor" d="M18.2 2.2h3.3l-7.2 8.3 8.5 11.3h-6.7l-5.2-6.8-6 6.8H1.6l7.7-8.8L1.2 2.2h6.8l4.7 6.2 5.5-6.2Zm-1.2 17.6h1.8L7.1 4H5.2l11.8 15.8Z" /></svg>;

/** Button that opens a branded image card for one market: download, copy, or share to X. */
export function ShareCardButton({ symbol, kind = 'compare', className = 'btn' }: { symbol: string; kind?: 'compare' | 'market'; className?: string }) {
  const [open, setOpen] = useState(false);
  const [nonce, setNonce] = useState(0);
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading');
  const src = `/api/card?kind=${kind}&symbol=${encodeURIComponent(symbol)}&_=${nonce}`;
  useEffect(() => {
    if (!open) return;
    setState('loading');
    setNonce(Date.now());
    const k = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [open, symbol]);

  const blob = async () => { const r = await fetch(src); if (!r.ok) throw new Error('card'); return r.blob(); };
  const download = async () => {
    try {
      const b = await blob();
      const a = document.createElement('a');
      a.href = URL.createObjectURL(b);
      a.download = `phoetrix-${symbol}.png`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    } catch { showToast('Could not make the image'); }
  };
  const copy = async () => {
    try {
      const b = await blob();
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': b })]);
      showToast('Image copied');
    } catch { showToast('Copy is not supported here. Use Download.'); }
  };
  const url = typeof window !== 'undefined' ? (kind === 'market' ? window.location.href : `${window.location.origin}/compare?symbol=${encodeURIComponent(symbol)}`) : '';
  const text = `How Phoenix ranks on ${symbol} against other perp venues: open interest, volume and funding. Via Phoetrix`;
  const xHref = `https://x.com/intent/tweet?text=${encodeURIComponent(text)}&url=${encodeURIComponent(url)}`;

  return (
    <>
      <button type="button" className={className} onClick={() => setOpen(true)} aria-haspopup="dialog">
        <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="square"><path d="M12 15V3M7 8l5-5 5 5M4 14v7h16v-7" /></svg>
        Share card
      </button>
      {open && typeof document !== 'undefined' ? createPortal(
        <div className="sc-back" onClick={() => setOpen(false)} role="presentation">
          <div className="sc-box" role="dialog" aria-modal="true" aria-label={`Share card for ${symbol}`} onClick={(e) => e.stopPropagation()}>
            <div className="sc-head"><b>Share card · {symbol}</b><span className="sp" /><button type="button" className="x-btn" onClick={() => setOpen(false)} aria-label="Close">✕</button></div>
            <div className="sc-img">
              {state !== 'ready' ? <div className="sc-wait">{state === 'error' ? 'Could not draw the card. Try again.' : 'Drawing the card…'}</div> : null}
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={src} alt={`Phoetrix card for ${symbol}`} onLoad={() => setState('ready')} onError={() => setState('error')} style={{ opacity: state === 'ready' ? 1 : 0 }} />
            </div>
            <div className="sc-actions">
              <button type="button" className="btn primary" onClick={download} disabled={state !== 'ready'}>Download PNG</button>
              <button type="button" className="btn" onClick={copy} disabled={state !== 'ready'}>Copy image</button>
              <a className="btn" href={xHref} target="_blank" rel="noopener noreferrer"><XIcon /> Share on X</a>
            </div>
            <p className="sc-note">X can’t attach images from a link, so copy the image first and paste it into the post.</p>
          </div>
        </div>, document.body) : null}
    </>
  );
}
