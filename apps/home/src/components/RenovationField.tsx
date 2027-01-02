import React, { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Text } from '@snag/app-core/components/Text';
import { Colors, Spacing, Typography } from '@snag/app-core/constants/theme';
import { renovations } from '@snag/integrations';

import type { Project } from '../types';
import { Chip } from './DocumentFields';
import { chipWrap, LinkButton, RecordRow } from './RecordParts';

export interface RenovationAnswer {
  projectId: string | null;
  /** Only for an invoice being put on one now. */
  paid: boolean;
}
export const NO_RENOVATION: RenovationAnswer = { projectId: null, paid: false };

/**
 * Which renovation a document is for. Absent at a home with none. An invoice put
 * on one counts in its total, so it asks whether that has been paid.
 */
export default function RenovationField({ propertyId, value, was = null, onChange, invoice, cost }: {
  propertyId: string;
  value: RenovationAnswer;
  /** The one it is on already, whose invoice already says whether it is paid. */
  was?: string | null;
  onChange: (next: RenovationAnswer) => void;
  invoice: boolean;
  /** As typed. Without one there is nothing to count. */
  cost: string;
}) {
  const [all, setAll] = useState<Pick<Project, 'id' | 'name' | 'status'>[]>([]);
  const [finished, setFinished] = useState(false);
  useEffect(() => {
    let live = true;
    // Never fatal: the document saves without it.
    renovations.names(propertyId).then((rows) => { if (live) setAll(rows); }, () => {});
    return () => { live = false; };
  }, [propertyId]);

  if (all.length === 0) return null;
  const shown = all.filter((one) => finished || one.status !== 'done' || one.id === value.projectId);
  const counts = invoice && !!value.projectId;
  return (
    <View style={styles.field}>
      <Text style={styles.label}>Renovation</Text>
      <View style={chipWrap}>
        {shown.map((one) => (
          <Chip
            key={one.id}
            label={one.name}
            on={one.id === value.projectId}
            onPress={() => onChange({ ...value, projectId: one.id === value.projectId ? null : one.id })}
          />
        ))}
      </View>
      {shown.length < all.length ? (
        <LinkButton label="Show finished renovations" onPress={() => setFinished(true)} />
      ) : null}
      {counts && !cost.trim() ? (
        <Text style={styles.hint}>Enter the cost to count this invoice in the renovation.</Text>
      ) : counts && value.projectId !== was ? (
        <RecordRow title="Already paid" selected={value.paid} onPress={() => onChange({ ...value, paid: !value.paid })} />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  field: { gap: Spacing.xs },
  label: { fontSize: 14, lineHeight: 19, fontWeight: Typography.semibold, color: Colors.textPrimary },
  hint: { fontSize: 14, lineHeight: 19, color: Colors.textMuted, marginTop: 4 },
});
