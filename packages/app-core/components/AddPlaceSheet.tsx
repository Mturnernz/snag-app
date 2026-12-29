import React, { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import Sheet from './Sheet';
import { PrimaryButton, Segmented } from './Grouped';
import { Text, TextInput } from './Text';
import { Colors, MIN_TOUCH_TARGET, Radius, Spacing, Typography } from '../constants/theme';
import { createHousehold } from '../lib/supabase';
import { rememberHousehold } from '../lib/currentHome';
import { showAlert } from '../lib/alert';
import { PLACE_KINDS, PLACE_KIND_LABELS, type PlaceKind } from '../types';

interface Props {
  visible: boolean;
  onClose: () => void;
  /** Hands the new one to App.tsx for its own setup run (`setUpNewHome`). */
  onAdded: (householdId: string, kind: PlaceKind) => Promise<void>;
  /** Opened from a door that already said which, so it is not asked again. */
  only?: PlaceKind;
}

const NAME_LABEL: Record<PlaceKind, string> = {
  home: 'What do you call it?',
  vehicle: 'What do you call it, or its plate',
  boat: 'What is it called?',
};

/**
 * Another home, a vehicle or a boat, **on this person's account** and never
 * inside the home they already have.
 *
 * Each is a household of its own, owned by whoever adds it and seen by nobody
 * else until they are invited. *Add another home* used to be a row on the main
 * home's own page, which read as adding it to that home and its people; it is
 * on the You tab now, with everything else that is the account's.
 *
 * Then it gets the setup run a new house gets: its areas, then *Bring someone
 * in*, which is where the people are suggested. It is remembered first, so the
 * app opens on it at the end.
 */
export default function AddPlaceSheet({ visible, onClose, onAdded, only }: Props) {
  const [kind, setKind] = useState<PlaceKind>('home');
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!visible) return;
    setKind(only ?? 'home');
    setName('');
  }, [visible, only]);

  async function add() {
    const called = name.trim();
    if (!called || busy) return;
    setBusy(true);
    try {
      const made = await createHousehold(called, called, kind);
      await rememberHousehold(made.id);
      onClose();
      await onAdded(made.id, kind);
    } catch (err: any) {
      showAlert(`Couldn't add that ${kind}`, err?.message ?? 'Please try again.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <Sheet
      visible={visible}
      title="Add to your account"
      onClose={onClose}
      footer={<PrimaryButton label="Add it" onPress={add} disabled={!name.trim()} busy={busy} />}
    >
      {only ? null : <Segmented
        options={PLACE_KINDS.map((value) => ({ value, label: PLACE_KIND_LABELS[value] }))}
        value={kind}
        onChange={setKind}
        accessibilityLabel="What are you adding"
      />}
      <View style={styles.field}>
        <Text style={styles.label}>{NAME_LABEL[kind]}</Text>
        <TextInput
          style={styles.box}
          value={name}
          onChangeText={setName}
          onSubmitEditing={add}
          maxLength={80}
          autoCapitalize="words"
          returnKeyType="done"
          accessibilityLabel="Its name"
        />
      </View>
      <Text style={styles.hint}>It has its own list and its own people. Only you see it until you invite somebody.</Text>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  field: { gap: Spacing.xs },
  label: { fontSize: Typography.footnote, fontWeight: Typography.medium, color: Colors.textSecondary },
  box: {
    minHeight: MIN_TOUCH_TARGET,
    borderRadius: Radius.input,
    backgroundColor: Colors.surface,
    paddingHorizontal: Spacing.md,
    fontSize: Typography.body,
    color: Colors.textPrimary,
  },
  hint: { fontSize: Typography.sm, color: Colors.textMuted },
});
