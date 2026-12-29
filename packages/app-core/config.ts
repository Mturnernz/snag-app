import type { IconName } from './components/Icon';
import { setLook, type AppLook } from './lib/look';

/**
 * What one app tells the shared code about itself.
 *
 * Snag is three apps — issues, the house record, renovations — over one
 * account, one household and one database. Everything they share lives in this
 * package, and nothing here may name another app's screens: a tab, an address
 * or a sentence that differs between them is a field below, stated once in
 * each app's `app.config.ts`-side file (`src/appConfig.ts`).
 *
 * Read through `appConfig()` at the moment it is needed, never at module
 * scope: `index.js` configures the app before anything renders, and a module
 * that read it while loading would depend on import order.
 *
 * **This file imports types, and `lib/look.ts`, which imports none.** `Boot` runs before `constants/theme.ts`
 * may load (the colour scheme has to be settled first), and the config is set
 * before `Boot`.
 */
export type AppId = 'issues' | 'home' | 'projects';

/** One card of *How it works*, shown in setup and again on the You tab. */
export interface TourCard {
  /** What *Try it* opens: a key the app's own screens take (`useFirstCapture`). */
  key: string;
  icon: IconName;
  title: string;
  body: string;
  /** What *Try it* opens, in words. */
  tryLabel: string;
}

export type TourStepId = 'tour' | 'home-tour' | 'projects-tour';

export interface AppConfig {
  id: AppId;
  /** How it draws itself, when that is not Bone & Glass. See `lib/look.ts`. */
  look?: AppLook;
  /** What the app calls itself: *Snag*, *Snag Home*. */
  name: string;
  /** Where its web build lives, with no trailing slash. Invite links carry it. */
  url: string;
  /** Its own link scheme on a phone build, as in `app.json`: `snag`. */
  scheme: string;
  /** What it is for, in the line under its name on the first screen. */
  tagline: string;
  /**
   * Paths that survive signing in: the ones somebody can be *sent*. Anything
   * added to the app's `linking.ts` that names a record belongs here too.
   * `/join/<token>` is kept for every app and need not be listed.
   */
  preservedPaths: RegExp[];
  /** [inactive, active] glyph for each tab route. */
  tabGlyphs: Record<string, [IconName, IconName]>;
  /** The dock's + on a tab that has none of its own. */
  dockFallback: { label: string; route: string; params: () => Record<string, unknown> };
  /** Where the account page is, finishing "any time from …". */
  accountPlace: string;
  /** Where rooms can be changed after setup, finishing "any time from …". */
  roomsChangeLater: string;
  tour: {
    /** Stored in `profiles.setup_seen`, so it is for ever. */
    stepId: TourStepId;
    whatsNew: string;
    /** The line under *How … works* on the You tab. */
    hint: string;
    cards: () => TourCard[];
  };
  /** What somebody who already has an account reads before a new step. */
  catchUp: { title?: string; body: string };
  /** The last screen of first-run setup. */
  allSet: {
    body: string;
    /** `camera` takes a photograph in the press and hands it to the app. */
    primary: { label: string; camera?: boolean; action?: string };
    secondary?: string;
  };
  /**
   * Set by an app that gives a boat or car one page rather than areas: its setup
   * skips the areas, and ends on this instead of `allSet`.
   */
  vehicleAllSet?: { body: string; primary: { label: string } };
}

let current: AppConfig | null = null;

export function configureApp(config: AppConfig): void {
  current = config;
  setLook(config.look ?? null);
}

export function appConfig(): AppConfig {
  if (!current) throw new Error('configureApp() has to run before the app is loaded — see index.js');
  return current;
}
