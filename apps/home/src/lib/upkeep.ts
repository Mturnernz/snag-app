import { dayKey, describeCycle, formatExactDate, snagHeadline } from '@snag/supabase-queries';
import type { Snag } from '../types';

const DAY_MS = 86_400_000;

/** Due within a week, or already past it. */
export function dueNow(job: Snag, now: Date = new Date()): boolean {
  return !!job.dueAt && new Date(job.dueAt).getTime() - now.getTime() <= 7 * DAY_MS;
}

/** Whole days until it is due, by the calendar here: 0 is today at any hour, -1 yesterday. */
function daysUntil(job: Snag, now: Date): number {
  const noon = (key: string) => new Date(`${key}T12:00:00`).getTime();
  return Math.round((noon(dayKey(job.dueAt!)) - noon(dayKey(now.toISOString()))) / DAY_MS);
}

/** Past its day. The only thing here that is red. */
export const overdue = (job: Snag, now: Date = new Date()) => !!job.dueAt && daysUntil(job, now) < 0;

/** *3 days overdue*, *Due today*, *Due in 5 days*, or the day itself further out. */
export function dueWords(job: Snag, now: Date = new Date()): string | null {
  if (!job.dueAt) return null;
  const days = daysUntil(job, now);
  if (days < 0) return days === -1 ? '1 day overdue' : `${-days} days overdue`;
  if (days === 0) return 'Due today';
  if (days === 1) return 'Due tomorrow';
  if (days <= 13) return `Due in ${days} days`;
  return `Due ${formatExactDate(dayKey(job.dueAt))}`;
}

export interface UpkeepSection {
  key: 'late' | 'now' | 'later' | 'undated';
  title: string;
  data: Snag[];
}

/**
 * What comes round, soonest first: what is late, what wants doing this
 * week, and what does not yet. A job with no date is one
 * whose repeat was stopped in the old app, or never dated; it goes last, where
 * it can be given a repeat or stopped.
 */
export function upkeepSections(jobs: Snag[], now: Date = new Date()): UpkeepSection[] {
  const open = jobs.filter((job) => job.status !== 'done');
  const dated = open
    .filter((job) => job.dueAt)
    .sort((a, b) => a.dueAt!.localeCompare(b.dueAt!));
  const sections: UpkeepSection[] = [
    { key: 'late', title: 'Overdue', data: dated.filter((job) => overdue(job, now)) },
    { key: 'now', title: 'Due this week', data: dated.filter((job) => dueNow(job, now) && !overdue(job, now)) },
    { key: 'later', title: 'Coming up', data: dated.filter((job) => !dueNow(job, now)) },
    { key: 'undated', title: 'No date yet', data: open.filter((job) => !job.dueAt) },
  ];
  return sections.filter((section) => section.data.length > 0);
}

/** *every 6 months*, in the words every other screen uses, or null for a job that no longer repeats. */
export function howOften(job: Snag): string | null {
  return job.repeatDays ? `every ${describeCycle(job.repeatDays)}` : null;
}

/** What its line in a history says, in the hundred and twenty letters one may have. */
export function historyName(job: Snag): string {
  const words = snagHeadline(job).replace(/\s+/g, ' ').trim();
  return words.length > 120 ? `${words.slice(0, 119).trimEnd()}…` : words;
}

/**
 * What the history calls it once it is done: a service is *Serviced*, a
 * vehicle's warrant is renewed, and anything else keeps its own words. So does a
 * job, whatever it is about: *Noisy since the service* is not a service.
 */
export function doneName(job: Snag, vehicle = false): string {
  const name = snagHeadline(job);
  if (job.kind === 'issue') return historyName(job);
  if (/servic/i.test(name)) return 'Serviced';
  return vehicle ? `${name} renewed` : name;
}
