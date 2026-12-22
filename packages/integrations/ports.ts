import type { Project, Snag, Thing, ThingNote } from '@snag/shared-types';
import { consumableOnList } from '@snag/supabase-queries';
import {
  createSnag, getProjects, getSnags, getThingNotes, getThings, setSnagThings, updateSnag,
} from '@snag/app-core/lib/supabase';

import { jobUrl, projectUrl, thingUrl } from './links';
import { seamOn, type SeamName } from './seams';

/** What each seam can do. An app asks for one by name and gets null while it is off. */
export interface Ports {
  jobItems: {
    /** What is recorded at a place, for the picker. */
    items(propertyId: string): Promise<Thing[]>;
    /** Replaces the whole set. Saying what a job is about never starts it. */
    link(snagId: string, thingIds: string[]): Promise<unknown>;
    /** What was said on this item's other jobs. */
    history(thingId: string, exceptSnagId: string): Promise<ThingNote[]>;
    itemUrl(thingId: string): string;
  };
  reportProblem: {
    /** Files a job about the item, in its room, with what was photographed or said. */
    file(thing: Thing, input: { photoPaths: string[]; description: string | null }): Promise<Snag>;
    jobUrl(snagId: string): string;
  };
  shopping: {
    /**
     * Files a small job about the item, with the part on its shopping list.
     * `already` is an open job still waiting on it: a second press buys nothing
     * twice. `withoutPart` is a job that landed and a part that did not.
     */
    addPart(thing: Thing, item: string, description: string): Promise<ShoppingResult>;
  };
  handover: { itemUrl(thingId: string): string; projectUrl(projectId: string): string };
  punchList: { jobUrl(snagId: string): string };
  calendar: {
    projects(propertyId: string): Promise<Project[]>;
    projectUrl(projectId: string): string;
  };
}

export type ShoppingResult =
  | { status: 'already'; snag: Snag }
  | { status: 'added'; snag: Snag }
  | { status: 'withoutPart'; snag: Snag; reason: string };

const ports: Ports = {
  jobItems: {
    items: (propertyId) => getThings(propertyId),
    link: (snagId, thingIds) => setSnagThings(snagId, thingIds),
    history: (thingId, exceptSnagId) => getThingNotes(thingId, exceptSnagId),
    itemUrl: thingUrl,
  },
  reportProblem: {
    file: (thing, input) => createSnag({
      propertyId: thing.propertyId, room: thing.room, thingId: thing.id, ...input,
    }),
    jobUrl,
  },
  shopping: {
    async addPart(thing, item, description) {
      // Never fatal: a duplicate costs a tap and a missing filter a trip.
      const open = await getSnags({
        propertyId: thing.propertyId, status: ['open', 'doing'], kind: 'issue',
      }).catch(() => [] as Snag[]);
      const waiting = consumableOnList(open, thing.id, item);
      if (waiting) return { status: 'already', snag: waiting };

      const snag = await createSnag({
        propertyId: thing.propertyId, room: thing.room, description, thingId: thing.id,
      });
      try {
        return { status: 'added', snag: await updateSnag(snag.id, { parts: [item] }) };
      } catch (err: any) {
        return { status: 'withoutPart', snag, reason: err?.message ?? 'That didn’t save.' };
      }
    },
  },
  handover: { itemUrl: thingUrl, projectUrl },
  punchList: { jobUrl },
  calendar: { projects: (propertyId) => getProjects(propertyId), projectUrl },
};

/** The port for a seam, or null while it is off — so a control that needs one cannot draw. */
export function seam<K extends SeamName>(name: K): Ports[K] | null {
  return seamOn(name) ? ports[name] : null;
}
