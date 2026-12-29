import React, { useEffect, useState } from 'react';
import { StyleSheet } from 'react-native';

import { dayKey, formatDayFirst, parseLooseDate } from '@snag/supabase-queries';
import DateField from '@snag/app-core/components/DateField';
import { PrimaryButton } from '@snag/app-core/components/Grouped';
import Sheet from '@snag/app-core/components/Sheet';
import { Text } from '@snag/app-core/components/Text';
import { Colors, Typography } from '@snag/app-core/constants/theme';

import { amountOf } from '../lib/documentForm';
import type { Snag } from '../types';
import FieldBox from './FieldBox';
import { LinkButton } from './RecordParts';

export interface WorkDone { what: string; when: string; by: string | null; amount: number | null; next: string | null }

const localDay = (date: Date) => dayKey(date.toISOString());

/** A day, that many days on. Read as a local day at both ends. */
export function dayAfter(day: string, days: number): string {
  const [y, m, d] = day.split('-').map(Number);
  return localDay(new Date(y, m - 1, d + days, 12));
}

const SERVICE = { title: 'Mark as serviced', what: 'Serviced', next: 'Next service' };

/** Something that was done to an item. With `service`, the service itself and when the next one is. */
export default function WorkDoneSheet({ visible, service, by, words = SERVICE, onChangeDate, onClose, onSave }: {
  visible: boolean;
  /** What ticking it off is called, when it is not a service. */
  words?: { title: string; what: string; next: string };
  /** For somebody who only wants to correct the date. */
  onChangeDate?: () => void;
  service: Snag | null;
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
    setWho(service ? by ?? '' : '');
    setCost('');
    setNext(null);
    setProblem(null);
    setBusy(false);
    // Set up once per opening.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);

  const day = parseLooseDate(when.trim());
  // Follows *When* until somebody types a date of their own.
  const suggested = service?.repeatDays && day ? formatDayFirst(dayAfter(day, service.repeatDays)) : '';

  async function save() {
    if (busy) return;
    if (!service && !what.trim()) return setProblem('Enter what was done.');
    if (!day) return setProblem('Enter when, such as 14/12/2026.');
    const nextDay = service ? parseLooseDate((next ?? suggested).trim()) : null;
    if (nextDay === undefined || (service && !nextDay)) {
      return setProblem(`Enter ${words.next === SERVICE.next ? 'the next service date' : 'when it is next due'}, such as 14/12/2027.`);
    }
    const amount = cost.trim() ? amountOf(cost) : null;
    if (cost.trim() && amount === null) return setProblem('Enter the cost as a number.');
    setBusy(true);
    setProblem(null);
    try {
      await onSave({
        what: service ? words.what : what.trim(), when: day, by: who.trim() || null, amount,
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
      title={service ? words.title : 'Add work done'}
      onClose={onClose}
      footer={<PrimaryButton label="Save" busy={busy} onPress={save} />}
    >
      {problem ? <Text style={styles.problem} accessibilityRole="alert">{problem}</Text> : null}
      {service ? null : <FieldBox label="What was done" value={what} onChange={setWhat} maxLength={120} />}
      <DateField label="When" value={when} onChangeValue={setWhen} />
      <FieldBox label={service ? 'Who did it' : 'Who did it (optional)'} value={who} onChange={setWho} maxLength={120} />
      <FieldBox label="Cost (optional)" value={cost} onChange={setCost} keyboardType="decimal-pad" />
      {service ? <DateField label={words.next} value={next ?? suggested} onChangeValue={setNext} /> : null}
      {service && onChangeDate ? <LinkButton label="Change the date instead" onPress={onChangeDate} /> : null}
    </Sheet>
  );
}

const styles = StyleSheet.create({ problem: { fontSize: Typography.subhead, lineHeight: 20, color: Colors.danger } });
