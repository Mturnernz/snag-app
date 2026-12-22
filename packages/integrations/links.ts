import type { AppId } from '@snag/app-core/config';

/**
 * Each app's name and address, once. An app's own config reads its line from
 * here, so an address that changes cannot change in one place only.
 */
export const APPS: Record<AppId, { name: string; url: string }> = {
  issues: { name: 'Snag', url: 'https://app.snaghq.co.nz' },
  home: { name: 'Snag Home', url: 'https://home.snaghq.co.nz' },
  projects: { name: 'Snag Projects', url: 'https://projects.snaghq.co.nz' },
};

/**
 * One address per record. Each path has to be in that app's `linking.ts` and
 * its `preservedPaths`, or a link works for somebody signed in and drops
 * everybody else on the front tab — each app's `linking.test.ts` checks both.
 *
 * These are plain addresses and are used whatever the seams say: a link sent
 * before a job moved to another app still has to lead somewhere.
 */
export const jobUrl = (snagId: string) => `${APPS.issues.url}/snags/${snagId}`;
export const upkeepUrl = (snagId: string) => `${APPS.home.url}/upkeep/${snagId}`;
export const thingUrl = (thingId: string) => `${APPS.home.url}/things/${thingId}`;
export const projectUrl = (projectId: string) => `${APPS.projects.url}/projects/${projectId}`;

/** The same addresses as patterns, so each app's `linking.test.ts` can hold it to its own. */
export const LINKS: { app: AppId; path: string }[] = [
  { app: 'issues', path: '/snags/:id' },
  { app: 'home', path: '/upkeep/:id' },
  { app: 'home', path: '/things/:id' },
  { app: 'projects', path: '/projects/:id' },
];
