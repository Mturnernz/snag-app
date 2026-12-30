import React from 'react';
import { StyleSheet, View } from 'react-native';

import { Text } from '@snag/app-core/components/Text';
import { Colors, Fonts, Typography } from '@snag/app-core/constants/theme';
import { useToast } from '@snag/app-core/hooks/useToast';
import { copyToClipboard } from '@snag/app-core/lib/clipboard';

import { SolidButton } from './RecordParts';

/** The address a home's papers are sent to, with *Copy*. */
export default function EmailAddressBox({ address }: { address: string }) {
  const { showToast } = useToast();
  return (
    <View style={styles.box}>
      <Text style={styles.address} selectable>{address}</Text>
      <SolidButton
        label="Copy"
        accessibilityLabel="Copy the address"
        onPress={async () => showToast((await copyToClipboard(address)) ? 'Copied' : "Couldn't copy that")}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  box: { gap: 12, borderRadius: 18, padding: 16, backgroundColor: Colors.primaryLight },
  address: { fontFamily: Fonts.mono, fontSize: 16, lineHeight: 22, fontWeight: Typography.semibold, color: Colors.textPrimary },
});
