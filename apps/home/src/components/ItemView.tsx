import React from 'react';
import { StyleSheet, View } from 'react-native';

import {
  dayKey, describeCycle, formatExactDate, thingHeadline,
} from '@snag/supabase-queries';
import { Text } from '@snag/app-core/components/Text';
import { Colors, Fonts, Typography } from '@snag/app-core/constants/theme';

import {
  dayWords, itemPicture, roomPicture, roomTone, type HistoryEntry,
} from '../lib/record';
import { noteOf } from '../lib/notes';
import { dueNow } from '../lib/upkeep';
import type { HouseDocument, Snag, Thing } from '../types';
import HistoryStrip from './HistoryStrip';
import { iconPicture, LinkButton, OutlineButton, RecordRow, Section, SolidButton } from './RecordParts';

/** The panel somebody opens an item for: the maker, the model in large type, and Copy. */
export function CodePanel({ thing, words, onCopy }: {
  thing: Thing;
  words: { make: string; model: string };
  onCopy: (label: string, value: string) => void;
}) {
  const make = thing.make?.trim();
  const model = thing.model?.trim();
  if (!make && !model) return null;
  const tone = roomTone(thing.room);
  return (
    <View style={[styles.code, { backgroundColor: tone.panel }]}>
      <View style={styles.grow}>
        {model && make ? <Text style={styles.maker}>{make}</Text> : null}
        <Text style={styles.model} selectable>{model ?? make}</Text>
      </View>
      {model ? (
        <SolidButton
          label="Copy"
          colour={tone.action}
          onPress={() => onCopy(words.model, model)}
          accessibilityLabel={`Copy ${words.model.toLowerCase()}`}
        />
      ) : null}
    </View>
  );
}

/** Shown only when a service is within a week or past its date. */
export function ServicePanel({ job, tone, onDone }: { job: Snag; tone: string; onDone: () => void }) {
  const late = dayKey(job.dueAt!) < dayKey(new Date().toISOString());
  return (
    <View style={styles.service}>
      <Text style={styles.serviceTitle}>
        {`Service ${late ? 'was due' : 'due'} ${dayWords(job.dueAt!)}`}
      </Text>
      {job.repeatDays ? <Text style={styles.words}>Every {describeCycle(job.repeatDays)}</Text> : null}
      <View style={styles.serviceButton}>
        <SolidButton label="Mark as serviced" colour={tone} onPress={onDone} full />
      </View>
    </View>
  );
}

/** Everything under an item's name that is only read: each part shown when there is something in it. */
export default function ItemView({
  thing, things, vehicle, roomUrl, service, cover, history, labelFacts, onCopy, onRoom, onDocument, onNote, onCart,
}: {
  thing: Thing;
  /** The place's, for the room's picture. */
  things: Thing[];
  /** The boat, car or caravan it is a part of, shown where its room would be. */
  vehicle?: Thing | null;
  roomUrl?: string | null;
  service: Snag | null;
  cover: { endsOn: string; document: HouseDocument | null } | null;
  history: HistoryEntry[];
  labelFacts: { label: string; value: string; copy?: boolean }[];
  onCopy: (label: string, value: string) => void;
  onRoom: () => void;
  onDocument: (documentId: string) => void;
  onNote: () => void;
  /** Puts a part on Snag's shopping list; absent while that link is off. */
  onCart?: (item: string) => void;
}) {
  const days = service?.repeatDays ?? thing.serviceDays;
  const due = !!service && dueNow(service);
  const place = thing.room ?? 'Whole house';
  const note = noteOf(thing);
  return (
    <>
      <Section title={vehicle ? 'Part of' : 'Room'} first={!due && !!(thing.make || thing.model)}>
        <RecordRow
          picture={vehicle ? itemPicture(vehicle) : thing.room ? roomPicture(thing.room, things) : iconPicture('house')}
          url={roomUrl}
          title={vehicle ? thingHeadline(vehicle) : place}
          accessibilityLabel={`Open ${vehicle ? thingHeadline(vehicle) : place}`}
          onPress={onRoom}
        />
      </Section>
      {thing.consumables.length > 0 ? (
        <Section title={thing.consumables.length === 1 ? 'Part to rebuy' : 'Parts to rebuy'}>
          {thing.consumables.map((item, index) => (
            <RecordRow
              key={`${item}-${index}`}
              title={item}
              accessory={(
                <>
                  {onCart ? (
                    <OutlineButton
                      label="Add to list"
                      accessibilityLabel={`Add ${item} to the shopping list`}
                      onPress={() => onCart(item)}
                    />
                  ) : null}
                  <OutlineButton label="Copy" accessibilityLabel={`Copy ${item}`} onPress={() => onCopy('Part', item)} />
                </>
              )}
            />
          ))}
        </Section>
      ) : null}
      {cover ? (
        <Section title="Warranty">
          <RecordRow
            title={`Covered until ${formatExactDate(cover.endsOn)}`}
            detail={cover.document ? `Open ${cover.document.name}` : null}
            onPress={cover.document ? () => onDocument(cover.document!.id) : undefined}
          />
        </Section>
      ) : null}
      {days && !due ? (
        <Section title="Service">
          <Text style={styles.words}>
            {service?.dueAt
              ? `Next service ${dayWords(service.dueAt)}, every ${describeCycle(days)}.`
              : `Every ${describeCycle(days)}.`}
          </Text>
        </Section>
      ) : null}
      {labelFacts.length > 0 ? (
        <Section title={thing.kind === 'appliance' ? 'From the label' : 'Details'}>
          {labelFacts.map((fact) => (
            <View key={fact.label} style={styles.fact}>
              <Text style={[styles.words, styles.grow]}>
                {fact.label === 'Year made' ? `Made in ${fact.value}` : `${fact.label} ${fact.value}`}
              </Text>
              {fact.copy ? (
                <LinkButton
                  label="Copy"
                  accessibilityLabel={`Copy ${fact.label.toLowerCase()}`}
                  onPress={() => onCopy(fact.label, fact.value)}
                />
              ) : null}
            </View>
          ))}
        </Section>
      ) : null}
      {thing.kind === 'tile' && thing.notes?.trim() ? (
        <Section title="Where it went">
          <Text style={styles.words}>{thing.notes.trim()}</Text>
        </Section>
      ) : null}
      {note ? (
        <Section
          title="Note"
          action={<LinkButton label="Edit" accessibilityLabel="Edit note" onPress={onNote} />}
        >
          <Text style={styles.words} selectable>{note}</Text>
        </Section>
      ) : null}
      {history.length > 0 ? (
        <Section title="History">
          <HistoryStrip history={history} onDocument={onDocument} />
        </Section>
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  code: {
    flexDirection: 'row', alignItems: 'center', gap: 12, borderRadius: 18, padding: 16, marginTop: 18,
  },
  maker: { fontSize: 15, lineHeight: 20, color: Colors.textPrimary },
  model: {
    fontFamily: Fonts.mono, fontSize: 24, lineHeight: 30, fontWeight: Typography.bold, color: Colors.textPrimary,
  },
  service: { borderRadius: 18, padding: 16, marginTop: 14, backgroundColor: '#FBE59B' },
  serviceTitle: { fontSize: 19, lineHeight: 25, fontWeight: Typography.bold, color: Colors.textPrimary },
  serviceButton: { marginTop: 12 },
  words: { fontSize: 16, lineHeight: 23, color: Colors.textPrimary },
  fact: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 32 },
});
