import React, { useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';

import Sheet from '@snag/app-core/components/Sheet';
import { Text } from '@snag/app-core/components/Text';
import { Colors, Fonts, Typography } from '@snag/app-core/constants/theme';
import { useToast } from '@snag/app-core/hooks/useToast';
import { copyToClipboard } from '@snag/app-core/lib/clipboard';
import { getDocumentInboxAddress, rotateDocumentInbox } from '@snag/app-core/lib/supabase';

import { LinkButton, SolidButton } from './RecordParts';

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
        Forward a receipt, manual or warranty to this address. It is added to {home.name}, under To sort.
      </Text>
      {problem ? <Text style={styles.problem} accessibilityRole="alert">{problem}</Text> : null}
      {address ? (
        <View style={styles.code}>
          <Text style={styles.address} selectable>{address}</Text>
          <SolidButton
            label="Copy"
            accessibilityLabel="Copy the address"
            onPress={async () => showToast((await copyToClipboard(address)) ? 'Copied' : "Couldn't copy that")}
          />
        </View>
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
  code: { gap: 12, borderRadius: 18, padding: 16, backgroundColor: Colors.primaryLight },
  address: { fontFamily: Fonts.mono, fontSize: 16, lineHeight: 22, fontWeight: Typography.semibold, color: Colors.textPrimary },
});
