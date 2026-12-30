import React, { useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet } from 'react-native';

import Sheet from '@snag/app-core/components/Sheet';
import { Text } from '@snag/app-core/components/Text';
import { Colors, Typography } from '@snag/app-core/constants/theme';
import { useToast } from '@snag/app-core/hooks/useToast';
import { getDocumentInboxAddress, rotateDocumentInbox } from '@snag/app-core/lib/supabase';

import EmailAddressBox from './EmailAddressBox';
import { LinkButton } from './RecordParts';

/** The address documents are forwarded to. They arrive under *To sort*. */
export default function EmailDocumentsSheet({ visible, home, onClose }: {
  visible: boolean; home: { id: string; name: string }; onClose: () => void;
}) {
  const { showToast } = useToast();
  const [address, setAddress] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  useEffect(() => {
    if (!visible) return undefined;
    let current = true;
    setAddress(null);
    setProblem(null);
    getDocumentInboxAddress(home.id).then(
      (found) => { if (current) setAddress(found); },
      () => { if (current) setProblem("Couldn't get the address. Close this and try again."); },
    );
    return () => { current = false; };
  }, [visible, home.id]);

  async function change() {
    try {
      setAddress(await rotateDocumentInbox(home.id));
      showToast('Address changed. The old one no longer works.');
    } catch {
      setProblem("Couldn't change the address. Try again.");
    }
  }

  return (
    <Sheet visible={visible} title="Add documents by email" onClose={onClose}>
      <Text style={styles.words}>
        Forward a receipt, manual or warranty to this address. It is added to {home.name}, ready to check.
      </Text>
      {problem ? <Text style={styles.problem} accessibilityRole="alert">{problem}</Text> : null}
      {address ? (
        <EmailAddressBox address={address} />
      ) : problem ? null : <ActivityIndicator color={Colors.primary} />}
      <Text style={styles.hint}>
        Only emails from the people in {home.name} are accepted, sent from the address they sign in with.
      </Text>
      {address ? <LinkButton label="Change the address" onPress={change} /> : null}
    </Sheet>
  );
}

const styles = StyleSheet.create({
  words: { fontSize: 16, lineHeight: 22, color: Colors.textPrimary },
  hint: { fontSize: Typography.subhead, lineHeight: 20, color: Colors.textMuted },
  problem: { fontSize: Typography.subhead, lineHeight: 20, color: Colors.danger },
});
