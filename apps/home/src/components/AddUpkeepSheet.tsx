import React, { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { cycleDays, MAX_CYCLE_DAYS, parseLooseDate, type CycleUnit } from '@snag/supabase-queries';
import DateField from '@snag/app-core/components/DateField';
import { PrimaryButton, Segmented } from '@snag/app-core/components/Grouped';
import RoomPicker from '@snag/app-core/components/RoomPicker';
import Sheet from '@snag/app-core/components/Sheet';
import { Text, TextInput } from '@snag/app-core/components/Text';
import { Colors, MIN_TOUCH_TARGET, Radius, Spacing, Typography } from '@snag/app-core/constants/theme';
import type { Location } from '../types';

export interface NewUpkeep {
  description: string;
  room: string | null;
  repeatDays: number;
  dueAt: string;
}

interface Props {
  visible: boolean;
  locations: Location[];
  /** Resolves once it is kept. A rejection leaves the sheet open, with everything in it. */
  onAdd: (job: NewUpkeep) => Promise<void>;
  onCreateRoom?: (name: string) => Promise<boolean>;
  onClose: () => void;
}

const UNITS: { value: CycleUnit; label: string }[] = [
  { value: 'week', label: 'Weeks' },
  { value: 'month', label: 'Months' },
  { value: 'year', label: 'Years' },
];

/** Midnight here on that day, as the instant `due_at` stores. */
function startOfDay(day: string): string {
  return new Date(`${day}T00:00:00`).toISOString();
}

/**
 * Something new that comes round: what, where and how often.
 *
 * Nothing is written until *Add it*, and then once, with the date and the
 * repeat together. Setting them afterwards through `update_snag` would mark a
 * job due in six months as being done today.
 */
export default function AddUpkeepSheet({ visible, locations, onAdd, onCreateRoom, onClose }: Props) {
  const [what, setWhat] = useState('');
  const [room, setRoom] = useState<string | null>(null);
  const [count, setCount] = useState('6');
  const [unit, setUnit] = useState<CycleUnit>('month');
  const [first, setFirst] = useState('');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  useEffect(() => {
    if (!visible) return;
    setWhat('');
    setRoom(null);
    setCount('6');
    setUnit('month');
    setFirst('');
    setBusy(false);
    setProblem(null);
  }, [visible]);

  async function add() {
    if (busy) return;
    const description = what.trim();
    if (!description) return setProblem('Say what comes round');
    const n = Number(count);
    if (!/^\d+$/.test(count) || n < 1) return setProblem('Type how many');
    const repeatDays = cycleDays(n, unit);
    if (repeatDays > MAX_CYCLE_DAYS) return setProblem('Ten years is the longest');

    let dueAt: string;
    if (first.trim()) {
      const day = parseLooseDate(first.trim());
      if (!day) return setProblem('That date isn’t one the calendar has');
      dueAt = startOfDay(day);
    } else {
      const due = new Date();
      due.setHours(0, 0, 0, 0);
      due.setDate(due.getDate() + repeatDays);
      dueAt = due.toISOString();
    }

    setProblem(null);
    setBusy(true);
    try {
      await onAdd({ description, room, repeatDays, dueAt });
    } catch (err: unknown) {
      setProblem(err instanceof Error ? err.message : 'That didn’t save');
    } finally {
      setBusy(false);
    }
  }

  return (
    <Sheet
      visible={visible}
      title="Add upkeep"
      onClose={onClose}
      closeLabel="Cancel"
      footer={<PrimaryButton label="Add it" onPress={add} busy={busy} />}
    >
      <Text style={styles.label}>What comes round?</Text>
      <TextInput
        style={styles.box}
        value={what}
        onChangeText={setWhat}
        autoFocus
        maxLength={500}
        autoCapitalize="sentences"
        returnKeyType="done"
        accessibilityLabel="What comes round?"
      />

      <Text style={styles.label}>Which room?</Text>
      <RoomPicker locations={locations} value={room} onChange={setRoom} onCreate={onCreateRoom} />

      <Text style={styles.label}>How often?</Text>
      <View style={styles.everyLine}>
        <Text style={styles.every}>Every</Text>
        <TextInput
          style={styles.count}
          value={count}
          onChangeText={(text) => setCount(text.replace(/[^0-9]/g, ''))}
          keyboardType="number-pad"
          maxLength={4}
          selectTextOnFocus
          accessibilityLabel="How many"
        />
        <View style={styles.units}>
          <Segmented options={UNITS} value={unit} onChange={setUnit} accessibilityLabel="Unit" />
        </View>
      </View>

      <DateField
        label="First due"
        value={first}
        onChangeValue={setFirst}
        placeholder="One round from today"
        pickerTitle="When is it first due?"
      />

      {problem ? <Text style={styles.problem} accessibilityLiveRegion="polite">{problem}</Text> : null}
    </Sheet>
  );
}

const styles = StyleSheet.create({
  label: { fontSize: Typography.sm, fontWeight: Typography.semibold, color: Colors.textSecondary },
  box: {
    minWidth: 0,
    minHeight: MIN_TOUCH_TARGET,
    paddingHorizontal: Spacing.md,
    borderRadius: Radius.input,
    backgroundColor: Colors.sunken,
    fontSize: Typography.body,
    color: Colors.textPrimary,
  },
  everyLine: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md },
  every: { fontSize: Typography.body, color: Colors.textPrimary },
  count: {
    width: 64,
    minHeight: MIN_TOUCH_TARGET,
    borderRadius: Radius.input,
    backgroundColor: Colors.sunken,
    fontSize: Typography.body,
    color: Colors.textPrimary,
    textAlign: 'center',
    fontVariant: ['tabular-nums'],
  },
  units: { flex: 1, minWidth: 0 },
  problem: { fontSize: Typography.sm, color: Colors.danger },
});
