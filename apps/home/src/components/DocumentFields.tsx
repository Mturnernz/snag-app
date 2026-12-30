import React, { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { endsOnLabel, thingHeadline } from '@snag/supabase-queries';
import DateField from '@snag/app-core/components/DateField';
import LinkAssetsSheet from '@snag/app-core/components/LinkAssetsSheet';
import { Text } from '@snag/app-core/components/Text';
import { Colors, MIN_TOUCH_TARGET, Spacing, Typography } from '@snag/app-core/constants/theme';

import { boxesFor, type DocumentDraft, type DocumentFor } from '../lib/documentForm';
import { itemLine, itemPicture } from '../lib/record';
import { DOCUMENT_KIND_LABELS, DOCUMENT_KINDS, type Location, type Thing } from '../types';
import FieldBox from './FieldBox';
import { iconPicture, OutlineButton, RecordRow } from './RecordParts';

/** The app's one chip: a sunken well, ink when chosen, in a 48pt target. */
export function Chip({ label, on, onPress, accessibilityLabel }: {
  label: string; on: boolean; onPress: () => void; accessibilityLabel?: string;
}) {
  return (
    <Pressable
      onPress={onPress}
      style={[styles.chip, on && styles.chipOn]}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ selected: on }}
    >
      <Text style={[styles.chipLabel, on && styles.chipLabelOn]} numberOfLines={1}>{label}</Text>
    </Pressable>
  );
}

/** What a document says: the same boxes when it is added and when it is edited. */
export function DocumentFields({ draft, onChange, focusNote = false }: {
  draft: DocumentDraft;
  onChange: (next: DocumentDraft) => void;
  focusNote?: boolean;
}) {
  const set = (key: Exclude<keyof DocumentDraft, 'kind' | 'private'>) => (value: string) => onChange({ ...draft, [key]: value });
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
      <FieldBox label="Name" value={draft.name} onChange={set('name')} maxLength={120} />
      {show.fromName ? <FieldBox label="From" value={draft.fromName} onChange={set('fromName')} maxLength={120} /> : null}
      {show.dated ? <DateField label="Date" labelStyle={styles.dateLabel} value={draft.dated} onChangeValue={set('dated')} /> : null}
      {show.amount ? (
        <FieldBox label="Cost" value={draft.amount} onChange={set('amount')} keyboardType="decimal-pad" />
      ) : null}
      {show.endsOn ? (
        <DateField
          label={endsOnLabel(draft.kind ?? 'other')}
          labelStyle={styles.dateLabel}
          value={draft.endsOn}
          onChangeValue={set('endsOn')}
        />
      ) : null}
      <FieldBox label="Notes" value={draft.notes} onChange={set('notes')} multiline autoFocus={focusNote} />
      <RecordRow
        title="Private to us"
        detail="Left out when you share records"
        selected={draft.private}
        onPress={() => onChange({ ...draft, private: !draft.private })}
      />
    </>
  );
}

/**
 * What a document is for: some items, the whole house, or nothing yet.
 *
 * Whole house and items are one answer, so choosing one lets go of the other.
 */
export function DocumentForField({ value, onChange, things, locations, note, wholeHouseOffered = true }: {
  value: DocumentFor;
  onChange: (next: DocumentFor) => void;
  things: Thing[];
  locations: Location[];
  /** Why something is already chosen. */
  note?: string | null;
  /** False at a boat's or a car's own place, which has no house. */
  wholeHouseOffered?: boolean;
}) {
  const [choosing, setChoosing] = useState(false);
  const chosen = things.filter((t) => value.thingIds.includes(t.id));
  return (
    <View style={styles.field}>
      <Text style={styles.label}>For</Text>
      {value.wholeHouse ? (
        <RecordRow
          picture={iconPicture('house')}
          title="Whole house"
          detail={note}
          accessory={(
            <OutlineButton
              label="Remove"
              accessibilityLabel="Remove whole house"
              onPress={() => onChange({ wholeHouse: false, thingIds: [] })}
            />
          )}
        />
      ) : null}
      {chosen.map((thing) => (
        <RecordRow
          key={thing.id}
          picture={itemPicture(thing)}
          title={thingHeadline(thing)}
          detail={note ?? itemLine(thing)}
          accessory={(
            <OutlineButton
              label="Remove"
              accessibilityLabel={`Remove ${thingHeadline(thing)}`}
              onPress={() => onChange({ ...value, thingIds: value.thingIds.filter((id) => id !== thing.id) })}
            />
          )}
        />
      ))}
      <View style={styles.chips}>
        {things.length > 0 ? (
          <OutlineButton
            label={chosen.length > 0 ? 'Change items' : 'Choose an item'}
            onPress={() => setChoosing(true)}
          />
        ) : null}
        {value.wholeHouse || !wholeHouseOffered ? null : (
          <OutlineButton label="Whole house" onPress={() => onChange({ wholeHouse: true, thingIds: [] })} />
        )}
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
  label: { fontSize: 14, lineHeight: 19, fontWeight: Typography.semibold, color: Colors.textPrimary },
  dateLabel: {
    fontSize: 14, fontWeight: Typography.semibold, color: Colors.textPrimary, textTransform: 'none', letterSpacing: 0,
  },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    minHeight: MIN_TOUCH_TARGET, justifyContent: 'center', borderRadius: 12, paddingHorizontal: 15, maxWidth: '100%',
    borderWidth: 1, borderColor: '#6B7478',
  },
  chipOn: { backgroundColor: Colors.selected, borderColor: Colors.selected },
  chipLabel: { fontSize: 16, fontWeight: Typography.semibold, color: Colors.textPrimary },
  chipLabelOn: { color: Colors.onSelected },
});
