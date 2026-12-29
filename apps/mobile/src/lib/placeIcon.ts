import type { IconName } from '../components/Icon';
import type { PlaceKind } from '../types';

/** The glyph for a home, a vehicle or a boat. Only the house has a filled one. */
export function placeIcon(kind: PlaceKind = 'home', on = false): IconName {
  if (kind === 'home') return on ? 'home' : 'home-outline';
  return kind;
}
