import type { View } from 'react-native';

/** One room in one of the two views. */
export interface TurnRoom { key: string; whole: View; picture: View }

export interface Turn {
  /** What the page scrolls in. The boxes are drawn over it. */
  frame: View;
  /** The chips and the lines above the rooms, which are in both views. */
  header: View | null;
  cards: { root: View; rooms: TurnRoom[] };
  list: { root: View; rooms: TurnRoom[] };
  toList: boolean;
  /** How far down the page is now, and how far down it will be. */
  from: number;
  to: number;
  /** The colour of the other sides of a room's box. */
  sideOf: (key: string) => string;
}

export interface Playing { done: Promise<void>; remove: () => void }

/**
 * Turning the cards into the list is the browser's (`turnRooms.web.ts`): React
 * Native has no way to draw a box with sides. On a native build the views change
 * with no animation, and keep their place all the same.
 */
export const turnRooms: ((turn: Turn) => Playing | null) | null = null;
