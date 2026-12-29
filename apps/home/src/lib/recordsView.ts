import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';

/** The rooms as pictures, or as a list of what is in each. */
export type RecordsView = 'cards' | 'list';

/**
 * Remembered per device, for `currentHome`'s reason: it is how one person likes
 * to look, on one screen. Guarded the same way, and failure is always the cards.
 */
const KEY = 'snag.home.recordsView';

export async function readRecordsView(): Promise<RecordsView> {
  try {
    const raw = Platform.OS === 'web'
      ? globalThis.localStorage?.getItem(KEY) ?? null
      : await AsyncStorage.getItem(KEY);
    return raw === 'list' ? 'list' : 'cards';
  } catch {
    return 'cards';
  }
}

export async function rememberRecordsView(view: RecordsView): Promise<void> {
  try {
    if (Platform.OS === 'web') globalThis.localStorage?.setItem(KEY, view);
    else await AsyncStorage.setItem(KEY, view);
  } catch {
    // Forgetting costs one press of the button.
  }
}

/** One room as drawn: its top measured down the scrolled page, and its height. */
export interface RoomSpot { key: string; y: number; h: number }

/** How far below the top of the page the eye is taken to be. */
const EYE = 100;
/** The space left above the room the page lands on. */
const ABOVE = 12;

/**
 * The room somebody is looking at: the one crossing a line a little below the
 * top of the page.
 *
 * **The last rooms can never be scrolled to the top**, and on a short page that
 * is most of them. So past the last room that can be, the line moves down to the
 * middle of the screen as the page reaches its foot, and not before: a room that
 * is at the top is always the answer.
 */
export function roomInView(spots: RoomSpot[], y: number, view: number, content: number): string | null {
  const foot = Math.max(0, content - view);
  const reach = Math.max(0, ...spots.map((spot) => spot.y - ABOVE).filter((top) => top <= foot));
  const past = foot > reach ? Math.max(0, Math.min(1, (y - reach) / (foot - reach))) : 0;
  const line = y + EYE + past * Math.max(0, view / 2 - EYE);
  const inOrder = [...spots].sort((a, b) => a.y - b.y);
  // Between two rooms is the one coming up; past the last is the last.
  return (inOrder.find((spot) => spot.y + spot.h > line) ?? inOrder[inOrder.length - 1])?.key ?? null;
}

/** Where the other view has to be scrolled to so that room is at the top of it. */
export function scrollToRoom(spots: RoomSpot[], key: string | null, view: number, content: number): number {
  const spot = spots.find((one) => one.key === key);
  return spot ? Math.max(0, Math.min(spot.y - ABOVE, content - view)) : 0;
}
