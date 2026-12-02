'use client';

// Phoetrix mark: a phoenix flame with a rising bar chart cut out of it (Phoenix + Metrics).
export const MARK_PATH = 'M33 3C35 13 51 19 51 37C51 50 42.5 60 32 60C21.5 60 13 50.5 13 38.5C13 30 17 24.5 22 20.5C21.5 26 23.5 30 27 32C25 22.5 27.5 11 33 3Z';
const BARS = [
  { x: 21.5, y: 41.5, h: 11 },
  { x: 29.5, y: 35, h: 17.5 },
  { x: 37.5, y: 27.5, h: 25 },
];
const CUT = BARS.map((b) => `M${b.x} ${b.y}h5.5v${b.h}h-5.5z`).join(' ');
export function markSvgMarkup(size = 18, color = '#ff8a1f') {
  return `<svg viewBox="0 0 64 64" width="${size}" height="${size}" aria-hidden="true"><path fill="${color}" fill-rule="evenodd" d="${MARK_PATH} ${CUT}"/></svg>`;
}

/** Full-colour mark. mono=true uses currentColor (for watermarks). */
export function Mark({ size = 28, mono = false, className = '' }: { size?: number | string; mono?: boolean; className?: string }) {
  return (
    <svg viewBox="0 0 64 64" width={size} height={size} className={className} aria-hidden="true">
      {mono ? null : (
        <defs>
          <linearGradient id="pt-flame" x1="0" y1="1" x2="0.3" y2="0">
            <stop offset="0" stopColor="#ff5a1f" /><stop offset="0.6" stopColor="#ff8a1f" /><stop offset="1" stopColor="#ffc247" />
          </linearGradient>
        </defs>
      )}
      <path fill={mono ? 'currentColor' : 'url(#pt-flame)'} fillRule="evenodd" d={`${MARK_PATH} ${CUT}`} />
    </svg>
  );
}

/** Branded loader: the mark with an ember glow and bars that rise in turn. */
export function Loader({ label = 'Loading…', height = 220 }: { label?: string; height?: number | string }) {
  return (
    <div className="pt-loader" style={{ height }} role="status" aria-live="polite">
      <svg viewBox="0 0 64 64" width="46" height="46" aria-hidden="true" className="pt-loader-mark">
        <defs>
          <linearGradient id="pt-flame-l" x1="0" y1="1" x2="0.3" y2="0">
            <stop offset="0" stopColor="#ff5a1f" /><stop offset="0.6" stopColor="#ff8a1f" /><stop offset="1" stopColor="#ffc247" />
          </linearGradient>
        </defs>
        <path className="flame" fill="url(#pt-flame-l)" d={MARK_PATH} />
        {BARS.map((b, i) => (
          <rect key={i} className={`bar b${i}`} x={b.x} y={b.y} width={5.5} height={b.h} />
        ))}
      </svg>
      <span>{label}</span>
    </div>
  );
}

/** Subtle centred watermark behind chart data. Theme-aware via CSS variables; scales with the chart. */
export function Watermark() {
  return (
    <div className="pt-wm" aria-hidden="true">
      <Mark mono size="1.9em" />
      <span>PHOETRIX</span>
    </div>
  );
}

/** Shows the loader while waiting; after `graceMs` with nothing, shows the real empty message. */
export function LoadOrEmpty({ loading, label, empty = 'No data for this period.', height = 220 }: { loading?: boolean | string; label?: string; empty?: string; height?: number | string; graceMs?: number }) {
  // Never flip to "no data" on a timeout: keep the loader until the caller says the fetch finished.
  if (loading === undefined || loading) return <Loader label={typeof loading === 'string' ? loading : label ?? 'Loading chart…'} height={height} />;
  return <div className="empty" style={{ height, display: 'grid', placeItems: 'center' }}>{empty}</div>;
}
