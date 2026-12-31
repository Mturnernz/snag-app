import React from 'react';
import { StyleSheet, View } from 'react-native';

import { Text, TextInput } from '@snag/app-core/components/Text';
import { Colors, Fonts, Radius, Spacing, Typography } from '@snag/app-core/constants/theme';

/** A label over a box, as every sheet here asks for something. */
export default function FieldBox({ label, value, onChange, optional = false, code = false, ...rest }: {
  label: string; value: string; onChange: (next: string) => void;
  /** Says *(optional)* after the label, which is not part of the box's name. */
  optional?: boolean;
  /** A model, a serial or a colour code: capitals, and never corrected. */
  code?: boolean;
  multiline?: boolean; keyboardType?: 'decimal-pad' | 'number-pad'; maxLength?: number; autoFocus?: boolean;
  accessibilityLabel?: string;
}) {
  return (
    <View style={styles.field}>
      <Text style={styles.label}>
        {label}{optional ? <Text style={styles.optional}> (optional)</Text> : null}
      </Text>
      <TextInput
        style={[styles.box, code && styles.code, rest.multiline && styles.tall]}
        value={value}
        onChangeText={onChange}
        accessibilityLabel={label}
        autoCorrect={code ? false : undefined}
        autoCapitalize={code ? 'characters' : undefined}
        {...rest}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  field: { gap: 6 },
  label: { fontSize: 14, lineHeight: 19, fontWeight: Typography.semibold, color: Colors.textPrimary },
  optional: { fontWeight: Typography.regular, color: Colors.textMuted },
  box: {
    minHeight: 52, borderRadius: Radius.input, backgroundColor: Colors.sunken, minWidth: 0,
    paddingHorizontal: 13, paddingVertical: Spacing.sm, fontSize: Typography.body, color: Colors.textPrimary,
  },
  code: { fontFamily: Fonts.mono },
  tall: { height: 104, textAlignVertical: 'top' },
});
