import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';

import { roomIcon } from '@snag/app-core/lib/roomIcon';
import type { IconName } from '@snag/app-core/components/Icon';

/** What an order is kept by: the room's own id, so renaming one leaves it where it is. */
export interface OrderedRoom { key: string; name: string }

/** Kitchen, laundry, bathrooms, bedrooms, garage. Everything else comes after them. */
const RANKS: IconName[] = ['room-kitchen', 'room-laundry', 'room-bathroom', 'room-bedroom', 'room-garage'];

export function roomRank(name: string): number {
  const icon = roomIcon(name);
  // The kitchen's icon is also drawn for a dining room and a pantry.
  if (icon === 'room-kitchen' && !/kitchen/i.test(name)) return RANKS.length;
  const at = RANKS.indexOf(icon);
  return at < 0 ? RANKS.length : at;
}

/**
 * The rooms as the first page draws them: the order somebody put them in, or
 * the usual one. `rooms` arrive in the home's own order, which decides between
 * two of a sort. A room the saved order has never seen goes after the last one
 * that would usually come before it.
 */
export function arrangeRooms<T extends OrderedRoom>(rooms: T[], saved: string[] | null): T[] {
  const usual = [...rooms].sort((a, b) => roomRank(a.name) - roomRank(b.name));
  if (!saved) return usual;
  const out = saved.map((key) => rooms.find((room) => room.key === key)).filter((room): room is T => !!room);
  for (const room of usual) {
    if (out.includes(room)) continue;
    let at = out.length;
    while (at > 0 && roomRank(out[at - 1].name) > roomRank(room.name)) at -= 1;
    out.splice(at, 0, room);
  }
  return out;
}

/** `key` taken out and put in at `to`. */
export function moveKey(keys: string[], key: string, to: number): string[] {
  const rest = keys.filter((one) => one !== key);
  rest.splice(Math.max(0, Math.min(to, rest.length)), 0, key);
  return rest;
}

export interface Slot { x: number; y: number; w: number; h: number }

/** Where each tile sits while one is being moved: the first across the page if `wide`, then two to a row. */
export function gridSlots(
  count: number, wide: boolean, width: number, small: number, tall: number, gap: number,
): Slot[] {
  const top = wide ? tall + gap : 0;
  return Array.from({ length: count }, (_, i) => {
    if (wide && i === 0) return { x: 0, y: 0, w: width, h: tall };
    const n = wide ? i - 1 : i;
    return { x: (n % 2) * (width / 2), y: top + Math.floor(n / 2) * (small + gap), w: width / 2, h: small };
  });
}

/** The slot a finger is over, or the nearest one. */
export function slotAt(slots: Slot[], x: number, y: number): number {
  let best = 0;
  let least = Infinity;
  slots.forEach((slot, i) => {
    const dx = Math.max(slot.x - x, 0, x - slot.x - slot.w);
    const dy = Math.max(slot.y - y, 0, y - slot.y - slot.h);
    const far = dx * dx + dy * dy;
    if (far < least) {
      least = far;
      best = i;
    }
  });
  return best;
}

/**
 * Kept on the device, one list per home. The order of `home.locations` is what
 * Snag groups its list by, so it is not what this changes. Every read and write
 * is guarded, and a failure is the usual order.
 */
const keyFor = (placeId: string) => `snag.home.roomOrder.${placeId}`;

export async function readRoomOrder(placeId: string): Promise<string[] | null> {
  try {
    const raw = Platform.OS === 'web'
      ? globalThis.localStorage?.getItem(keyFor(placeId)) ?? null
      : await AsyncStorage.getItem(keyFor(placeId));
    const keys = raw ? JSON.parse(raw) : null;
    return Array.isArray(keys) && keys.every((key) => typeof key === 'string') ? keys : null;
  } catch {
    return null;
  }
}

export async function saveRoomOrder(placeId: string, keys: string[]): Promise<void> {
  try {
    const raw = JSON.stringify(keys);
    if (Platform.OS === 'web') globalThis.localStorage?.setItem(keyFor(placeId), raw);
    else await AsyncStorage.setItem(keyFor(placeId), raw);
  } catch {
    // The order still holds until the app is closed.
  }
}
