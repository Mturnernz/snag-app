import type { AppConfig } from '@snag/app-core/config';
import { APPS } from '@snag/integrations/links';

/** What this app is, for the code it shares with the others. See `AppConfig`. */
export const config: AppConfig = {
  id: 'projects',
  ...APPS.projects,
  scheme: 'snagprojects',
  tagline: 'What a renovation costs, and where the money is going',
  preservedPaths: [/^\/projects\/[^/]+/],
  tabGlyphs: {
    Projects: ['projects', 'projects-fill'],
    Profile: ['person', 'person-fill'],
  },
  dockFallback: {
    label: 'New project', route: 'Projects', params: () => ({ newProject: Date.now() }),
  },
  accountPlace: 'the You tab',
  roomsChangeLater: 'any project, under Add a room to this job',
  tour: {
    stepId: 'projects-tour',
    whatsNew: 'A quick look at how Snag Projects works',
    hint: 'A project, its bills, the total',
    cards: () => [
      {
        key: 'startProject',
        icon: 'construct-outline',
        title: 'Start a project',
        body: 'Name it, pick the rooms it touches and set a budget. One you have already finished is worth recording too.',
        tryLabel: 'Start a project',
      },
      {
        key: 'startProject',
        icon: 'receipt-outline',
        title: 'Add quotes and invoices',
        body: 'Tap + on a project, or forward the email a bill came in. An emailed bill waits for you to check it before it counts.',
        tryLabel: 'Start a project',
      },
      {
        key: 'startProject',
        icon: 'document-text-outline',
        title: 'See where it is heading',
        body: 'Each project shows what is agreed, what is paid and what you still have to decide, against your budget.',
        tryLabel: 'Start a project',
      },
    ],
  },
  catchUp: {
    title: 'Welcome to Snag Projects',
    body: 'Your account and your rooms are already here. This only takes a moment.',
  },
  allSet: {
    body: 'Start with the job you are doing now, or one you have already finished.',
    primary: { label: 'Start a project', action: 'startProject' },
    secondary: 'Take me to my projects',
  },
};
