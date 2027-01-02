import { dayKey, formatExactDate, formatMoney } from '@snag/supabase-queries';
import {
  addComment, createDocument, createSnag, deleteComment, deleteDocument, deleteSnag, deleteStoredFiles, deleteThing,
  getComments, setSnagStatus, updateSnag,
} from '@snag/app-core/lib/supabase';

import type { Snag, Thing } from '../types';
import { partsOf, vehicleFacts, type VehicleDate } from './vehicles';

/** The start of a day, here, as the instant a job's date is kept as. */
export const startOfDay = (day: string) => new Date(`${day}T00:00:00`).toISOString();

/**
 * Ticks a date off and sets the next one. The tick comes first and rolls the
 * date on by its repeat; `next` wins when it differs. Once it is ticked nothing
 * throws, because pressing *Save* again would tick it twice: `unset` says the
 * next date did not save.
 */
export async function finishJob(job: Snag, next: string | null): Promise<{ job: Snag; unset: boolean }> {
  let now = await setSnagStatus(job.id, 'done');
  try {
    if (next && (!now.dueAt || dayKey(now.dueAt) !== next)) {
      now = await updateSnag(now.id, { dueAt: startOfDay(next) });
      // Setting a date starts a job; this one is only waiting for its day.
      if (now.status === 'doing') now = await setSnagStatus(now.id, 'open');
    }
    return { job: now, unset: false };
  } catch {
    return { job: now, unset: true };
  }
}

/** What *Mark done* asks for. `next` is null for one that does not come round. */
export interface WorkDone { what: string; when: string; by: string | null; amount: number | null; next: string | null }

/** Work done, kept as a dated note about its items, which is what their history reads. */
export const keepWork = (propertyId: string, thingIds: string[], done: WorkDone) => createDocument({
  propertyId, kind: 'note', name: done.what, fromName: done.by, dated: done.when, amount: done.amount, endsOn: null,
  notes: done.what, photoPaths: [], documentPaths: [], wholeHouse: false, thingIds,
});

/**
 * *Mark done*, wherever it is pressed: the date is ticked off, the next one set,
 * and what was done is kept. With an item it goes in the item's history; one
 * about nothing in particular, like the gutters, keeps it in its own notes.
 *
 * Throws only when the tick itself was refused. After that `trouble` says what
 * did not save, because pressing *Save* again would tick it twice.
 *
 * `undo` is for a job, which leaves the list when it is done: it goes back as it
 * was, and out of the history. A date that came round has none.
 */
export async function markDone(
  job: Snag, done: WorkDone, thingIds: string[],
): Promise<{ job: Snag; trouble: string | null; undo: (() => Promise<void>) | null }> {
  const { job: ticked, unset } = await finishJob(job, done.next);
  const issue = job.kind === 'issue';
  let now = ticked;
  let kept = true;
  let document: string | null = null;
  let said: string | null = null;
  try {
    if (thingIds.length > 0) document = await keepWork(job.propertyId, thingIds, done);
    else {
      const words = [done.by, done.amount === null ? null : formatMoney(done.amount)].filter(Boolean).join(', ');
      // A job ticked off today already says so; its notes are for what it does not.
      if (!issue || words || done.when !== dayKey(new Date().toISOString())) {
        said = `Done ${formatExactDate(done.when)}${words ? `, ${words}` : ''}`;
        await addComment(job.id, said);
      }
      // A note starts a job, and this one is only waiting for its next day.
      if (now.status !== 'done') now = await setSnagStatus(job.id, 'open');
    }
  } catch {
    kept = false;
    said = null;
  }
  const trouble = [
    unset ? 'Its next date did not save.' : null,
    kept ? null : 'What was done did not save.',
  ].filter(Boolean).join(' ');
  const undo = async () => {
    await setSnagStatus(job.id, job.status);
    try {
      if (document) await deleteDocument(document);
      if (said) {
        const note = (await getComments(job.id)).reverse().find((one) => one.body === said);
        if (note) await deleteComment(note.id);
      }
    } catch {
      throw new Error('It is back on the list, but what was done is still in its history.');
    }
  };
  return { job: now, trouble: trouble ? `It is marked done. ${trouble}` : null, undo: issue ? undo : null };
}

/** Moves a job's date. Rearranging is not starting, so one that was open stays open. */
export async function moveDate(job: Snag, day: string): Promise<Snag> {
  const next = await updateSnag(job.id, { dueAt: startOfDay(day) });
  return job.status === 'open' && next.status === 'doing' ? setSnagStatus(job.id, 'open') : next;
}

/** Sets or moves one of a vehicle's dates. It is a job that comes round, like every other date. */
export async function setVehicleDate(vehicle: Thing, date: VehicleDate, day: string, days: number): Promise<void> {
  if (!date.job) {
    await createSnag({
      propertyId: vehicle.propertyId, room: null, description: date.name, thingId: vehicle.id,
      dueAt: startOfDay(day), repeatDays: days,
    });
    return;
  }
  const { job } = date;
  if (job.dueAt && dayKey(job.dueAt) === day && job.repeatDays === days) return;
  const next = await updateSnag(job.id, { dueAt: startOfDay(day), repeatDays: days });
  if (job.status === 'open' && next.status === 'doing') await setSnagStatus(job.id, 'open');
}

/** The repeat goes first, or finishing would roll the date on again. */
export async function clearVehicleDate(job: Snag): Promise<void> {
  await updateSnag(job.id, { repeatDays: null, dueAt: null });
  await setSnagStatus(job.id, 'done');
}

/**
 * Its dates, parts and facts, and last the record itself, so a delete that
 * stops part way leaves something to press *Delete* on again. Its documents
 * stay, under *All documents*.
 */
export async function deleteVehicle(vehicle: Thing, things: Thing[], jobs: Snag[]): Promise<void> {
  const parts = [...partsOf(vehicle, things), ...vehicleFacts(vehicle, things)];
  const going = new Set([vehicle.id, ...parts.map((t) => t.id)]);
  for (const job of jobs) {
    if (job.linkedThings.length === 0 || !job.linkedThings.every((t) => going.has(t.id))) continue;
    await deleteSnag(job.id);
    void deleteStoredFiles(job.photoPaths);
  }
  for (const thing of [...parts, vehicle]) {
    await deleteThing(thing.id);
    void deleteStoredFiles([...thing.photoPaths, ...thing.documentPaths]);
  }
}
