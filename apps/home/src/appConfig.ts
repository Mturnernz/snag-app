import type { AppConfig } from '@snag/app-core/config';
import { APPS } from '@snag/integrations/links';

import { look } from './look';
import { labelReadingEnabled } from './lib/labelReading';

/** What this app is, for the code it shares with the others. See `AppConfig`. */
export const config: AppConfig = {
  id: 'home',
  ...APPS.home,
  scheme: 'snaghome',
  look,
  tagline: 'What your house has in it, and what comes round',
  preservedPaths: [/^\/things\/[^/]+/, /^\/upkeep\/[^/]+/, /^\/jobs\/[^/]+/, /^\/renovations\/[^/]+/, /^\/documents\/[^/]+/],
  tabGlyphs: {
    House: ['house', 'house'],
    Jobs: ['wrench', 'wrench'],
    Renovations: ['projects', 'projects'],
    Documents: ['document', 'document'],
  },
  // Its bar has no + (`navigation/RecordBar.tsx`): each page's Add button is its own.
  dockFallback: { label: 'Add', route: 'House', params: () => ({}) },
  accountPlace: 'Account, at the top of Records',
  roomsChangeLater: 'Records, under Add a room',
  tour: {
    stepId: 'home-tour',
    whatsNew: 'A quick look at how Snag Home works',
    hint: 'Rooms, appliances and service dates',
    // Every sentence is something the app does today. The appliance card says
    // the label is read only while label reading is on.
    cards: () => [
      {
        key: 'addRoom',
        icon: 'home-outline',
        title: 'Set up your house',
        body: 'Add the rooms you have. Everything you record is filed by room.',
        tryLabel: 'Add a room',
      },
      {
        key: 'addThing',
        icon: 'cube-outline',
        title: 'Add an appliance',
        body: labelReadingEnabled()
          ? 'Take a photo of its label. Snag Home reads the brand and model for you to check.'
          : 'Take a photo of its label, and add the brand and model.',
        tryLabel: 'Record an appliance',
      },
      {
        key: 'addUpkeep',
        icon: 'repeat-outline',
        title: 'Add a service date',
        body: 'For gutters, filters or the heat pump. A line appears on the first page when one is due. Nothing is sent to your phone.',
        tryLabel: 'Add a service date',
      },
    ],
  },
  catchUp: {
    title: 'Welcome to Snag Home',
    body: 'Your account, your rooms and your house record are already here. This only takes a moment.',
  },
  allSet: {
    body: 'Start with one appliance.',
    primary: { label: 'Record an appliance', action: 'addThing' },
    secondary: 'Open my records',
  },
  vehicleAllSet: {
    body: 'Add its warrant, registration and service dates next.',
    primary: { label: 'Open its page' },
  },
};
