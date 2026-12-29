import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';

import { supabase } from '@snag/app-core/lib/supabase';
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
 * One person's order for one home. It is theirs: it follows them to another
 * device, and nobody else on the home is given it. So it is kept with their
 * sign-in (`user_metadata`, which only they can read or write), not in
 * `home.locations`, whose order everybody has and Snag groups its list by.
 *
 * Each home is a key of its own, because Auth merges the keys it is sent and
 * replaces what is inside them. The device has a copy, to draw from at once and
 * to hold a move made with no signal (`unsent`) until it can be sent. That copy
 * is per person, since two people may use one device.
 */
const accountKey = (placeId: string) => `room_order_${placeId}`;
const deviceKey = (personId: string, placeId: string) => `snag.home.roomOrder.${personId}.${placeId}`;

interface Copy { keys: string[]; unsent: boolean }

const isKeys = (value: unknown): value is string[] =>
  Array.isArray(value) && value.every((key) => typeof key === 'string');

async function readCopy(personId: string, placeId: string): Promise<Copy | null> {
  try {
    const key = deviceKey(personId, placeId);
    const raw = Platform.OS === 'web'
      ? globalThis.localStorage?.getItem(key) ?? null
      : await AsyncStorage.getItem(key);
    const copy = raw ? JSON.parse(raw) : null;
    return isKeys(copy?.keys) ? { keys: copy.keys, unsent: copy.unsent === true } : null;
  } catch {
    return null;
  }
}

async function writeCopy(personId: string, placeId: string, copy: Copy): Promise<void> {
  try {
    const key = deviceKey(personId, placeId);
    const raw = JSON.stringify(copy);
    if (Platform.OS === 'web') globalThis.localStorage?.setItem(key, raw);
    else await AsyncStorage.setItem(key, raw);
  } catch {
    // The account still has it.
  }
}

async function send(personId: string, placeId: string, keys: string[]): Promise<void> {
  try {
    const { error } = await supabase.auth.updateUser({ data: { [accountKey(placeId)]: keys } });
    if (error) return;
    // Moved again while this was on its way: the later one is still to go.
    const copy = await readCopy(personId, placeId);
    if (copy && copy.keys.join() !== keys.join()) return;
    await writeCopy(personId, placeId, { keys, unsent: false });
  } catch {
    // Still marked unsent, so the next read sends it.
  }
}

/** This device's copy, for drawing the page before the account has answered. */
export async function readRoomOrderHere(personId: string, placeId: string): Promise<string[] | null> {
  return (await readCopy(personId, placeId))?.keys ?? null;
}

/** The order on their account. Never fatal: without an answer it is this device's copy. */
export async function readRoomOrder(personId: string, placeId: string): Promise<string[] | null> {
  const copy = await readCopy(personId, placeId);
  if (copy?.unsent) {
    await send(personId, placeId, copy.keys);
    return copy.keys;
  }
  try {
    const { data, error } = await supabase.auth.getUser();
    const keys = error ? null : data.user?.user_metadata?.[accountKey(placeId)];
    if (!isKeys(keys)) return copy?.keys ?? null;
    await writeCopy(personId, placeId, { keys, unsent: false });
    return keys;
  } catch {
    return copy?.keys ?? null;
  }
}

export async function saveRoomOrder(personId: string, placeId: string, keys: string[]): Promise<void> {
  await writeCopy(personId, placeId, { keys, unsent: true });
  await send(personId, placeId, keys);
}
