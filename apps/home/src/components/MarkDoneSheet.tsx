import React from 'react';

import { snagHeadline } from '@snag/supabase-queries';
import { showAlert } from '@snag/app-core/lib/alert';
import { useToast } from '@snag/app-core/hooks/useToast';

import { undoDone } from '../hooks/useJobs';
import { markDone } from '../lib/dates';
import { dayWords } from '../lib/record';
import type { Snag } from '../types';
import WorkDoneSheet from './WorkDoneSheet';

/**
 * *Mark done*, the same wherever it is pressed: Service dates, a date's own
 * page, an item and a vehicle. It asks when, who and what it cost, and keeps
 * the answer in the history (`markDone`).
 */
export default function MarkDoneSheet({ job, title, by = null, vehicle = false, about, onChangeDate, onClose, onDone }: {
  /** The date being marked done, or null while closed. */
  job: Snag | null;
  /** What it is called, where the page has its own name for it. */
  title?: string;
  /** Who usually does it. */
  by?: string | null;
  vehicle?: boolean;
  /** The items whose history it goes in. Its own, unless the page knows better. */
  about?: string[];
  onChangeDate?: () => void;
  onClose: () => void;
  /** The date as it is now. */
  onDone: (job: Snag) => void;
}) {
  const { showToast } = useToast();
  return (
    <WorkDoneSheet
      visible={job !== null}
      job={job}
      vehicle={vehicle}
      by={by}
      subtitle={job ? title ?? snagHeadline(job) : null}
      onChangeDate={onChangeDate}
      onClose={onClose}
      onSave={async (done) => {
        if (!job) return;
        const { job: now, trouble, undo } = await markDone(job, done, about ?? job.linkedThings.map((t) => t.id));
        onDone(now);
        if (trouble) showAlert('Partly saved', trouble);
        // Only a job has a way back: it has left the list.
        else if (undo) showToast('Marked done', { label: 'Undo', onPress: () => { void undoDone(undo); } });
        else showToast(now.dueAt && now.status !== 'done' ? `Marked done. Next due ${dayWords(now.dueAt)}` : 'Marked done');
      }}
    />
  );
}
