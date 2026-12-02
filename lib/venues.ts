export type VenueId = 'phoenix' | 'hyperliquid' | 'lighter' | 'extended';

export type VenueMeta = { id: VenueId; name: string; logo: string; site: string; color: string };

export const VENUES: VenueMeta[] = [
  { id: 'phoenix', name: 'Phoenix', logo: '/venues/phoenix.png', site: 'https://www.phoenix.trade', color: '#ff7a00' },
  { id: 'hyperliquid', name: 'Hyperliquid', logo: '/venues/hyperliquid.png', site: 'https://app.hyperliquid.xyz', color: '#50edd3' },
  { id: 'lighter', name: 'Lighter', logo: '/venues/lighter.png', site: 'https://lighter.xyz', color: '#9aa3b2' },
  { id: 'extended', name: 'Extended', logo: '/venues/extended.svg', site: 'https://extended.exchange', color: '#00BF7F' },
];

export const VENUE_BY_ID = Object.fromEntries(VENUES.map((v) => [v.id, v])) as Record<VenueId, VenueMeta>;
