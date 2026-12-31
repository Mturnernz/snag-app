import { describeCycle, thingHeadline } from '@snag/supabase-queries';
import { createSnag } from '@snag/app-core/lib/supabase';
import { Thing } from '../types';

/**
 * A service cycle answered in the walkthrough, put in Upkeep.
 *
 * The walkthrough's last step asked *Serviced how often?*, stored the answer on
 * the thing, and filed nothing — so the heat pump somebody had just
 * said is serviced every year was never serviced, because a job
 * is the only place this app tells anybody anything. It is the same job the thing page's
 * *Schedule service* files: about this thing, in its room, **created already
 * dated and repeating** in one call, so it arrives open rather than
 * as a job somebody has started. The first is on the day given (`2027-03-08`),
 * or a whole cycle out.
 *
 * Returns the words for the toast. The thing is saved either way; a job that
 * could not be filed is said, never thrown, because failing it would read as
 * the record not having saved.
 */
export async function fileServiceJob(thing: Thing, first?: string | null): Promise<string | null> {
  if (!thing?.serviceDays) return null;
  const due = first ? new Date(`${first}T00:00:00`) : new Date();
  due.setHours(0, 0, 0, 0);
  if (!first) due.setDate(due.getDate() + thing.serviceDays);
  const servicedBy = thing.spec?.servicedBy;
  try {
    await createSnag({
      propertyId: thing.propertyId,
      room: thing.room,
      description: `Service the ${thingHeadline(thing).toLowerCase()}${servicedBy ? `, ${servicedBy}` : ''}`,
      thingId: thing.id,
      dueAt: due.toISOString(),
      repeatDays: thing.serviceDays,
    });
    return `Saved. Serviced every ${describeCycle(thing.serviceDays)}`;
  } catch {
    return "Saved, but the service date is not. Add it from the item’s page.";
  }
}
