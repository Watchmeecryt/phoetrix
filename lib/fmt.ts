export function usd(n: number | null | undefined, digits = 2): string {
  if (n == null || !Number.isFinite(n)) return '—';
  const a = Math.abs(n);
  const sign = n < 0 ? '-' : '';
  if (a >= 1e12) return `${sign}$${(a / 1e12).toFixed(2)}T`;
  if (a >= 1e9) return `${sign}$${(a / 1e9).toFixed(2)}B`;
  if (a >= 1e6) return `${sign}$${(a / 1e6).toFixed(2)}M`;
  if (a >= 1e3) return `${sign}$${(a / 1e3).toFixed(2)}K`;
  return `${sign}$${a.toLocaleString('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits })}`;
}
export function signedUsd(n: number | null | undefined) {
  if (n == null || !Number.isFinite(n)) return '—';
  return (n > 0 ? '+' : '') + usd(n);
}
export function price(n: number | null | undefined): string {
  if (n == null || !Number.isFinite(n) || n === 0) return '—';
  const a = Math.abs(n);
  const d = a >= 1000 ? 2 : a >= 1 ? 3 : a >= 0.01 ? 5 : 7;
  return '$' + n.toLocaleString('en-US', { minimumFractionDigits: Math.min(d, 2), maximumFractionDigits: d });
}
export function pct(n: number | null | undefined, digits = 2, signed = true): string {
  if (n == null || !Number.isFinite(n)) return '—';
  return (signed && n > 0 ? '+' : '') + n.toFixed(digits) + '%';
}
export function num(n: number | null | undefined, digits = 2): string {
  if (n == null || !Number.isFinite(n)) return '—';
  return n.toLocaleString('en-US', { maximumFractionDigits: digits });
}
export function short(addr: string, a = 4, b = 4) {
  if (!addr) return '';
  return addr.length > a + b + 1 ? `${addr.slice(0, a)}…${addr.slice(-b)}` : addr;
}
export function tone(n: number) {
  return n > 0 ? 'up' : n < 0 ? 'down' : 'muted';
}
export function ago(iso: string | number) {
  const t = typeof iso === 'number' ? iso : Date.parse(iso);
  if (!Number.isFinite(t)) return '';
  const s = Math.max(0, Math.round((Date.now() - t) / 1000));
  if (s < 60) return `${s}s ago`;
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  return `${Math.floor(s / 86400)}d ago`;
}
export function day(ms: number) {
  return new Date(ms).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', timeZone: 'UTC' });
}
export function dateTime(iso: string) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('en-GB', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'UTC' }) + ' UTC';
}
/** Heat colour: orange-free red/green scale with intensity. */
export function heatColor(v: number, max: number) {
  const k = Math.min(1, Math.abs(v) / (max || 1));
  const a = 0.25 + 0.75 * k;
  return v >= 0 ? `rgba(22, 163, 74, ${a})` : `rgba(220, 38, 38, ${a})`;
}
export const explorerTx = (sig: string) => `https://solscan.io/tx/${sig}`;
export const explorerAddr = (a: string) => `https://solscan.io/account/${a}`;

/** Phoenix share of the venues, in percent. Enough decimals that 0.03% does not become 0.0%, and nearby ticks stay distinct. */
export function sharePctTickDecimals(values: number[]): number {
  const nums = values.filter((n) => Number.isFinite(n));
  if (!nums.length) return 2;
  const lo = Math.min(...nums);
  const hi = Math.max(...nums);
  const span = hi - lo;
  const scale = span > Math.max(Math.abs(hi), Math.abs(lo)) * 0.05 ? span : Math.max(Math.abs(hi), Math.abs(lo), 1e-6);
  const step = scale / 5;
  return Math.max(0, Math.min(4, Math.ceil(-Math.log10(step) - 1e-12)));
}
export function fmtSharePct(v: number | null | undefined, minDecimals = 0): string {
  if (v == null || !Number.isFinite(v)) return '—';
  if (v === 0) return '0%';
  const a = Math.abs(v);
  const adaptive = a >= 10 ? 1 : a >= 0.1 ? 2 : a >= 0.01 ? 3 : 4;
  const d = Math.max(minDecimals, adaptive);
  const s = v.toFixed(d).replace(/(\.\d*?)0+$/, '$1').replace(/\.$/, '');
  return `${s}%`;
}
