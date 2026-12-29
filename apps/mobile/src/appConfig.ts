import type { AppConfig } from '@snag/app-core/config';
import { APPS } from '@snag/integrations/links';

/** What this app is, for the code it shares with the others. See `AppConfig`. */
export const config: AppConfig = {
  id: 'issues',
  ...APPS.issues,
  scheme: 'snag',
  tagline: 'The list of things that need doing around the house',
  // A specific snag, never the tab: only a record is something one
  // person sends the other.
  preservedPaths: [/^\/snags\/[^/]+/],
  tabGlyphs: {
    Snags: ['list', 'list-fill'],
    Profile: ['person', 'person-fill'],
  },
  dockFallback: { label: 'New job', route: 'Snags', params: () => ({ newJob: Date.now() }) },
  accountPlace: 'the You tab',
  roomsChangeLater: 'any job, where you pick its room',
  tour: {
    stepId: 'tour',
    whatsNew: 'A quick look at how Snag works',
    hint: 'A photo, the shopping list, what gets done',
    // Every sentence is something the app does today.
    cards: () => [
      {
        key: 'logJob',
        icon: 'camera-outline',
        title: 'Log an issue',
        body: 'Tap + and photograph what needs doing, or type a line. It goes on the list your house shares.',
        tryLabel: 'Log a job',
      },
      {
        key: 'logJob',
        icon: 'cart-outline',
        title: 'Say what it needs',
        body: 'Add what to buy on a job. The cart gathers every job’s shopping by room, to tick off in the shop.',
        tryLabel: 'Log a job',
      },
      {
        key: 'logJob',
        icon: 'checkmark-circle-outline',
        title: 'Tick it off',
        body: 'A finished job leaves the list. Leave a note on one that is waiting, and whoever opens it next sees why.',
        tryLabel: 'Log a job',
      },
    ],
  },
  catchUp: { body: 'Snag has grown since you set it up. This only takes a moment.' },
  allSet: {
    body: 'Snap the first thing that needs doing — it goes straight on the list.',
    primary: { label: 'Snap your first job', camera: true },
    secondary: 'Take me to the list',
  },
};
