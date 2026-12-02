'use client';
import { useEffect, useRef } from 'react';

/** Dense 8px square grid whose brightness, size and colour ripple like shaken silk. */
export function SilkGrid() {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d', { alpha: true });
    if (!ctx) return;

    const CELL = 8;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let raf = 0;
    let alive = true;

    const size = () => {
      const w = window.innerWidth;
      const h = window.innerHeight;
      const dpr = Math.min(1.5, window.devicePixelRatio || 1);
      canvas.width = Math.max(1, Math.floor(w * dpr));
      canvas.height = Math.max(1, Math.floor(h * dpr));
      canvas.style.width = `${w}px`;
      canvas.style.height = `${h}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    const draw = (ms: number) => {
      const w = window.innerWidth;
      const h = window.innerHeight;
      const light = document.documentElement.dataset.theme === 'light';
      ctx.clearRect(0, 0, w, h);
      const cols = Math.ceil(w / CELL) + 1;
      const rows = Math.ceil(h / CELL) + 1;
      const t = ms / 1000;
      for (let y = 0; y < rows; y++) {
        for (let x = 0; x < cols; x++) {
          const nx = x / 18;
          const ny = y / 18;
          const wave =
            Math.sin(nx * 1.4 + t * 0.7) * Math.cos(ny * 1.15 + t * 0.55) +
            0.55 * Math.sin((nx + ny) * 1.8 - t * 0.85) +
            0.35 * Math.sin(nx * 2.6 - ny * 1.7 + t * 0.45);
          const v = Math.min(1, Math.max(0, (wave + 2.1) / 4.2));
          const sizePx = 2 + v * (CELL - 1.5);
          const ox = (CELL - sizePx) / 2;
          const oy = (CELL - sizePx) / 2;
          if (light) {
            const g = 140 + Math.round((255 - 140) * (1 - v));
            const b = 40 + Math.round(210 * (1 - v));
            ctx.fillStyle = `rgba(255, ${g}, ${b}, ${0.28 + 0.62 * v})`;
          } else {
            const r = Math.round(255 * v);
            const g = Math.round(122 * v);
            ctx.fillStyle = `rgb(${r},${g},0)`;
          }
          ctx.fillRect(x * CELL + ox, y * CELL + oy, sizePx, sizePx);
        }
      }
    };

    size();
    window.addEventListener('resize', size);

    if (reduced) {
      draw(0);
    } else {
      const loop = (t: number) => {
        if (!alive) return;
        if (!document.hidden) draw(t);
        raf = requestAnimationFrame(loop);
      };
      raf = requestAnimationFrame(loop);
    }

    return () => {
      alive = false;
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', size);
    };
  }, []);

  return <canvas ref={ref} className="silk" aria-hidden />;
}
