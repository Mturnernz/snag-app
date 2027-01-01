import { unboughtParts } from '@snag/supabase-queries';
import type { IconName } from '@snag/app-core/components/Icon';

import type { Location, Snag, Thing } from '../types';
import { itemPicture, ownerOf, roomPicture, type Picture } from './record';
import { hasOwnPlace } from './vehicles';

/**
 * Jobs are the same rows Snag lists (`home.snags` of kind `issue`), so what was
 * filed there is here. A service date is the other kind, and has its own pages.
 */

export const countJobs = (n: number) => (n === 1 ? '1 job' : `${n} jobs`);

const NOTHING: Picture = { path: null, drawing: null, colour: null, colourName: null, icon: 'wrench' as IconName };

/** Its own photo, else a drawing of what it is about, else of its room. */
export function jobPicture(job: Snag, vehicles: Thing[] = []): Picture {
  const path = job.photoPaths[0] ?? null;
  const about = job.linkedThings[0];
  const vehicle = vehicles.find((one) => one.id === about?.id);
  const drawn = vehicle ? itemPicture(vehicle)
    : about ? itemPicture({ kind: about.kind, name: about.name, spec: {}, photoPaths: [] })
      : job.room ? roomPicture(job.room, []) : NOTHING;
  // A photo of the wall is a photo, not the paint's circle.
  return { ...drawn, path, finish: path ? undefined : drawn.finish };
}

/** The line under a job. Nothing when there is nothing to add to its words. */
export function jobLine(job: Snag, { room = false, about = true, news }: {
  /** Say its room: wherever no heading does. */
  room?: boolean;
  /** Say what it is about: everywhere but on that item's own page. */
  about?: boolean;
  /** What is new about it: who added it, or that they wrote on it. */
  news?: string | null;
} = {}): string | null {
  const left = unboughtParts(job).length;
  const words = [
    room ? job.room : null,
    news,
    about ? job.linkedThings[0]?.name : null,
    job.status === 'doing' ? 'started' : null,
    left > 0 ? `${left} to buy` : null,
  ].filter(Boolean).join(', ');
  return words ? words.charAt(0).toUpperCase() + words.slice(1) : null;
}

export interface JobSection { key: string; room: string | null; jobs: Snag[] }

/** One section a room, in the home's own order. A room since removed comes after them, and no room last. */
export function jobsByRoom(jobs: Snag[], locations: Pick<Location, 'name'>[]): JobSection[] {
  const order = locations.map((one) => one.name);
  const rank = (room: string | null) => {
    if (room === null) return order.length + 1;
    const at = order.indexOf(room);
    return at === -1 ? order.length : at;
  };
  return [...new Set(jobs.map((job) => job.room))]
    .sort((a, b) => rank(a) - rank(b) || (a ?? '').localeCompare(b ?? ''))
    .map((room) => ({ key: room ?? '', room, jobs: jobs.filter((job) => job.room === room) }));
}

/**
 * The jobs for what is being shown. A boat, car or caravan with a place of its
 * own has all of that place's; one still kept inside a home has the jobs about
 * it or its parts, and the home has the rest.
 */
export function jobsFor(jobs: Snag[], vehicle: Thing | null, things: Thing[]): Snag[] {
  if (vehicle && hasOwnPlace(vehicle)) return jobs;
  const owner = (job: Snag) => {
    for (const { id } of job.linkedThings) {
      const thing = things.find((one) => one.id === id);
      if (!thing) continue;
      if (thing.spec?.role === 'vehicle') return hasOwnPlace(thing) ? null : thing.id;
      const its = ownerOf(thing, things);
      if (its) return hasOwnPlace(its) ? null : its.id;
    }
    return null;
  };
  return jobs.filter((job) => owner(job) === (vehicle?.id ?? null));
}

export const jobsAbout = (jobs: Snag[], thingId: string) => jobs
  .filter((job) => job.linkedThings.some((one) => one.id === thingId));

// A job finished, added or put back on one page is out of date on the ones under it.
const listeners = new Set<() => void>();
export const jobsChanged = () => listeners.forEach((tell) => tell());
export function onJobsChanged(tell: () => void): () => void {
  listeners.add(tell);
  return () => { listeners.delete(tell); };
}
