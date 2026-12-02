import 'server-only';
import { createHash } from 'node:crypto';
import { Connection, PublicKey } from '@solana/web3.js';
import { cached } from './cache';

const RPC = process.env.SOLANA_RPC_URL || 'https://api.mainnet-beta.solana.com';
const NAME_PROGRAM = new PublicKey('namesLPneVptA9Z5rqUDD9tMTWEJwofgaYwp8cawRkX');
const SOL_TLD = new PublicKey('58PwtjSDuFHuUkYjH9BYnnQKHfwo9reZhC2zMJv9JPkx');

export function isPubkey(s: string) {
  if (!/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(s)) return false;
  try {
    new PublicKey(s);
    return true;
  } catch {
    return false;
  }
}

/** Resolve a wallet address or a .sol name to a wallet address (server-side RPC only). */
export async function resolveTrader(input: string): Promise<string | null> {
  const q = input.trim();
  if (isPubkey(q)) return q;
  const name = q.toLowerCase().replace(/\.sol$/, '');
  if (!/^[a-z0-9-_]{1,64}$/.test(name)) return null;
  return cached(`sns:${name}`, 60 * 60_000, async () => {
    const hashed = createHash('sha256').update('SPL Name Service' + name, 'utf8').digest();
    const [key] = PublicKey.findProgramAddressSync([hashed, Buffer.alloc(32), SOL_TLD.toBuffer()], NAME_PROGRAM);
    const conn = new Connection(RPC, 'confirmed');
    const info = await conn.getAccountInfo(key);
    if (!info || info.data.length < 64) return null;
    return new PublicKey(info.data.subarray(32, 64)).toBase58();
  });
}
