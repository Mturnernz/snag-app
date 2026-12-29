import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';

import {
  documentName, exportDateStamp, exportFileName, thingExportPhotos, thingExportTable, thingHeadline, WHOLE_HOUSE,
  type ExportTable,
} from '@snag/supabase-queries';
import ScreenHeader from '@snag/app-core/components/ScreenHeader';
import { Text } from '@snag/app-core/components/Text';
import { Colors } from '@snag/app-core/constants/theme';
import { useHousehold } from '@snag/app-core/hooks/useHousehold';
import { useToast } from '@snag/app-core/hooks/useToast';
import { loadExportImages, renderPdf, writeExport } from '@snag/app-core/lib/exportFile';
import { canShareFiles, shareFile } from '@snag/app-core/lib/share';
import { getFileUrls } from '@snag/app-core/lib/supabase';

import { Foot, iconPicture, LinkButton, RecordRow, SolidButton } from '../components/RecordParts';
import { usePlace } from '../hooks/usePlace';
import { dateWords, historyOf, isWorkDone, itemLine, itemPicture, itemsOf, roleOf } from '../lib/record';
import type { HouseDocument, RootStackParamList, Thing } from '../types';

const HOUSE = 'house';

/** The chosen records as a table: every item's details, its work done and its documents by name. */
function recordTable(
  things: Thing[], documents: HouseDocument[], house: boolean, place: string, household: string,
): ExportTable {
  const table = thingExportTable(things, { household, place, scope: 'Chosen records', stamp: exportDateStamp() });
  const papers = (thing: Thing) => [
    ...documents.filter((d) => !isWorkDone(d) && d.things.some((t) => t.id === thing.id)).map((d) => d.name),
    ...thing.documentPaths.map(documentName),
  ].join('; ');
  const work = (thing: Thing) => historyOf(thing, documents, null)
    .map((one) => [one.title, dateWords(one.when), one.by].filter(Boolean).join(', ')).join('; ');
  // The count of documents gives way to their names.
  const rows = table.rows.map((row, i) => [...row.slice(0, -1), papers(things[i]), work(things[i])]);
  if (house) {
    for (const paper of documents.filter((d) => d.wholeHouse)) {
      const blank = table.columns.map(() => '');
      blank[0] = WHOLE_HOUSE;
      blank[1] = 'Document';
      blank[2] = paper.name;
      rows.push([...blank, '']);
    }
  }
  return { ...table, name: `${place} records`, columns: [...table.columns, 'Work done'], rows };
}

/** Choose records, and send them as one PDF. */
export default function ShareRecordsScreen() {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { household } = useHousehold();
  const { showToast } = useToast();
  const { place, things, documents, urls } = usePlace(navigation, { papers: true });
  const items = useMemo(() => itemsOf(things ?? []), [things]);
  const [picked, setPicked] = useState<Set<string>>(() => new Set());
  const [pdf, setPdf] = useState<{ bytes: Uint8Array; name: string } | 'making' | 'failed' | null>(null);

  const chosen = useMemo(() => [
    ...items.filter((t) => picked.has(t.id)),
    ...(picked.has(HOUSE) ? (things ?? []).filter((t) => roleOf(t) === 'fact' || roleOf(t) === 'shutoff') : []),
  ], [items, things, picked]);
  const count = picked.size;
  const table = () => recordTable(chosen, documents, picked.has(HOUSE), place?.name ?? '', household.name);

  // A browser shares a file only inside a press, so it is made before the press.
  const run = useRef(0);
  useEffect(() => {
    const mine = ++run.current;
    if (count === 0) {
      setPdf(null);
      return undefined;
    }
    setPdf('making');
    const timer = setTimeout(async () => {
      try {
        const made = table();
        const images = await loadExportImages(thingExportPhotos(chosen), getFileUrls);
        const bytes = renderPdf(made, images);
        if (mine === run.current) setPdf({ bytes, name: exportFileName(made.name, exportDateStamp(), 'pdf') });
      } catch {
        if (mine === run.current) setPdf('failed');
      }
    }, 500);
    return () => clearTimeout(timer);
    // `table` is read from what is already listed.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chosen, count, documents]);

  const toggle = (id: string) => setPicked((now) => {
    const next = new Set(now);
    if (!next.delete(id)) next.add(id);
    return next;
  });
  const every = picked.size === items.length + 1;
  const verb = canShareFiles() ? 'Share' : 'Download';
  const said = (outcome: string) => {
    if (outcome === 'shared') showToast('Shared');
    else if (outcome === 'saved') showToast('Downloaded');
    else if (outcome === 'failed') showToast("That file couldn't be made. Try again.");
  };

  return (
    <View style={styles.screen}>
      <ScreenHeader title="Share records" onBack={() => navigation.goBack()} />
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={styles.words}>
          Choose what to send. It is one PDF with each item’s details, photos and work done. Documents are listed by
          name; send the documents themselves from their own pages.
        </Text>
        {things === null ? <ActivityIndicator color={Colors.primary} style={styles.waiting} /> : (
          <>
            <View style={styles.links}>
              <LinkButton
                label={every ? 'Clear all' : 'Choose everything'}
                onPress={() => setPicked(every ? new Set() : new Set([HOUSE, ...items.map((t) => t.id)]))}
              />
              {count > 0 ? (
                <LinkButton
                  label="Download a spreadsheet"
                  onPress={() => writeExport(table(), 'csv').then(() => said('saved'), () => said('failed'))}
                />
              ) : null}
            </View>
            <RecordRow
              picture={iconPicture('house')}
              title={WHOLE_HOUSE}
              detail="Facts, shut-offs and documents"
              selected={picked.has(HOUSE)}
              onPress={() => toggle(HOUSE)}
            />
            {items.map((thing) => (
              <RecordRow
                key={thing.id}
                picture={itemPicture(thing)}
                url={urls[thing.photoPaths[0] ?? '']}
                title={thingHeadline(thing)}
                detail={itemLine(thing)}
                selected={picked.has(thing.id)}
                onPress={() => toggle(thing.id)}
              />
            ))}
          </>
        )}
      </ScrollView>
      <Foot
        hint={count === 0 ? 'Nothing chosen' : pdf === 'making' ? 'Making the PDF'
          : pdf === 'failed' ? "Couldn't make the PDF" : `${count} chosen`}
      >
        <SolidButton
          label={pdf === 'failed' ? 'Try again' : verb}
          disabled={count === 0 || pdf === 'making'}
          onPress={() => {
            if (pdf === 'failed') setPicked((now) => new Set(now));
            else if (pdf && pdf !== 'making') {
              void shareFile(pdf.bytes, pdf.name, 'application/pdf', `${place?.name ?? 'Home'} records`).then(said);
            }
          }}
        />
      </Foot>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Colors.background },
  content: { paddingHorizontal: 20, paddingBottom: 32 },
  words: { fontSize: 16, lineHeight: 22, color: Colors.textPrimary, marginTop: 8 },
  waiting: { marginTop: 48 },
  links: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 24 },
});
