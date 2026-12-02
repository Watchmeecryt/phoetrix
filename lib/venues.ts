export type VenueId = 'phoenix' | 'hyperliquid' | 'lighter' | 'extended' | 'binance' | 'bybit' | 'okx';
export type VenueGroup = 'onchain' | 'centralized';

export type VenueMeta = {
  id: VenueId;
  name: string;
  logo: string;
  site: string;
  color: string;
  group: VenueGroup;
};

export const VENUE_GROUPS: { id: VenueGroup; label: string }[] = [
  { id: 'onchain', label: 'On-chain' },
  { id: 'centralized', label: 'Centralized' },
];

export const VENUES: VenueMeta[] = [
  { id: 'phoenix', name: 'Phoenix', logo: '/venues/phoenix.png', site: 'https://www.phoenix.trade', color: '#ff7a00', group: 'onchain' },
  { id: 'hyperliquid', name: 'Hyperliquid', logo: '/venues/hyperliquid.png', site: 'https://app.hyperliquid.xyz', color: '#50edd3', group: 'onchain' },
  { id: 'lighter', name: 'Lighter', logo: '/venues/lighter.png', site: 'https://lighter.xyz', color: '#9aa3b2', group: 'onchain' },
  { id: 'extended', name: 'Extended', logo: '/venues/extended.svg', site: 'https://extended.exchange', color: '#00BF7F', group: 'onchain' },
  { id: 'binance', name: 'Binance', logo: '/venues/binance.png', site: 'https://www.binance.com/en/futures', color: '#F3BA2F', group: 'centralized' },
  { id: 'bybit', name: 'Bybit', logo: '/venues/bybit.png', site: 'https://www.bybit.com', color: '#F7A600', group: 'centralized' },
  { id: 'okx', name: 'OKX', logo: '/venues/okx.png', site: 'https://www.okx.com', color: '#888888', group: 'centralized' },
];

export const VENUE_BY_ID = Object.fromEntries(VENUES.map((v) => [v.id, v])) as Record<VenueId, VenueMeta>;

export function venueOrder(id: VenueId) {
  return VENUES.findIndex((v) => v.id === id);
}
