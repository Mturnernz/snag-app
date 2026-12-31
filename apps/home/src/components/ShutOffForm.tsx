import React, { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { PrimaryButton } from '@snag/app-core/components/Grouped';
import Sheet from '@snag/app-core/components/Sheet';
import { Text } from '@snag/app-core/components/Text';
import { Colors, Typography } from '@snag/app-core/constants/theme';
import { createThing, updateThing } from '@snag/app-core/lib/supabase';

import { SHUT_OFFS } from '../lib/record';
import type { Thing } from '../types';
import { Chip } from './DocumentFields';
import FieldBox from './FieldBox';

const OTHER = 'Something else';

/** Where to turn one thing off, and how. */
export default function ShutOffForm({ visible, propertyId, shutOff, turnsOff = null, onClose, onSaved }: {
  visible: boolean;
  propertyId: string;
  shutOff: Thing | null;
  /** What a new one turns off, when that is already said. */
  turnsOff?: string | null;
  onClose: () => void;
  onSaved: (saved: Thing) => void;
}) {
  const [kind, setKind] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [where, setWhere] = useState('');
  const [how, setHow] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!visible) return;
    const now = shutOff?.name ?? turnsOff;
    setKind(now ? (SHUT_OFFS[now] ? now : OTHER) : null);
    setName(now && !SHUT_OFFS[now] ? now : '');
    setWhere(shutOff?.spec.where ?? '');
    setHow(shutOff?.notes ?? '');
    setProblem(null);
    setBusy(false);
  }, [visible, shutOff, turnsOff]);

  async function save() {
    if (busy) return;
    const called = kind === OTHER ? name.trim() : kind;
    if (!called) return setProblem(kind === OTHER ? 'Enter what it turns off.' : 'Choose what it turns off.');
    if (!where.trim()) return setProblem('Enter where it is.');
    setBusy(true);
    setProblem(null);
    try {
      const spec = { role: 'shutoff', where: where.trim() };
      onSaved(shutOff
        ? await updateThing(shutOff.id, { name: called, notes: how.trim() || null, spec })
        : await createThing({ propertyId, kind: 'fabric', name: called, notes: how.trim() || null, room: null, spec }));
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
      title={shutOff ? 'Edit this shut-off' : 'Add a shut-off'}
      onClose={onClose}
      footer={<PrimaryButton label="Save" busy={busy} onPress={save} />}
    >
      {problem ? <Text style={styles.problem} accessibilityRole="alert">{problem}</Text> : null}
      <Text style={styles.label}>What it turns off</Text>
      <View style={styles.chips}>
        {[...Object.keys(SHUT_OFFS), OTHER].map((one) => (
          <Chip key={one} label={one} on={kind === one} onPress={() => setKind(one)} />
        ))}
      </View>
      {kind === OTHER ? <FieldBox label="Name" value={name} onChange={setName} maxLength={60} /> : null}
      <FieldBox label="Where it is" value={where} onChange={setWhere} maxLength={200} />
      <FieldBox label="How to turn it off" value={how} onChange={setHow} maxLength={1000} multiline />
    </Sheet>
  );
}

const styles = StyleSheet.create({
  problem: { fontSize: Typography.subhead, lineHeight: 20, color: Colors.danger },
  label: { fontSize: 14, lineHeight: 19, fontWeight: Typography.semibold, color: Colors.textPrimary },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
});
