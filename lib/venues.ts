export type VenueId = 'phoenix' | 'hyperliquid' | 'lighter' | 'extended' | 'variational' | 'risex' | 'pacifica' | 'backpack' | 'aster' | 'paradex' | 'binance' | 'bybit' | 'okx';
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
  { id: 'risex', name: 'RISEx', logo: '/venues/risex.png', site: 'https://rise.trade', color: '#3b82f6', group: 'onchain', x: 'risextrade' },
  { id: 'pacifica', name: 'Pacifica', logo: '/venues/pacifica.png', site: 'https://pacifica.fi', color: '#38bdf8', group: 'onchain', x: 'pacifica_fi' },
  { id: 'backpack', name: 'Backpack', logo: '/venues/backpack.png', site: 'https://backpack.exchange', color: '#e11d48', group: 'onchain', x: 'Backpack' },
  { id: 'aster', name: 'Aster', logo: '/venues/aster.png', site: 'https://www.asterdex.com', color: '#d4a017', group: 'onchain', x: 'Aster_DEX' },
  { id: 'paradex', name: 'Paradex', logo: '/venues/paradex.png', site: 'https://www.paradex.trade', color: '#a3e635', group: 'onchain', x: 'paradex' },
  { id: 'binance', name: 'Binance', logo: '/venues/binance.png', site: 'https://www.binance.com/en/futures', color: '#F3BA2F', group: 'centralized', x: 'binance' },
  { id: 'bybit', name: 'Bybit', logo: '/venues/bybit.png', site: 'https://www.bybit.com', color: '#F7A600', group: 'centralized', x: 'Bybit_Official' },
  { id: 'okx', name: 'OKX', logo: '/venues/okx.png', site: 'https://www.okx.com', color: '#888888', group: 'centralized', x: 'okx' },
];

export const VENUE_BY_ID = Object.fromEntries(VENUES.map((v) => [v.id, v])) as Record<VenueId, VenueMeta>;

export function venueOrder(id: VenueId) {
  return VENUES.findIndex((v) => v.id === id);
}
