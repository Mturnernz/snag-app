import React, { useEffect, useState } from 'react';
import { StyleSheet } from 'react-native';

import { formatDayFirst, inclGst, parseLooseDate } from '@snag/supabase-queries';
import DateField from '@snag/app-core/components/DateField';
import { PrimaryButton, Segmented } from '@snag/app-core/components/Grouped';
import Sheet from '@snag/app-core/components/Sheet';
import { Text } from '@snag/app-core/components/Text';
import { Colors, Typography } from '@snag/app-core/constants/theme';
import { renovations } from '@snag/integrations';

import { amountOf } from '../lib/documentForm';
import { STAGES } from '../lib/renovations';
import type { Project, ProjectStatus } from '../types';
import FieldBox from './FieldBox';

/** A renovation's own details: the same boxes when it is added and when it is changed. */
export default function RenovationSheet({ visible, project, propertyId, onClose, onSaved }: {
  visible: boolean;
  /** The one being changed. Absent, a new one is made. */
  project?: Project | null;
  propertyId: string;
  onClose: () => void;
  onSaved: (project: Project) => void;
}) {
  const [name, setName] = useState('');
  const [budget, setBudget] = useState('');
  const [status, setStatus] = useState<ProjectStatus>('underway');
  const [started, setStarted] = useState('');
  const [finished, setFinished] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const was = project ? inclGst(project.budget, project.budgetInclGst) : null;

  useEffect(() => {
    if (!visible) return;
    setName(project?.name ?? '');
    setBudget(was === null ? '' : String(was));
    setStatus(project?.status ?? 'underway');
    setStarted(formatDayFirst(project?.startedOn ?? null));
    setFinished(formatDayFirst(project?.finishedOn ?? null));
    setProblem(null);
    setBusy(false);
    // Only as it opens: a re-read behind the sheet must not put the answers back.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);

  async function save() {
    if (busy) return;
    const called = name.trim();
    const amount = amountOf(budget);
    // A box that is not on the sheet has no answer in it.
    const startedOn = status === 'planned' ? null : parseLooseDate(started);
    const finishedOn = status === 'done' ? parseLooseDate(finished) : null;
    const wrong = !called ? 'Enter a name.'
      : budget.trim() && amount === null ? 'The budget can’t be read. Try 20000.'
        : startedOn === undefined || finishedOn === undefined ? 'That date can’t be read. Try 8/11/2026.'
          : startedOn && finishedOn && finishedOn < startedOn ? 'It finishes before it starts. Check the two dates.' : null;
    if (wrong) {
      setProblem(wrong);
      return;
    }
    setBusy(true);
    setProblem(null);
    const answers = {
      name: called, status, startedOn, finishedOn,
      // Left alone, it stays as it was typed, with or without GST.
      ...(project && amount === was ? {} : { budget: amount, budgetInclGst: true }),
    };
    try {
      onSaved(project ? await renovations.update(project.id, answers) : await renovations.create({ ...answers, propertyId }));
    } catch (err) {
      setProblem(err instanceof Error ? err.message : "Couldn't save that. Try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Sheet
      visible={visible}
      title={project ? 'Edit the details' : 'Add a renovation'}
      onClose={onClose}
      footer={<PrimaryButton label="Save" busy={busy} onPress={save} />}
    >
      {problem ? <Text style={styles.problem} accessibilityRole="alert">{problem}</Text> : null}
      <FieldBox label="Name" value={name} onChange={setName} maxLength={80} />
      <FieldBox label="Budget, including GST" optional value={budget} onChange={setBudget} keyboardType="decimal-pad" />
      <Segmented options={STAGES} value={status} onChange={setStatus} accessibilityLabel="Stage" />
      {status === 'planned' ? null : (
        <DateField label="Started" labelStyle={styles.date} value={started} onChangeValue={setStarted} />
      )}
      {status === 'done' ? (
        <DateField label="Finished" labelStyle={styles.date} value={finished} onChangeValue={setFinished} />
      ) : null}
    </Sheet>
  );
}

const styles = StyleSheet.create({
  problem: { fontSize: Typography.subhead, lineHeight: 20, color: Colors.danger },
  date: {
    fontSize: 14, fontWeight: Typography.semibold, color: Colors.textPrimary, textTransform: 'none', letterSpacing: 0,
  },
});
