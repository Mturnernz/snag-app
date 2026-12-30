import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { thingHeadline, type HouseRoom } from '@snag/supabase-queries';
import { Text } from '@snag/app-core/components/Text';
import { Colors, MIN_TOUCH_TARGET, Typography } from '@snag/app-core/constants/theme';

import { finishesOf, finishOf } from '../lib/finishes';
import { countItems, countRoom, itemLine, papersInRoom, papersNotUnder, type Picture } from '../lib/record';
import { DOCUMENT_KIND_LABELS, type HouseDocument, type Thing } from '../types';
import { ItemPapers } from './DocumentRow';
import PictureView from './PictureView';
import { LinkButton } from './RecordParts';

/** A room page's own headings, in its order (`RoomRecords`). */
const SORTS: { title: string; kinds: Thing['kind'][] }[] = [
  { title: 'Appliances', kinds: ['appliance'] },
  { title: 'Finishes', kinds: ['finish', 'tile'] },
  { title: 'Fittings', kinds: ['fitting'] },
  { title: 'Consumables', kinds: ['consumable'] },
  { title: 'Other items', kinds: ['fabric', 'contact'] },
];

export interface ListedRoom extends HouseRoom { key: string }

/**
 * The rooms as words: each room, and under it its appliances, its finishes, its
 * fittings and its documents, each under a heading of its own. A document about an
 * item listed here is under that item instead. The same rooms, in the cards' order.
 *
 * **Every room is a direct child of the one outer view**, because the animation
 * between the two views unfolds them one at a time (`turnRooms.web.ts`).
 */
export default function RoomList({
  rooms, items, documents, pictures, urls, onOpenRoom, onOpenThing, onOpenDocument, onAddRoom, spot,
}: {
  rooms: ListedRoom[];
  /** The home's items, for a paint that takes the colour it was given in another room. */
  items: Thing[];
  /** The home's documents: each room lists its own. */
  documents: HouseDocument[];
  pictures: Map<string, Picture>;
  urls: Record<string, string>;
  onOpenRoom: (room: ListedRoom) => void;
  onOpenThing: (thing: Thing) => void;
  onOpenDocument: (document: HouseDocument) => void;
  onAddRoom: () => void;
  /** Hands each room's view, and its picture's, to whoever measures them. */
  spot: (key: string, part: 'whole' | 'picture') => (view: View | null) => void;
}) {
  const finishes = finishesOf(items);
  return (
    <>
      {rooms.map((room, i) => {
        const picture = pictures.get(room.name)!;
        const papers = papersInRoom(documents, room.name);
        const rest = papersNotUnder(room.recorded, papers);
        return (
          <View key={room.key} ref={spot(room.key, 'whole')} style={[styles.room, i > 0 && styles.line]}>
            <Pressable
              onPress={() => onOpenRoom(room)}
              style={styles.head}
              accessibilityRole="button"
              accessibilityLabel={`${room.name}, ${countRoom(room.recorded.length, papers.length).toLowerCase()}`}
            >
              <View ref={spot(room.key, 'picture')}>
                <PictureView picture={picture} url={urls[picture.path ?? '']} style={styles.thumb} />
              </View>
              <Text style={styles.name} numberOfLines={2}>{room.name}</Text>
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
                    const colour = thing.kind === 'finish' ? finishOf(finishes, thing.id)?.colour : null;
                    return (
                      <View key={thing.id}>
                        <Pressable
                          onPress={() => onOpenThing(thing)}
                          style={styles.item}
                          accessibilityRole="button"
                          accessibilityLabel={[name, detail].filter(Boolean).join(', ')}
                        >
                          <View style={styles.itemHead}>
                            <Text style={styles.itemName} numberOfLines={2}>{name}</Text>
                            {colour ? <View style={[styles.paint, { backgroundColor: colour }]} /> : null}
                          </View>
                          {detail ? <Text style={styles.detail} numberOfLines={2}>{detail}</Text> : null}
                        </Pressable>
                        <ItemPapers thing={thing} documents={documents} onOpen={onOpenDocument} />
                      </View>
                    );
                  })}
                </View>
              );
            })}
            {rest.length > 0 ? (
              <View style={styles.sort}>
                <Text style={styles.sortTitle}>Documents</Text>
                {rest.map((document) => (
                  <Pressable
                    key={document.id}
                    onPress={() => onOpenDocument(document)}
                    style={styles.item}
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
        );
      })}
      <View style={[styles.add, rooms.length > 0 && styles.line]}>
        <LinkButton label="Add a room" onPress={onAddRoom} />
      </View>
    </>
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
  name: {
    flex: 1, minWidth: 0, fontSize: 21, lineHeight: 26, fontWeight: Typography.bold, color: Colors.textPrimary,
  },
  none: { marginLeft: INDENT, fontSize: 14, lineHeight: 19, color: Colors.textMuted },
  sort: { marginLeft: INDENT, marginRight: 52, marginTop: 8 },
  sortTitle: { fontSize: 14, lineHeight: 19, fontWeight: Typography.semibold, color: Colors.primary },
  item: { minHeight: MIN_TOUCH_TARGET, justifyContent: 'center', paddingVertical: 5 },
  itemHead: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  itemName: { flexShrink: 1, minWidth: 0, fontSize: 16, lineHeight: 21, fontWeight: Typography.medium, color: Colors.textPrimary },
  paint: { width: 15, height: 15, borderRadius: 8, borderWidth: 1, borderColor: 'rgba(23, 25, 27, 0.2)' },
  detail: { fontSize: 14, lineHeight: 19, color: Colors.textMuted },
  add: { paddingTop: 8 },
});
