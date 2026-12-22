import { dayKey, describeCycle, formatDayFirst } from '@snag/supabase-queries';
import type { Snag } from '../types';

const DAY_MS = 86_400_000;

/** Due within a week, or already past it. */
export function dueNow(job: Snag, now: Date = new Date()): boolean {
  return !!job.dueAt && new Date(job.dueAt).getTime() - now.getTime() <= 7 * DAY_MS;
}

export interface UpkeepSection {
  key: 'now' | 'later' | 'undated';
  title: string;
  data: Snag[];
}

/**
 * What comes round, soonest first, in the two halves somebody asks about:
 * what wants doing this week, and what does not yet. A job with no date is one
 * whose repeat was stopped in the old app, or never dated; it goes last, where
 * it can be given a repeat or stopped.
 */
export function upkeepSections(jobs: Snag[], now: Date = new Date()): UpkeepSection[] {
  const open = jobs.filter((job) => job.status !== 'done');
  const dated = open
    .filter((job) => job.dueAt)
    .sort((a, b) => a.dueAt!.localeCompare(b.dueAt!));
  const sections: UpkeepSection[] = [
    { key: 'now', title: 'Due now', data: dated.filter((job) => dueNow(job, now)) },
    { key: 'later', title: 'Coming up', data: dated.filter((job) => !dueNow(job, now)) },
    { key: 'undated', title: 'No date yet', data: open.filter((job) => !job.dueAt) },
  ];
  return sections.filter((section) => section.data.length > 0);
}

/** *every 6 months*, in the words every other screen uses, or null for a job that no longer repeats. */
export function howOften(job: Snag): string | null {
  return job.repeatDays ? `every ${describeCycle(job.repeatDays)}` : null;
}

/** What to say once a job is ticked: when it comes round again. */
export function doneWords(job: Snag): string {
  return job.status !== 'done' && job.dueAt
    ? `Done — next due ${formatDayFirst(dayKey(job.dueAt))}`
    : 'Done';
}
