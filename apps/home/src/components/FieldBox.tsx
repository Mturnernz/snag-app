import React from 'react';
import { StyleSheet, View } from 'react-native';

import { Text, TextInput } from '@snag/app-core/components/Text';
import { Colors, Radius, Spacing, Typography } from '@snag/app-core/constants/theme';

/** A label over a box, as every sheet here asks for something. */
export default function FieldBox({ label, value, onChange, ...rest }: {
  label: string; value: string; onChange: (next: string) => void;
  multiline?: boolean; keyboardType?: 'decimal-pad'; maxLength?: number; autoFocus?: boolean;
}) {
  return (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      <TextInput
        style={[styles.box, rest.multiline && styles.tall]}
        value={value}
        onChangeText={onChange}
        accessibilityLabel={label}
        {...rest}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  field: { gap: 6 },
  label: { fontSize: 14, lineHeight: 19, fontWeight: Typography.semibold, color: Colors.textPrimary },
  box: {
    minHeight: 52, borderRadius: Radius.input, backgroundColor: Colors.sunken, minWidth: 0,
    paddingHorizontal: 13, paddingVertical: Spacing.sm, fontSize: Typography.body, color: Colors.textPrimary,
  },
  tall: { height: 104, textAlignVertical: 'top' },
});
