import React, { useEffect, useState } from 'react';
import { StyleSheet } from 'react-native';

import { dayKey, formatDayFirst, parseLooseDate } from '@snag/supabase-queries';
import DateField from '@snag/app-core/components/DateField';
import { PrimaryButton } from '@snag/app-core/components/Grouped';
import Sheet from '@snag/app-core/components/Sheet';
import { Text } from '@snag/app-core/components/Text';
import { Colors, Typography } from '@snag/app-core/constants/theme';

import { amountOf } from '../lib/documentForm';
import type { WorkDone } from '../lib/dates';
import { doneName } from '../lib/upkeep';
import type { Snag } from '../types';
import FieldBox from './FieldBox';
import { LinkButton } from './RecordParts';

export type { WorkDone };

const localDay = (date: Date) => dayKey(date.toISOString());

/** A day, that many days on. Read as a local day at both ends. */
export function dayAfter(day: string, days: number): string {
  const [y, m, d] = day.split('-').map(Number);
  return localDay(new Date(y, m - 1, d + days, 12));
}

/**
 * Something that was done. With `job`, that date being marked done, which is this
 * one form wherever it is pressed: when, who, what it cost and when it is next due.
 */
export default function WorkDoneSheet({ visible, job, vehicle = false, by, subtitle, onChangeDate, onClose, onSave }: {
  visible: boolean;
  /** The date being marked done, or null for work somebody is adding. */
  job: Snag | null;
  /** The date is a boat's, car's or caravan's, so a warrant is renewed. */
  vehicle?: boolean;
  /** Which date, where the page behind does not say. */
  subtitle?: string | null;
  /** For somebody who only wants to correct the date. */
  onChangeDate?: () => void;
  /** Who usually services it. */
  by: string | null;
  onClose: () => void;
  /** Throws with a sentence, which is shown here with everything still typed. */
  onSave: (done: WorkDone) => Promise<void>;
}) {
  const [what, setWhat] = useState('');
  const [when, setWhen] = useState('');
  const [who, setWho] = useState('');
  const [cost, setCost] = useState('');
  const [next, setNext] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!visible) return;
    setWhat('');
    setWhen(formatDayFirst(localDay(new Date())));
    setWho(job ? by ?? '' : '');
    setCost('');
    setNext(null);
    setProblem(null);
    setBusy(false);
    // Set up once per opening.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);

  const day = parseLooseDate(when.trim());
  // Follows *When* until somebody types a date of their own.
  const suggested = job?.repeatDays && day ? formatDayFirst(dayAfter(day, job.repeatDays)) : '';
  /** One that no longer comes round has no next date to ask for. */
  const comesRound = !!job?.repeatDays;

  async function save() {
    if (busy) return;
    if (!job && !what.trim()) return setProblem('Enter what was done.');
    if (!day) return setProblem('Enter when, such as 14/12/2026.');
    const nextDay = comesRound ? parseLooseDate((next ?? suggested).trim()) : null;
    if (nextDay === undefined || (comesRound && !nextDay)) return setProblem('Enter when it is next due, such as 14/12/2027.');
    const amount = cost.trim() ? amountOf(cost) : null;
    if (cost.trim() && amount === null) return setProblem('Enter the cost as a number.');
    setBusy(true);
    setProblem(null);
    try {
      await onSave({
        what: job ? doneName(job, vehicle) : what.trim(), when: day, by: who.trim() || null, amount,
        next: nextDay,
      });
    } catch (err) {
      setProblem(err instanceof Error ? err.message : "Couldn't save that. Try again.");
    } finally {
      setBusy(false);
    }
    return undefined;
  }

  return (
    <Sheet
      visible={visible}
      title={job ? 'Mark done' : 'Add work done'}
      subtitle={subtitle}
      onClose={onClose}
      footer={<PrimaryButton label="Save" busy={busy} onPress={save} />}
    >
      {problem ? <Text style={styles.problem} accessibilityRole="alert">{problem}</Text> : null}
      {job ? null : <FieldBox label="What was done" value={what} onChange={setWhat} maxLength={120} />}
      <DateField label="When" value={when} onChangeValue={setWhen} />
      <FieldBox label="Who did it (optional)" value={who} onChange={setWho} maxLength={120} />
      <FieldBox label="Cost (optional)" value={cost} onChange={setCost} keyboardType="decimal-pad" />
      {comesRound ? <DateField label="Next due" value={next ?? suggested} onChangeValue={setNext} /> : null}
      {job && onChangeDate ? <LinkButton label="Change the date instead" onPress={onChangeDate} /> : null}
    </Sheet>
  );
}

const styles = StyleSheet.create({ problem: { fontSize: Typography.subhead, lineHeight: 20, color: Colors.danger } });
