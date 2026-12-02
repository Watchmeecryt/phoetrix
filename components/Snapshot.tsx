'use client';
import { toBlob } from 'html-to-image';
import { markSvgMarkup } from './Brand';

const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'chart';

function marketFrom(title: string) {
  const fromTitle = title.match(/·\s*([A-Za-z0-9._-]{1,16})\s*$/);
  if (fromTitle) return fromTitle[1].toUpperCase();
  if (typeof location === 'undefined') return 'all';
  const path = location.pathname.match(/\/(?:markets|live)\/([^/]+)/);
  if (path) return decodeURIComponent(path[1]).toUpperCase();
  return 'all';
}

function dateStamp() {
  return new Date().toLocaleDateString('en-CA', { timeZone: 'UTC' }); // YYYY-MM-DD
}

function timeLabel() {
  return new Date().toLocaleString('en-GB', {
    day: '2-digit', month: 'short', year: 'numeric',
    hour: '2-digit', minute: '2-digit', timeZone: 'UTC',
  }) + ' UTC';
}

export function showToast(message: string) {
  document.querySelectorAll('.pt-toast').forEach((n) => n.remove());
  const el = document.createElement('div');
  el.className = 'pt-toast';
  el.setAttribute('role', 'status');
  el.textContent = message;
  document.body.appendChild(el);
  window.setTimeout(() => { el.classList.add('out'); window.setTimeout(() => el.remove(), 250); }, 1800);
}

function filenameFor(title: string) {
  const chart = slug(title.replace(/·.*/, ''));
  const market = slug(marketFrom(title));
  return `phoetrix-${chart}-${market}-${dateStamp()}.png`;
}

async function capture(el: HTMLElement, backgroundColor: string, dropImages = false): Promise<Blob | null> {
  return toBlob(el, {
    pixelRatio: 2,
    cacheBust: true,
    backgroundColor,
    skipFonts: true,
    filter: (node: HTMLElement) => {
      const cls = node.classList;
      if (cls?.contains('x-btn') || cls?.contains('tip-i')) return false;
      if (dropImages && node.tagName === 'IMG') {
        try {
          const u = new URL((node as HTMLImageElement).src, location.href);
          return u.origin === location.origin || u.protocol === 'data:';
        } catch { return false; }
      }
      return true;
    },
  });
}

async function copyPng(blob: Blob) {
  if (!navigator.clipboard || typeof ClipboardItem === 'undefined') return false;
  try {
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
    return true;
  } catch {
    try {
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': Promise.resolve(blob) })]);
      return true;
    } catch {
      return false;
    }
  }
}

function download(blob: Blob, filename: string) {
  const a = document.createElement('a');
  const url = URL.createObjectURL(blob);
  a.href = url;
  a.download = filename;
  a.rel = 'noopener';
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 4000);
}

/** Snapshot a panel card (title, legend, chart, current selection) as a 2× PNG. */
export async function snapshotPanel(el: HTMLElement, title: string) {
  const filename = filenameFor(title);
  const market = marketFrom(title);
  const bg = getComputedStyle(el).backgroundColor || getComputedStyle(document.body).backgroundColor || '#111';

  el.classList.add('snapshotting');
  const foot = document.createElement('div');
  foot.className = 'snapshot-footer';
  const label = market === 'all' ? 'Phoetrix' : market;
  foot.innerHTML = `${markSvgMarkup(16)}<strong>Phoetrix</strong><span class="sp"></span><span>${label} · ${timeLabel()}</span>`;
  el.appendChild(foot);

  await new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r())));

  try {
    let blob = await capture(el, bg, false);
    if (!blob) blob = await capture(el, bg, true);
    if (!blob) throw new Error('empty image');
    download(blob, filename);
    await copyPng(blob);
    showToast('Saved');
  } catch (err) {
    try {
      const blob = await capture(el, bg, true);
      if (!blob) throw err;
      download(blob, filename);
      await copyPng(blob);
      showToast('Saved');
    } catch {
      showToast("Couldn't save the image");
    }
  } finally {
    foot.remove();
    el.classList.remove('snapshotting');
  }
}
