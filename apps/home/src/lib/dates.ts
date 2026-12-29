import { dayKey } from '@snag/supabase-queries';
import { createSnag, deleteSnag, deleteStoredFiles, deleteThing, setSnagStatus, updateSnag } from '@snag/app-core/lib/supabase';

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
 * stay, under *To sort*.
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
