import type { VenueId } from './venues';
import type { Rank } from './boardTypes';

export type Item = { venue: VenueId; x: number | null | undefined };
/** Rank of one venue among the venues that report a figure. dir 'desc' = largest is #1, 'asc' = smallest is #1. */
export function rankIn(items: Item[], venue: VenueId, dir: 'asc' | 'desc'): (Rank & { value: number; leader: VenueId }) | null {
  const vals = items.filter((r): r is { venue: VenueId; x: number } => r.x != null && Number.isFinite(r.x));
  vals.sort((a, b) => (dir === 'desc' ? b.x - a.x : a.x - b.x));
  const i = vals.findIndex((r) => r.venue === venue);
  return i < 0 ? null : { rank: i + 1, of: vals.length, value: vals[i].x, leader: vals[0].venue };
}
