import React, { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { endsOnLabel, thingHeadline } from '@snag/supabase-queries';
import DateField from '@snag/app-core/components/DateField';
import LinkAssetsSheet from '@snag/app-core/components/LinkAssetsSheet';
import { Text, TextInput } from '@snag/app-core/components/Text';
import { Colors, MIN_TOUCH_TARGET, Radius, Spacing, Typography } from '@snag/app-core/constants/theme';

import { boxesFor, type DocumentDraft, type DocumentFor } from '../lib/documentForm';
import { DOCUMENT_KIND_LABELS, DOCUMENT_KINDS, type Location, type Thing } from '../types';

/** The app's one chip: a sunken well, ink when chosen, in a 48pt target. */
export function Chip({ label, on, onPress, accessibilityLabel }: {
  label: string; on: boolean; onPress: () => void; accessibilityLabel?: string;
}) {
  return (
    <Pressable
      onPress={onPress}
      style={styles.chipTap}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ selected: on }}
    >
      <View style={[styles.chip, on && styles.chipOn]}>
        <Text style={[styles.chipLabel, on && styles.chipLabelOn]} numberOfLines={1}>{label}</Text>
      </View>
    </Pressable>
  );
}

function Box({ label, value, onChange, ...rest }: {
  label: string; value: string; onChange: (next: string) => void;
  multiline?: boolean; keyboardType?: 'decimal-pad'; maxLength?: number; autoFocus?: boolean;
}) {
  return (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      <TextInput
        {...rest}
        style={[styles.box, rest.multiline && styles.tall]}
        value={value}
        onChangeText={onChange}
        accessibilityLabel={label}
      />
    </View>
  );
}

/** What a document says: the same boxes when it is added and when it is edited. */
export function DocumentFields({ draft, onChange, focusNote = false }: {
  draft: DocumentDraft;
  onChange: (next: DocumentDraft) => void;
  focusNote?: boolean;
}) {
  const set = (key: keyof DocumentDraft) => (value: string) => onChange({ ...draft, [key]: value });
  const show = boxesFor(draft);
  return (
    <>
      {/* A note was written as one, and a file is never one. */}
      {draft.kind === 'note' ? null : (
        <View style={styles.field}>
          <Text style={styles.label}>Type</Text>
          <View style={styles.chips}>
            {DOCUMENT_KINDS.filter((kind) => kind !== 'note').map((kind) => (
              <Chip
                key={kind}
                label={DOCUMENT_KIND_LABELS[kind]}
                on={draft.kind === kind}
                onPress={() => onChange({ ...draft, kind })}
              />
            ))}
          </View>
        </View>
      )}
      <Box label="Name" value={draft.name} onChange={set('name')} maxLength={120} />
      {show.fromName ? <Box label="From" value={draft.fromName} onChange={set('fromName')} maxLength={120} /> : null}
      {show.dated ? <DateField label="Date" labelStyle={styles.dateLabel} value={draft.dated} onChangeValue={set('dated')} /> : null}
      {show.amount ? (
        <Box label="Amount paid" value={draft.amount} onChange={set('amount')} keyboardType="decimal-pad" />
      ) : null}
      {show.endsOn ? (
        <DateField
          label={endsOnLabel(draft.kind ?? 'other')}
          labelStyle={styles.dateLabel}
          value={draft.endsOn}
          onChangeValue={set('endsOn')}
        />
      ) : null}
      <Box label="Notes" value={draft.notes} onChange={set('notes')} multiline autoFocus={focusNote} />
    </>
  );
}

/**
 * What a document is for: some items, the whole house, or nothing yet.
 *
 * Whole house and items are one answer, so choosing one lets go of the other.
 */
export function DocumentForField({ value, onChange, things, locations, note }: {
  value: DocumentFor;
  onChange: (next: DocumentFor) => void;
  things: Thing[];
  locations: Location[];
  /** Why something is already chosen. */
  note?: string | null;
}) {
  const [choosing, setChoosing] = useState(false);
  const chosen = things.filter((t) => value.thingIds.includes(t.id));
  return (
    <View style={styles.field}>
      <Text style={styles.label}>For</Text>
      {note ? <Text style={styles.hint}>{note}</Text> : null}
      <View style={styles.chips}>
        <Chip
          label="Whole house"
          on={value.wholeHouse}
          onPress={() => onChange({ wholeHouse: !value.wholeHouse, thingIds: [] })}
        />
        {chosen.map((thing) => (
          <Chip
            key={thing.id}
            label={thingHeadline(thing)}
            accessibilityLabel={`Remove ${thingHeadline(thing)}`}
            on
            onPress={() => onChange({ ...value, thingIds: value.thingIds.filter((id) => id !== thing.id) })}
          />
        ))}
        {things.length > 0 ? (
          <Chip label="Choose items" on={false} onPress={() => setChoosing(true)} />
        ) : null}
      </View>
      <LinkAssetsSheet
        visible={choosing}
        things={things}
        linkedIds={value.thingIds}
        room={null}
        locations={locations}
        onSave={(thingIds) => {
          setChoosing(false);
          onChange({ wholeHouse: thingIds.length > 0 ? false : value.wholeHouse, thingIds });
        }}
        onCancel={() => setChoosing(false)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  field: { gap: Spacing.xs },
  label: { fontSize: Typography.sm, fontWeight: Typography.semibold, color: Colors.textSecondary },
  dateLabel: {
    fontSize: Typography.sm, color: Colors.textSecondary, textTransform: 'none', letterSpacing: 0,
  },
  hint: { fontSize: Typography.subhead, color: Colors.textMuted },
  box: {
    minHeight: MIN_TOUCH_TARGET, borderRadius: Radius.input, backgroundColor: Colors.sunken,
    paddingHorizontal: Spacing.md, paddingVertical: Spacing.sm,
    fontSize: Typography.body, color: Colors.textPrimary, minWidth: 0,
  },
  tall: { height: 96, textAlignVertical: 'top' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', columnGap: Spacing.sm },
  chipTap: { minHeight: MIN_TOUCH_TARGET, justifyContent: 'center', maxWidth: '100%' },
  chip: {
    minHeight: 34, justifyContent: 'center', borderRadius: 17, paddingHorizontal: Spacing.md,
    backgroundColor: Colors.sunken,
  },
  chipOn: { backgroundColor: Colors.textPrimary },
  chipLabel: { fontSize: Typography.subhead, color: Colors.textSecondary },
  chipLabelOn: { color: Colors.background },
});
