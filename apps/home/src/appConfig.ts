import type { AppConfig } from '@snag/app-core/config';
import { APPS } from '@snag/integrations/links';

import { labelReadingEnabled } from './lib/labelReading';

/** What this app is, for the code it shares with the others. See `AppConfig`. */
export const config: AppConfig = {
  id: 'home',
  ...APPS.home,
  scheme: 'snaghome',
  tagline: 'What your house has in it, and what comes round',
  preservedPaths: [/^\/things\/[^/]+/, /^\/upkeep\/[^/]+/, /^\/documents\/[^/]+/],
  tabGlyphs: {
    House: ['house', 'house-fill'],
    Documents: ['document', 'document'],
    Upkeep: ['repeat', 'repeat'],
    Profile: ['person', 'person-fill'],
  },
  dockFallback: {
    label: 'Add upkeep', route: 'Upkeep', params: () => ({ newJob: Date.now() }),
  },
  roomsChangeLater: 'the House tab, under Add a room',
  tour: {
    stepId: 'home-tour',
    whatsNew: 'A quick look at how Snag Home works',
    hint: 'Your rooms, an appliance, what comes round',
    // Every sentence is something the app does today. The appliance card says
    // the label is read only while label reading is on.
    cards: () => [
      {
        key: 'addRoom',
        icon: 'home-outline',
        title: 'Set up your house',
        body: 'Add the rooms you have on the House tab. Everything you record is filed by room.',
        tryLabel: 'Add a room',
      },
      {
        key: 'addThing',
        icon: 'cube-outline',
        title: 'Add an appliance',
        body: labelReadingEnabled()
          ? 'Photograph its label. Snag Home reads the make and model, and suggests the room — you check it before it is kept.'
          : 'Photograph its label and add the make and model, so the right part is on hand in the shop.',
        tryLabel: 'Record an appliance',
      },
      {
        key: 'addUpkeep',
        icon: 'repeat-outline',
        title: 'Keep on top of what comes round',
        body: 'Gutters, filters, smoke alarms. Say how often, and Upkeep shows what is due next. It never sends reminders.',
        tryLabel: 'Add upkeep',
      },
    ],
  },
  catchUp: {
    title: 'Welcome to Snag Home',
    body: 'Your account, your rooms and your house record are already here. This only takes a moment.',
  },
  allSet: {
    body: 'Start with one appliance. Its model number is what you will want in the shop.',
    primary: { label: 'Record an appliance', action: 'addThing' },
    secondary: 'Take me to the house',
  },
};
