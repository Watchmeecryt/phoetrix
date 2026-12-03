export type VenueId = 'phoenix' | 'hyperliquid' | 'lighter' | 'extended' | 'variational' | 'risex' | 'pacifica' | 'backpack' | 'aster' | 'paradex' | 'popdex' | 'jupiter' | 'derive' | 'qfex' | 'edgex' | 'vest' | 'ondo' | 'apex' | 'gmx' | 'grvt' | 'arcus' | 'sodex' | 'binance' | 'bybit' | 'okx';
export type VenueGroup = 'onchain' | 'centralized';

export type VenueMeta = {
  id: VenueId;
  name: string;
  logo: string;
  site: string;
  color: string;
  group: VenueGroup;
  /** Official X account handle, without the @. */
  x: string;
  /** False when the venue has no open-interest feed. Omitted means yes. */
  hasOpenInterest?: boolean;
};

export const VENUE_GROUPS: { id: VenueGroup; label: string }[] = [
  { id: 'onchain', label: 'On-chain' },
  { id: 'centralized', label: 'Centralized' },
];

export const VENUES: VenueMeta[] = [
  { id: 'phoenix', name: 'Phoenix', logo: '/venues/phoenix.png', site: 'https://www.phoenix.trade', color: '#ff7a00', group: 'onchain', x: 'PhoenixTrade' },
  { id: 'hyperliquid', name: 'Hyperliquid', logo: '/venues/hyperliquid.png', site: 'https://app.hyperliquid.xyz', color: '#50edd3', group: 'onchain', x: 'HyperliquidX' },
  { id: 'lighter', name: 'Lighter', logo: '/venues/lighter.png', site: 'https://lighter.xyz', color: '#9aa3b2', group: 'onchain', x: 'Lighter_xyz' },
  { id: 'extended', name: 'Extended', logo: '/venues/extended.svg', site: 'https://extended.exchange', color: '#00BF7F', group: 'onchain', x: 'ExtendedApp' },
  { id: 'variational', name: 'Variational', logo: '/venues/variational.png', site: 'https://variational.io', color: '#8b7cf6', group: 'onchain', x: 'variational_io' },
  { id: 'risex', name: 'RISEx', logo: '/venues/risex.png', site: 'https://rise.trade', color: '#03DE82', group: 'onchain', x: 'risextrade' },
  { id: 'pacifica', name: 'Pacifica', logo: '/venues/pacifica.png', site: 'https://pacifica.fi', color: '#38bdf8', group: 'onchain', x: 'pacifica_fi' },
  { id: 'backpack', name: 'Backpack', logo: '/venues/backpack.png', site: 'https://backpack.exchange', color: '#e11d48', group: 'onchain', x: 'Backpack' },
  { id: 'aster', name: 'Aster', logo: '/venues/aster.png', site: 'https://www.asterdex.com', color: '#d4a017', group: 'onchain', x: 'Aster_DEX' },
  { id: 'paradex', name: 'Paradex', logo: '/venues/paradex.png', site: 'https://www.paradex.trade', color: '#a3e635', group: 'onchain', x: 'paradex' },
  { id: 'popdex', name: 'PopDEX', logo: '/venues/popdex.png', site: 'https://popdex.xyz', color: '#6a5cff', group: 'onchain', x: 'popdex_' },
  { id: 'jupiter', name: 'Jupiter Perps', logo: '/venues/jupiter.png', site: 'https://jup.ag/perps', color: '#c7f284', group: 'onchain', x: 'JupiterExchange', hasOpenInterest: false },
  { id: 'derive', name: 'Derive', logo: '/venues/derive.png', site: 'https://www.derive.xyz', color: '#fa6e44', group: 'onchain', x: 'DeriveXYZ' },
  { id: 'qfex', name: 'QFEX', logo: '/venues/qfex.png', site: 'https://www.qfex.com', color: '#38a8a4', group: 'onchain', x: 'qfex' },
  { id: 'edgex', name: 'edgeX', logo: '/venues/edgex.png', site: 'https://pro.edgex.exchange', color: '#22fd73', group: 'onchain', x: 'edgeX_exchange' },
  { id: 'vest', name: 'Vest', logo: '/venues/vest.png', site: 'https://www.vest.exchange', color: '#ff5a47', group: 'onchain', x: 'vestexchange' },
  { id: 'ondo', name: 'Ondo Perps', logo: '/venues/ondo.png', site: 'https://ondoperps.xyz', color: '#d9d9d9', group: 'onchain', x: 'OndoPerps' },
  { id: 'apex', name: 'ApeX', logo: '/venues/apex.png', site: 'https://www.apex.exchange', color: '#ffdc2e', group: 'onchain', x: 'OfficialApeXdex' },
  { id: 'gmx', name: 'GMX', logo: '/venues/gmx.png', site: 'https://gmx.io', color: '#1a9bf0', group: 'onchain', x: 'GMX_IO' },
  { id: 'grvt', name: 'Grvt', logo: '/venues/grvt.png', site: 'https://grvt.io', color: '#b2e873', group: 'onchain', x: 'grvt_io' },
  { id: 'arcus', name: 'Arcus', logo: '/venues/arcus.png', site: 'https://arcus.xyz', color: '#e9dfc3', group: 'onchain', x: 'arcus_xyz' },
  { id: 'sodex', name: 'SoDEX', logo: '/venues/sodex.png', site: 'https://sodex.com', color: '#ff4d26', group: 'onchain', x: 'sodex_official' },
  { id: 'binance', name: 'Binance', logo: '/venues/binance.png', site: 'https://www.binance.com/en/futures', color: '#F3BA2F', group: 'centralized', x: 'binance' },
  { id: 'bybit', name: 'Bybit', logo: '/venues/bybit.png', site: 'https://www.bybit.com', color: '#F7A600', group: 'centralized', x: 'Bybit_Official' },
  { id: 'okx', name: 'OKX', logo: '/venues/okx.png', site: 'https://www.okx.com', color: '#888888', group: 'centralized', x: 'okx' },
];

export const VENUE_BY_ID = Object.fromEntries(VENUES.map((v) => [v.id, v])) as Record<VenueId, VenueMeta>;
export const VENUE_COUNT = VENUES.length;
export const venueHasOpenInterest = (id: VenueId) => VENUE_BY_ID[id].hasOpenInterest !== false;
export const OI_VENUE_COUNT = VENUES.filter((v) => v.hasOpenInterest !== false).length;

export function venueOrder(id: VenueId) {
  return VENUES.findIndex((v) => v.id === id);
}

// ---------------------------------------------------------------------------------------------
// Symbol normalisation: one asset, one market key across every venue.
// ---------------------------------------------------------------------------------------------

/**
 * Venue spellings that clearly mean the same asset as a Phoenix market. Keys and values are in
 * stripped form (upper case, no quote suffix, no dex prefix; see stripSymbol). Each entry was
 * checked against live prices; look-alikes that are a different instrument (XAUT, PAXG, STRC,
 * SAMSUNGE, RAYSOL, Aster SHIELD*, Variational *-SWAP) are deliberately not listed.
 */
export const SYMBOL_ALIASES: Record<string, string> = {
  // Stocks
  ANTHROPIC: 'ANT', ANTH: 'ANT', ANTHROP: 'ANT',
  // Commodities
  XAU: 'GOLD', XAG: 'SILVER', WTI: 'WTIOIL', CL: 'WTIOIL',
  // FX (Phoenix lists EURUSD, GBPUSD, USDJPY)
  EURUSD: 'EUR', GBPUSD: 'GBP', JPY: 'USDJPY',
  // Crypto that venues spell out in full, or quote per 1000 units
  LIGHTER: 'LIT', PUMPFUN: 'PUMP', METEORA: 'MET', RAYDIUM: 'RAY', SKRS: 'SKR',
};

const QUOTE = '(?:USDT|USDC|USD1|USD)';
const SUFFIXES: RegExp[] = [
  /[-_]PERP$/,
  /-(?:USDT|USDC|USD)-SWAP$/,
  /\/USDC$/,
  new RegExp(`[-_/]?${QUOTE}$`),
  /\.US$/,
  /_24_5$/,
];

/** Strip dex prefixes (xyz:, para:, io:, cash:, ...), quote/contract suffixes and share-class tags. */
export function stripSymbol(raw: string): string {
  let s = raw.trim().toUpperCase().replace(/^(?:[A-Z0-9]+:)+/, '');
  for (let pass = 0; pass < 5; pass++) {
    let next = s;
    for (const re of SUFFIXES) {
      const t = next.replace(re, '');
      // Never strip a symbol down to nothing; after the first pass keep at least 3 characters (EURUSD -> EUR).
      if (t !== next && t.length >= (pass === 0 ? 1 : 3)) next = t;
    }
    if (next === s) break;
    s = next;
  }
  const m = /^1000([A-Z0-9]+)$/.exec(s);
  if (m) s = `K${m[1]}`;
  return SYMBOL_ALIASES[s] ?? s;
}

/** Build a resolver that maps any venue's raw symbol to Phoenix's symbol when it is the same asset. */
export function buildSymbolResolver(phoenixSymbols: string[]): (raw: string) => string {
  const ph = new Map<string, string>();
  for (const p of phoenixSymbols) ph.set(stripSymbol(p), p);
  return (raw: string) => {
    const s = stripSymbol(raw);
    const hit = ph.get(s);
    if (hit) return hit;
    // Bybit tags some equities as <TICKER>STOCK.
    if (s.endsWith('STOCK') && s.length > 5) {
      const base = ph.get(s.slice(0, -5));
      if (base) return base;
    }
    return s;
  };
}
