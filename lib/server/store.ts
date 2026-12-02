import 'server-only';
import { mkdirSync, readFileSync, renameSync, writeFileSync, chmodSync } from 'node:fs';

/** Small JSON files kept on the server's volume (CACHE_DIR), written atomically. */
function dir() { return process.env.CACHE_DIR || `${process.cwd()}/data-cache`; }
export function readJson<T>(name: string, fallback: T): T {
  try { return JSON.parse(readFileSync(`${dir()}/${name}`, 'utf8')) as T; } catch { return fallback; }
}
export function writeJson(name: string, data: unknown, secret = false) {
  mkdirSync(dir(), { recursive: true });
  const tmp = `${dir()}/${name}.tmp`;
  writeFileSync(tmp, JSON.stringify(data), secret ? { mode: 0o600 } : undefined);
  renameSync(tmp, `${dir()}/${name}`);
  if (secret) { try { chmodSync(`${dir()}/${name}`, 0o600); } catch { /* best effort */ } }
}
