import React from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';

import { thingDetailLine, thingHeadline } from '@snag/supabase-queries';
import { Text } from '@snag/app-core/components/Text';
import { Colors, Typography } from '@snag/app-core/constants/theme';

import { finishesOf, finishOf, isFinish, surfacesOf } from '../lib/finishes';
import { itemLine, itemPicture } from '../lib/record';
import type { HouseDocument, RootStackParamList, Thing } from '../types';
import { ItemPapers } from './DocumentRow';
import PictureView from './PictureView';
import { PAPERS_UNDER_ROW, RecordRow, Section } from './RecordParts';

const REST: { title: string; kinds: Thing['kind'][] }[] = [
  { title: 'Fittings', kinds: ['fitting'] },
  { title: 'Consumables', kinds: ['consumable'] },
  { title: 'Other items', kinds: ['fabric', 'contact'] },
];

/**
 * What a room holds, under a heading for each sort: appliances, then finishes,
 * then fittings. A heading over nothing is not drawn. An item's documents are
 * under it.
 *
 * `all` is the home's items, because a paint recorded here with no colour takes
 * the colour the same paint was given in another room.
 */
export default function RoomRecords({ items, all, documents, urls }: {
  items: Thing[]; all: Thing[]; documents: HouseDocument[]; urls: Record<string, string>;
}) {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const open = (thing: Thing) => navigation.navigate('ThingDetail', { thingId: thing.id });
  const openPaper = (document: HouseDocument) => navigation.navigate('DocumentDetail', { documentId: document.id });
  const finishes = items.filter(isFinish);
  const known = finishes.length > 0 ? finishesOf(all) : [];

  const rows = (title: string, kinds: Thing['kind'][]) => {
    const some = items.filter((thing) => kinds.includes(thing.kind));
    return some.length === 0 ? null : (
      <Section key={title} title={title}>
        {some.map((thing) => (
          <View key={thing.id}>
            <RecordRow
              picture={itemPicture(thing)}
              url={urls[thing.photoPaths[0] ?? '']}
              title={thingHeadline(thing)}
              detail={thing.name ? itemLine(thing, true) : null}
              onPress={() => open(thing)}
            />
            <ItemPapers thing={thing} documents={documents} onOpen={openPaper} style={PAPERS_UNDER_ROW} />
          </View>
        ))}
      </Section>
    );
  };

  return (
    <>
      {rows('Appliances', ['appliance'])}
      {finishes.length > 0 ? (
        <Section title="Finishes">
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            style={styles.strip}
            contentContainerStyle={styles.stripRow}
          >
            {finishes.map((thing) => {
              const colour = finishOf(known, thing.id)?.colour ?? null;
              // *Floor Tile* already says where it went.
              const name = thingHeadline(thing);
              const said = surfacesOf(thing);
              const where = [said === name ? '' : said, thingDetailLine(thing)].filter(Boolean).join(', ');
              const paint = thing.kind === 'finish';
              return (
                <View key={thing.id} style={styles.finish}>
                  <Pressable
                    onPress={() => open(thing)}
                    accessibilityRole="button"
                    accessibilityLabel={[name, where].filter(Boolean).join(', ')}
                  >
                    {/* No colour recorded is an outline, never a grey that could be one. */}
                    {paint ? (
                      <View style={[styles.swatch, colour ? { backgroundColor: colour } : styles.noColour]} />
                    ) : (
                      <PictureView
                        picture={itemPicture(thing)}
                        url={urls[thing.photoPaths[0] ?? '']}
                        iconSize={28}
                        style={styles.swatch}
                      />
                    )}
                    <Text style={styles.name} numberOfLines={2}>{name}</Text>
                    {where ? <Text style={styles.where} numberOfLines={2}>{where}</Text> : null}
                  </Pressable>
                  <ItemPapers thing={thing} documents={documents} onOpen={openPaper} style={styles.finishPapers} />
                </View>
              );
            })}
          </ScrollView>
        </Section>
      ) : null}
      {REST.map(({ title, kinds }) => rows(title, kinds))}
    </>
  );
}

const styles = StyleSheet.create({
  strip: { marginHorizontal: -20 },
  stripRow: { gap: 12, paddingHorizontal: 20, paddingTop: 4 },
  finish: { width: 146 },
  finishPapers: { borderLeftWidth: 0, paddingLeft: 0, marginTop: 4 },
  swatch: { height: 92, borderRadius: 15, borderWidth: 1, borderColor: 'rgba(23, 25, 27, 0.14)', marginBottom: 8 },
  noColour: { borderStyle: 'dashed', borderColor: '#7C868A' },
  name: { fontSize: 16, lineHeight: 21, fontWeight: Typography.semibold, color: Colors.textPrimary },
  where: { fontSize: 14, lineHeight: 19, color: Colors.textMuted },
});
