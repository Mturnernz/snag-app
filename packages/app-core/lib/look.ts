import type { Scheme } from '../constants/schemes';

/**
 * How one app draws itself, where that differs from the others.
 *
 * Snag and Snag Projects have none and are Bone & Glass, with the colour
 * scheme each person chooses. Snag Home hands one over in its `AppConfig`: a
 * white page, its own green and one typeface. `constants/theme.ts` reads it as
 * the stylesheets are built, so every shared sheet and setup page follows, and
 * neither other app changes by a pixel.
 *
 * Like the colour scheme, it has to be settled before `theme.ts` loads:
 * `index.js` runs `configureApp` before `Boot`. This module imports types only.
 */
export interface AppLook {
  /** The action, the ground and the wells. It replaces the scheme picker. */
  scheme: Scheme;
  ink: string;
  muted: string;
  /** Overdue, and destructive words. */
  danger: string;
  /** The outline of a box somebody types in. */
  fieldLine: string;
  radius: { button: number; input: number; sheet: number; card: number };
  /** The font file for each weight, by the name it is registered under. */
  fontFiles: {
    sans400: string; sans500: string; sans600: string; sans700: string; sans800: string;
    mono400: string; mono500: string;
  };
  /** What `Boot` loads. */
  fonts: () => Record<string, number>;
}

let current: AppLook | null = null;

export function setLook(look: AppLook | null): void {
  current = look;
}

export function appLook(): AppLook | null {
  return current;
}
