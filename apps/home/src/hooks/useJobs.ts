import { useCallback, useEffect, useRef, useState } from 'react';

import { dayKey } from '@snag/supabase-queries';
import { useOnReturn } from '@snag/app-core/hooks/useOnReturn';
import { useToast } from '@snag/app-core/hooks/useToast';
import { showAlert } from '@snag/app-core/lib/alert';
import { RETURN_RELOAD_MS } from '@snag/app-core/lib/foreground';
import { getFileUrls, getSnags, setPartBought } from '@snag/app-core/lib/supabase';

import { markDone } from '../lib/dates';
import { jobsChanged, onJobsChanged } from '../lib/jobs';
import { doneName } from '../lib/upkeep';
import type { Snag } from '../types';

interface Navigation {
  addListener: (event: any, fn: () => void) => () => void;
  isFocused?: () => boolean;
}

const reason = (err: unknown) => (err instanceof Error ? err.message : 'Please try again.');

/** Puts a finished job back as it was, and says so if it could not. */
export async function undoDone(undo: () => Promise<void>) {
  try {
    await undo();
  } catch (err) {
    showAlert("Couldn't undo all of that", reason(err));
  }
  jobsChanged();
}

/**
 * A place's open jobs, kept current as every page is, and the two things that
 * can be done to one from a list: ticking it off and ticking off a part.
 * `status` is for the finished ones.
 */
export function useJobs(propertyId: string | null, navigation: Navigation, status: 'open' | 'done' = 'open') {
  const { showToast } = useToast();
  const [jobs, setJobs] = useState<Snag[] | null>(null);
  const [urls, setUrls] = useState<Record<string, string>>({});
  const [failed, setFailed] = useState(false);

  // An older read landing late must not put back a job just finished.
  const seq = useRef(0);
  const load = useCallback(async () => {
    if (!propertyId) return;
    const mine = ++seq.current;
    let rows: Snag[];
    try {
      rows = await getSnags({ propertyId, kind: 'issue', status: status === 'done' ? ['done'] : ['open', 'doing'] }, 'newest');
    } catch {
      if (mine === seq.current) setFailed(true);
      return;
    }
    if (mine !== seq.current) return;
    setJobs(rows);
    setFailed(false);
    // The jobs are drawn before their photos are signed, never after.
    const covers = rows.map((job) => job.photoPaths[0]).filter(Boolean);
    if (covers.length === 0) return;
    const signed = await getFileUrls(covers).catch(() => ({} as Record<string, string>));
    setUrls((now) => ({ ...now, ...signed }));
  }, [propertyId, status]);

  useEffect(() => {
    setJobs(null);
    void load();
  }, [load]);
  useEffect(() => navigation.addListener('focus', load), [navigation, load]);
  useEffect(() => onJobsChanged(() => { void load(); }), [load]);
  useOnReturn(() => {
    if (navigation.isFocused?.() ?? true) void load();
  }, RETURN_RELOAD_MS);

  /** The tick on a row: done today, with *Undo*. What it was about keeps it in its history. */
  const finish = useCallback(async (job: Snag) => {
    seq.current += 1;
    setJobs((now) => now && now.filter((one) => one.id !== job.id));
    try {
      const { trouble, undo } = await markDone(
        job,
        { what: doneName(job), when: dayKey(new Date().toISOString()), by: null, amount: null, next: null },
        job.linkedThings.map((one) => one.id),
      );
      if (trouble) showAlert('Partly saved', trouble);
      else {
        showToast(
          job.linkedThings.length > 0 ? 'Done, and added to its history' : 'Done',
          undo ? { label: 'Undo', onPress: () => { void undoDone(undo); } } : undefined,
        );
      }
    } catch (err) {
      showAlert("Couldn't mark that done", reason(err));
    }
    jobsChanged();
  }, [showToast]);

  /** Got at the shop, or not after all. */
  const got = useCallback(async (job: Snag, item: string, bought: boolean) => {
    seq.current += 1;
    setJobs((now) => now && now.map((one) => (one.id !== job.id ? one : {
      ...one, bought: bought ? [...one.bought, item] : one.bought.filter((had) => had !== item),
    })));
    try {
      await setPartBought(job.id, item, bought);
    } catch (err) {
      showAlert("Couldn't tick that off", reason(err));
      void load();
    }
  }, [load]);

  return { jobs, urls, failed, load, finish, got };
}
