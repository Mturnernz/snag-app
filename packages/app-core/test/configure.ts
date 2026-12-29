import { configureApp, type AppConfig } from '../config';

/** The app the shared code is tested as. Its words are Snag's own, so a spec reads as the screen does. */
export const testConfig: AppConfig = {
  id: 'issues',
  name: 'Snag',
  url: 'https://app.snaghq.co.nz',
  scheme: 'snag',
  tagline: 'The list of things that need doing around the house',
  preservedPaths: [/^\/snags\/[^/]+/, /^\/projects\/[^/]+/],
  tabGlyphs: { Snags: ['list', 'list-fill'], Profile: ['person', 'person-fill'] },
  dockFallback: { label: 'New job', route: 'Snags', params: () => ({ newJob: Date.now() }) },
  accountPlace: 'the You tab',
  roomsChangeLater: 'the House tab, under Add a room',
  tour: {
    stepId: 'tour',
    whatsNew: 'A quick look at how Snag works',
    hint: 'Your house, an appliance, an issue',
    cards: () => [
      { key: 'addRoom', icon: 'home-outline', title: 'Set up your house', body: 'Rooms.', tryLabel: 'Add a room' },
      { key: 'addThing', icon: 'cube-outline', title: 'Add an appliance', body: 'Labels.', tryLabel: 'Record an appliance' },
      { key: 'logJob', icon: 'camera-outline', title: 'Log an issue', body: 'Jobs.', tryLabel: 'Log a job' },
    ],
  },
  catchUp: { body: 'Snag has grown since you set it up. This only takes a moment.' },
  allSet: {
    body: 'Snap the first thing that needs doing — it goes straight on the list.',
    primary: { label: 'Snap your first job', camera: true },
    secondary: 'Take me to the list',
  },
};

configureApp(testConfig);
