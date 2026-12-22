import type { AppConfig } from '@snag/app-core/config';
import { APPS } from '@snag/integrations/links';

import { labelReadingEnabled } from './lib/labelReading';

/** What this app is, for the code it shares with the others. See `AppConfig`. */
export const config: AppConfig = {
  id: 'issues',
  ...APPS.issues,
  scheme: 'snag',
  tagline: 'The list of things that need doing around the house',
  // A specific snag or project, never the tab: only a record is something one
  // person sends the other.
  preservedPaths: [/^\/snags\/[^/]+/, /^\/projects\/[^/]+/],
  tabGlyphs: {
    Snags: ['list', 'list-fill'],
    House: ['house', 'house-fill'],
    Projects: ['projects', 'projects-fill'],
    Schedule: ['calendar', 'calendar-fill'],
    Profile: ['person', 'person-fill'],
  },
  dockFallback: { label: 'New job', route: 'Snags', params: () => ({ newJob: Date.now() }) },
  roomsChangeLater: 'the House tab, under Add a room',
  tour: {
    stepId: 'tour',
    whatsNew: 'A quick look at how Snag works',
    hint: 'Your house, an appliance, an issue',
    // Every sentence is something the app does today. The appliance card says
    // the label is read only while label reading is on.
    cards: () => [
      {
        key: 'addRoom',
        icon: 'home-outline',
        title: 'Set up your house',
        body: 'Add the rooms you have on the House tab. Jobs and everything you record are filed by room.',
        tryLabel: 'Add a room',
      },
      {
        key: 'addThing',
        icon: 'cube-outline',
        title: 'Add an appliance',
        body: labelReadingEnabled()
          ? 'Photograph its label. Snag reads the make and model, and suggests the room — you check it before it is kept.'
          : 'Photograph its label and add the make and model, so the right part is on hand in the shop.',
        tryLabel: 'Record an appliance',
      },
      {
        key: 'logJob',
        icon: 'camera-outline',
        title: 'Log an issue',
        body: 'Tap + on the list and photograph what needs doing, or type a line. It goes on the list your house shares.',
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
