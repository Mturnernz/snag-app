import { useEffect, useMemo, useRef, useState } from 'react';

import { useHousehold } from '@snag/app-core/hooks/useHousehold';
import { getMissedDocuments } from '@snag/app-core/lib/supabase';
import { papersToCheck } from '@snag/supabase-queries';

import { subjectsOf } from '../lib/record';
import { useDocuments } from './useDocuments';

/** While papers are being read, and while somebody may be sending more. */
const READING_MS = 5_000;
const WAITING_MS = 15_000;

/**
 * This home's emailed papers, read again while the page is in front: they are
 * sent from another tab, or another device, so nothing here knows when one
 * lands. Quiet while the page is behind another or the tab is hidden.
 */
export function usePapersToCheck(navigation: Parameters<typeof useDocuments>[1]) {
  const { activeProperty, locations } = useHousehold();
  const place = activeProperty?.id ?? null;
  const { documents, things, failed, load } = useDocuments(place, navigation);
  const [missed, setMissed] = useState({ overLimit: 0, tooBig: 0 });
  const subjects = useMemo(() => subjectsOf(things), [things]);
  // The clock is read with the documents, so a reading that has given up shows at the next one.
  const papers = useMemo(
    () => papersToCheck(documents ?? [], subjects, locations, Date.now()), [documents, subjects, locations],
  );
  const reading = papers.reading.length > 0;

  const latest = useRef(load);
  latest.current = load;
  useEffect(() => {
    const timer = setInterval(() => {
      const hidden = typeof document !== 'undefined' && document.hidden;
      if (!hidden && (navigation.isFocused?.() ?? true)) void latest.current();
    }, reading ? READING_MS : WAITING_MS);
    return () => clearInterval(timer);
  }, [reading, navigation]);

  // Said once the papers around them have arrived. Never in the way of the papers.
  useEffect(() => {
    if (!place || documents === null) return undefined;
    let current = true;
    getMissedDocuments(place).then((found) => {
      if (current) setMissed((was) => (was.overLimit === found.overLimit && was.tooBig === found.tooBig ? was : found));
    }, () => {});
    return () => { current = false; };
  }, [place, documents]);

  const waiting = papers.unsure.length + papers.ready.length + papers.copies.length;
  return { place, documents, subjects, locations, papers, waiting, missed, failed, load };
}

/** What was sent and not kept, in words. Null when everything was. */
export function missedWords({ overLimit, tooBig }: { overLimit: number; tooBig: number }): string | null {
  const some = (n: number) => `${n} ${n === 1 ? "paper wasn't" : "papers weren't"} added`;
  return [
    overLimit > 0 ? `${some(overLimit)}: a home can be sent 150 a day. Send ${overLimit === 1 ? 'it' : 'the rest'} again tomorrow.` : null,
    tooBig > 0 ? `${some(tooBig)}: over 10 MB.` : null,
  ].filter(Boolean).join(' ') || null;
}
