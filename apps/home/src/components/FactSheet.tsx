import React, { useEffect, useState } from 'react';
import { StyleSheet } from 'react-native';

import { PrimaryButton } from '@snag/app-core/components/Grouped';
import Sheet from '@snag/app-core/components/Sheet';
import { Text } from '@snag/app-core/components/Text';
import { Colors, Typography } from '@snag/app-core/constants/theme';
import { createThing, deleteThing, updateThing } from '@snag/app-core/lib/supabase';

import type { Thing } from '../types';
import FieldBox from './FieldBox';
import { LinkButton } from './RecordParts';

/** One fact about the house, or about a boat, car or caravan: a name and its detail. */
export default function FactSheet({ visible, propertyId, vehicleId, fact, onClose, onSaved }: {
  visible: boolean;
  propertyId: string;
  /** The vehicle it is about; absent for the house. */
  vehicleId?: string;
  /** The one being changed. */
  fact: Thing | null;
  onClose: () => void;
  onSaved: (words: string) => void;
}) {
  const [name, setName] = useState('');
  const [detail, setDetail] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!visible) return;
    setName(fact?.name ?? '');
    setDetail(fact?.notes ?? '');
    setProblem(null);
    setBusy(false);
  }, [visible, fact]);

  async function write(run: () => Promise<unknown>, words: string) {
    if (busy) return;
    setBusy(true);
    setProblem(null);
    try {
      await run();
      onSaved(words);
    } catch (err) {
      setProblem(err instanceof Error ? err.message : "Couldn't save that. Try again.");
    } finally {
      setBusy(false);
    }
  }

  function save() {
    const [a, b] = [name.trim(), detail.trim()];
    if (!a || !b) return setProblem(a ? 'Enter the detail.' : 'Enter a name.');
    return write(() => (fact
      ? updateThing(fact.id, { name: a, notes: b })
      : createThing({ propertyId, kind: 'fabric', name: a, notes: b, room: null, spec: { role: 'fact', ...(vehicleId ? { vehicle: vehicleId } : {}) } })), 'Saved');
  }

  return (
    <Sheet
      visible={visible}
      title={fact ? 'Edit this fact' : 'Add a fact'}
      onClose={onClose}
      footer={<PrimaryButton label="Save" busy={busy} onPress={save} />}
    >
      {problem ? <Text style={styles.problem} accessibilityRole="alert">{problem}</Text> : null}
      <FieldBox label="Name" value={name} onChange={setName} maxLength={80} autoFocus={!fact} />
      <FieldBox label="Detail" value={detail} onChange={setDetail} maxLength={500} />
      {fact ? (
        <LinkButton label="Delete" colour={Colors.danger} onPress={() => write(() => deleteThing(fact.id), 'Deleted')} />
      ) : null}
    </Sheet>
  );
}

const styles = StyleSheet.create({ problem: { fontSize: Typography.subhead, lineHeight: 20, color: Colors.danger } });
