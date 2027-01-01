import React, { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { thingHeadline, type HouseRoom } from '@snag/supabase-queries';
import Icon from '@snag/app-core/components/Icon';
import { Text } from '@snag/app-core/components/Text';
import { Colors, MIN_TOUCH_TARGET, Typography } from '@snag/app-core/constants/theme';

import { finishesOf, finishOf } from '../lib/finishes';
import { countJobs } from '../lib/jobs';
import { countItems, countPapers, countRoom, itemLine, itemPicture, papersInRoom, papersNotUnder, type Picture } from '../lib/record';
import { DOCUMENT_KIND_LABELS, type HouseDocument, type Thing } from '../types';
import { ItemPapers } from './DocumentRow';
import PictureView, { FinishDot } from './PictureView';
import { LinkButton } from './RecordParts';

/** A room page's own headings, in its order (`RoomRecords`). */
const SORTS: { title: string; kinds: Thing['kind'][] }[] = [
  { title: 'Appliances', kinds: ['appliance'] },
  { title: 'Finishes', kinds: ['finish', 'tile'] },
  { title: 'Fittings', kinds: ['fitting'] },
  { title: 'Other items', kinds: ['fabric', 'contact', 'consumable'] },
];

export interface ListedRoom extends HouseRoom { key: string }

/**
 * The rooms as words: each room, and under it its appliances, its finishes, its
 * fittings and its documents, each under a heading of its own. A document about an
 * item listed here is under that item instead. The same rooms, in the cards' order.
 *
 * **Documents start closed, with how many there are** at the end of the item's row,
 * or of the room's own heading. Each opens alone, and nothing remembers it.
 *
 * **An item is always its drawing here, never its photo** (the owner's decision): a
 * label photographed close up says nothing this small. A finish is always a circle.
 *
 * **Every room is a direct child of the one outer view**, because the animation
 * between the two views unfolds them one at a time (`turnRooms.web.ts`).
 */
export default function RoomList({
  rooms, items, documents, pictures, jobsIn, urls, onOpenRoom, onOpenThing, onOpenDocument, onAddRoom, spot,
}: {
  rooms: ListedRoom[];
  /** The home's items, for a paint that takes the colour it was given in another room. */
  items: Thing[];
  /** The home's documents: each room lists its own. */
  documents: HouseDocument[];
  pictures: Map<string, Picture>;
  /** How many jobs a room has, said under its name. */
  jobsIn: (room: string) => number;
  urls: Record<string, string>;
  onOpenRoom: (room: ListedRoom) => void;
  onOpenThing: (thing: Thing) => void;
  onOpenDocument: (document: HouseDocument) => void;
  onAddRoom: () => void;
  /** Hands each room's view, and its picture's, to whoever measures them. */
  spot: (key: string, part: 'whole' | 'picture') => (view: View | null) => void;
}) {
  const finishes = finishesOf(items);
  const [opened, setOpened] = useState<ReadonlySet<string>>(new Set());
  const toggle = (key: string) => setOpened((was) => {
    const now = new Set(was);
    if (!now.delete(key)) now.add(key);
    return now;
  });
  return (
    <>
      {rooms.map((room, i) => {
        const picture = pictures.get(room.name)!;
        const papers = papersInRoom(documents, room.name);
        const jobs = jobsIn(room.name);
        const rest = papersNotUnder(room.recorded, papers);
        return (
          <View key={room.key} ref={spot(room.key, 'whole')} style={[styles.room, i > 0 && styles.line]}>
            <Pressable
              onPress={() => onOpenRoom(room)}
              style={styles.head}
              accessibilityRole="button"
              accessibilityLabel={[
                room.name, countRoom(room.recorded.length, papers.length).toLowerCase(), jobs > 0 ? countJobs(jobs) : null,
              ].filter(Boolean).join(', ')}
            >
              <View ref={spot(room.key, 'picture')}>
                <PictureView picture={picture} url={urls[picture.path ?? '']} style={styles.thumb} />
              </View>
              <View style={styles.names}>
                <Text style={styles.name} numberOfLines={2}>{room.name}</Text>
                {jobs > 0 ? <Text style={styles.jobs}>{countJobs(jobs)}</Text> : null}
              </View>
            </Pressable>
            {room.recorded.length + papers.length === 0 ? <Text style={styles.none}>{countItems(0)}</Text> : null}
            {SORTS.map(({ title, kinds }) => {
              const some = kinds.flatMap((kind) => room.recorded.filter((thing) => thing.kind === kind));
              return some.length === 0 ? null : (
                <View key={title} style={styles.sort}>
                  <Text style={styles.sortTitle}>{title}</Text>
                  {some.map((thing) => {
                    const name = thingHeadline(thing);
                    const detail = thing.name ? itemLine(thing, true) : '';
                    const icon = itemPicture(thing);
                    return (
                      <View key={thing.id}>
                        <View style={[styles.row, styles.itemRow]}>
                          <Pressable
                            onPress={() => onOpenThing(thing)}
                            style={styles.item}
                            accessibilityRole="button"
                            accessibilityLabel={[name, detail].filter(Boolean).join(', ')}
                          >
                            <View style={styles.mark}>
                              {icon.finish ? (
                                <FinishDot colour={finishOf(finishes, thing.id)?.colour ?? null} />
                              ) : (
                                <PictureView picture={{ ...icon, path: null }} iconSize={20} close style={styles.icon} />
                              )}
                            </View>
                            <View style={styles.words}>
                              <Text style={styles.itemName} numberOfLines={2}>{name}</Text>
                              {detail ? <Text style={styles.detail} numberOfLines={2}>{detail}</Text> : null}
                            </View>
                          </Pressable>
                          <PapersToggle
                            count={countPapers(thing, documents)}
                            of={name}
                            open={opened.has(thing.id)}
                            onPress={() => toggle(thing.id)}
                          />
                        </View>
                        {opened.has(thing.id) ? (
                          <ItemPapers thing={thing} documents={documents} onOpen={onOpenDocument} style={styles.joined} />
                        ) : null}
                      </View>
                    );
                  })}
                </View>
              );
            })}
            {rest.length > 0 ? (
              <View style={styles.sort}>
                <View style={styles.row}>
                  <Text style={[styles.sortTitle, styles.grow]}>Documents</Text>
                  <PapersToggle
                    count={rest.length}
                    of={room.name}
                    open={opened.has(room.key)}
                    onPress={() => toggle(room.key)}
                  />
                </View>
                {opened.has(room.key) ? (
                  <View style={[styles.papers, styles.joined]}>
                    {rest.map((document) => (
                      <Pressable
                        key={document.id}
                        onPress={() => onOpenDocument(document)}
                        style={styles.document}
                        accessibilityRole="button"
                        accessibilityLabel={`${document.name}, ${DOCUMENT_KIND_LABELS[document.kind]}`}
                      >
                        <Text style={styles.itemName} numberOfLines={2}>{document.name}</Text>
                        <Text style={styles.detail} numberOfLines={1}>{DOCUMENT_KIND_LABELS[document.kind]}</Text>
                      </Pressable>
                    ))}
                  </View>
                ) : null}
              </View>
            ) : null}
          </View>
        );
      })}
      <View style={[styles.add, rooms.length > 0 && styles.line]}>
        <LinkButton label="Add a room" onPress={onAddRoom} />
      </View>
    </>
  );
}

/** How many documents there are, and the + or - that shows them. Draws nothing when there are none. */
function PapersToggle({ count, of, open, onPress }: {
  count: number; of: string; open: boolean; onPress: () => void;
}) {
  if (count === 0) return null;
  return (
    <Pressable
      onPress={onPress}
      style={styles.toggle}
      accessibilityRole="button"
      accessibilityLabel={`${count === 1 ? '1 document' : `${count} documents`} for ${of}`}
      aria-expanded={open}
    >
      <Icon name="document" size={16} color={Colors.textMuted} />
      <Text style={styles.count}>{count}</Text>
      <View style={styles.sign}>
        <View style={styles.across} />
        {open ? null : <View style={styles.down} />}
      </View>
    </Pressable>
  );
}

const THUMB = 48;
/** The words start past the picture, and stop short of the round button at the side. */
const INDENT = THUMB + 12;

const styles = StyleSheet.create({
  room: { paddingVertical: 14 },
  line: { borderTopWidth: 1, borderTopColor: Colors.hairline },
  head: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: MIN_TOUCH_TARGET, marginRight: 52 },
  thumb: { width: THUMB, height: THUMB, borderRadius: 12 },
  names: { flex: 1, minWidth: 0 },
  jobs: { fontSize: 14, lineHeight: 19, fontWeight: Typography.semibold, color: Colors.primary },
  name: {
    fontSize: 21, lineHeight: 26, fontWeight: Typography.bold, color: Colors.textPrimary,
  },
  none: { marginLeft: INDENT, fontSize: 14, lineHeight: 19, color: Colors.textMuted },
  sort: { marginLeft: INDENT, marginRight: 52, marginTop: 8 },
  sortTitle: { fontSize: 14, lineHeight: 19, fontWeight: Typography.semibold, color: Colors.primary },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  grow: { flex: 1 },
  toggle: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', gap: 4,
    minWidth: MIN_TOUCH_TARGET, minHeight: MIN_TOUCH_TARGET,
  },
  count: { fontSize: 14, lineHeight: 19, fontWeight: Typography.medium, color: Colors.textMuted },
  sign: {
    width: 24, height: 24, marginLeft: 2, borderRadius: 12, borderWidth: 1, borderColor: '#7C868A',
    alignItems: 'center', justifyContent: 'center',
  },
  across: { position: 'absolute', width: 10, height: 2, borderRadius: 1, backgroundColor: Colors.textPrimary },
  down: { position: 'absolute', width: 2, height: 10, borderRadius: 1, backgroundColor: Colors.textPrimary },
  // The line from the item down past its documents, which says they are its own.
  papers: { borderLeftWidth: 1, paddingLeft: 12, marginBottom: 6 },
  document: { minHeight: MIN_TOUCH_TARGET, justifyContent: 'center', paddingVertical: 5 },
  joined: { borderLeftColor: '#A9B2B5' },
  // Each item's icon stands under the room's picture, so no words move across for it.
  itemRow: { marginLeft: -INDENT },
  item: {
    flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: INDENT - THUMB,
    minHeight: MIN_TOUCH_TARGET, paddingVertical: 5,
  },
  mark: { width: THUMB, alignItems: 'center' },
  icon: { width: 36, height: 36, borderRadius: 9 },
  words: { flex: 1, minWidth: 0 },
  itemName: { fontSize: 16, lineHeight: 21, fontWeight: Typography.medium, color: Colors.textPrimary },
  detail: { fontSize: 14, lineHeight: 19, color: Colors.textMuted },
  add: { paddingTop: 8 },
});
