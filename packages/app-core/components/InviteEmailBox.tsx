import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import Button from './Button';
import { TextButton } from './Grouped';
import { Text, TextInput } from './Text';
import { Colors, MIN_TOUCH_TARGET, Radius, Spacing, Typography, ROW_INSET } from '../constants/theme';

interface Props {
  placeName: string;
  /** Writes the invitation. Resolves false when it was refused, having said why itself. */
  onInvite: (address: string) => Promise<boolean>;
}

/**
 * Inviting an address, second to the link (`InviteLinkPanel`): one row until
 * somebody wants it. Used by the Household screen and by setup's *Bring someone
 * in*, so the two cannot word it differently.
 *
 * **Nothing is emailed and it says so.** Somebody who already uses Snag finds
 * the invitation on their You tab; anybody else finds it when they sign up.
 */
export default function InviteEmailBox({ placeName, onInvite }: Props) {
  const [open, setOpen] = useState(false);
  const [address, setAddress] = useState('');
  const [busy, setBusy] = useState(false);

  async function invite() {
    const to = address.trim();
    if (!to || busy) return;
    setBusy(true);
    try {
      if (await onInvite(to)) {
        setAddress('');
        setOpen(false);
      }
    } finally {
      setBusy(false);
    }
  }

  if (!open) {
    return (
      <TextButton
        label="Or invite an email address"
        accessibilityLabel={`Invite an email address to ${placeName}`}
        onPress={() => setOpen(true)}
      />
    );
  }

  return (
    <View style={styles.wrap}>
      <TextInput
        style={styles.input}
        value={address}
        onChangeText={setAddress}
        placeholder="Their email address"
        placeholderTextColor={Colors.textMuted}
        autoCapitalize="none"
        autoCorrect={false}
        keyboardType="email-address"
        inputMode="email"
        autoFocus
        accessibilityLabel="Their email address"
      />
      <Text style={styles.hint}>
        Snag doesn't email them, so tell them yourself. The invitation waits on{' '}
        {ROW_INSET === 0 ? 'their Account page' : 'their You tab'}, or until they sign up with that address.
      </Text>
      <Button
        label="Invite them"
        variant="outline"
        onPress={invite}
        loading={busy}
        disabled={!address.trim() || busy}
        fullWidth
        icon="person-add-outline"
      />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { marginTop: Spacing.xs, gap: Spacing.sm, alignSelf: 'stretch' },
  input: {
    backgroundColor: Colors.well,
    borderRadius: Radius.input,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.md,
    fontSize: Typography.base,
    color: Colors.textPrimary,
    minHeight: MIN_TOUCH_TARGET,
  },
  hint: { fontSize: Typography.sm, color: Colors.textMuted, lineHeight: 19 },
});
