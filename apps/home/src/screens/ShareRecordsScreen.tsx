import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';

import { exportDateStamp, exportFileName, thingExportPhotos, thingHeadline, WHOLE_HOUSE } from '@snag/supabase-queries';
import ScreenHeader from '@snag/app-core/components/ScreenHeader';
import { Text } from '@snag/app-core/components/Text';
import { Colors } from '@snag/app-core/constants/theme';
import { useHousehold } from '@snag/app-core/hooks/useHousehold';
import { useToast } from '@snag/app-core/hooks/useToast';
import { loadExportImages, renderPdf, writeExport } from '@snag/app-core/lib/exportFile';
import { canShareFiles, shareFile } from '@snag/app-core/lib/share';
import { getFileUrls, getSnags } from '@snag/app-core/lib/supabase';

import { Foot, iconPicture, LinkButton, RecordRow, SolidButton } from '../components/RecordParts';
import { usePlace } from '../hooks/usePlace';
import { useVehicles } from '../hooks/useVehicles';
import { attachPapers } from '../lib/attachPapers';
import { itemLineAway, itemPicture, itemsOf, roleOf } from '../lib/record';
import { HOUSE, papersFor, recordTable, vehicleParts, vehicleTable, type VehiclePart } from '../lib/shareRecords';
import { vehicleDocuments } from '../lib/vehicles';
import type { RootStackParamList, Snag } from '../types';

const size = (bytes: number) => (bytes < 1_000_000
  ? `${Math.max(1, Math.round(bytes / 1000))} KB` : `${(bytes / 1_000_000).toFixed(1)} MB`);

/**
 * Choose records, and send them as one PDF with the documents themselves at the
 * end. For a boat, car or caravan the choice is which parts of its page.
 */
export default function ShareRecordsScreen() {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { household } = useHousehold();
  const { showToast } = useToast();
  const { vehicle } = useVehicles();
  const { place, things, documents: kept, urls } = usePlace(navigation, { papers: true });
  const [jobs, setJobs] = useState<Snag[]>([]);
  const [attach, setAttach] = useState(true);
  // Private documents are left out, by name as well as by file, until somebody says otherwise.
  const [withPrivate, setWithPrivate] = useState(false);
  const documents = useMemo(() => kept.filter((d) => withPrivate || !d.private), [kept, withPrivate]);
  const placeId = place?.id;
  useEffect(() => {
    if (!vehicle || !placeId) return;
    // Its dates are left out if they cannot be read, never the whole page.
    getSnags({ propertyId: placeId, kind: 'upkeep', status: ['open', 'doing'] }).then(setJobs, () => {});
  }, [vehicle, placeId]);
  const items = useMemo(() => itemsOf(things ?? []), [things]);
  const [picked, setPicked] = useState<Set<string>>(() => new Set());
  const [pdf, setPdf] = useState<{ bytes: Uint8Array; name: string; missed: string[] } | 'making' | 'failed' | null>(null);

  const holds = useMemo(
    () => (vehicle ? vehicleParts(vehicle, things ?? [], documents, jobs) : null),
    [vehicle, things, documents, jobs],
  );
  const chosen = useMemo(() => (vehicle ? (picked.has('details') ? [vehicle] : []) : [
    ...items.filter((t) => picked.has(t.id)),
    ...(picked.has(HOUSE) ? (things ?? []).filter((t) => roleOf(t) === 'fact' || roleOf(t) === 'shutoff') : []),
  ]), [vehicle, items, things, picked]);
  /** A room with documents of its own is a choice of its own: they belong to no item. */
  const rooms = useMemo(() => {
    const found = new Map<string, { id: string; name: string; count: number }>();
    for (const room of kept.flatMap((d) => d.rooms)) {
      found.set(room.id, { ...room, count: (found.get(room.id)?.count ?? 0) + 1 });
    }
    return [...found.values()].sort((a, b) => a.name.localeCompare(b.name));
  }, [kept]);
  const papers = useMemo(() => {
    if (holds) return picked.has('documents') ? holds.papers : [];
    return papersFor(chosen, documents, picked.has(HOUSE), picked);
  }, [holds, chosen, documents, picked]);
  /** The private ones the choice would otherwise have sent. */
  const held = useMemo(() => (vehicle ? vehicleDocuments(vehicle, things ?? [], kept) : kept.filter(
    (d) => (picked.has(HOUSE) && d.wholeHouse) || d.things.some((t) => picked.has(t.id))
      || d.rooms.some((r) => picked.has(r.id)),
  )).filter((d) => d.private).length, [vehicle, things, kept, picked]);
  const count = picked.size;
  const table = () => (vehicle && holds
    ? vehicleTable(vehicle, holds, (part: VehiclePart) => picked.has(part))
    : recordTable(chosen, documents, picked.has(HOUSE), place?.name ?? '', household.name, picked));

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
        const { bytes, missed } = await attachPapers(renderPdf(made, images), attach || vehicle ? papers : [], getFileUrls);
        if (mine === run.current) setPdf({ bytes, missed, name: exportFileName(made.name, exportDateStamp(), 'pdf') });
      } catch (err) {
        console.error('Could not make the PDF:', err);
        if (mine === run.current) setPdf('failed');
      }
    }, 500);
    return () => clearTimeout(timer);
    // `table` is read from what is already listed.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chosen, count, papers, picked, attach, vehicle]);

  const toggle = (id: string) => setPicked((now) => {
    const next = new Set(now);
    if (!next.delete(id)) next.add(id);
    return next;
  });
  const all = holds ? holds.rows.map((r) => r.id as string) : [HOUSE, ...rooms.map((r) => r.id), ...items.map((t) => t.id)];
  const every = all.every((id) => picked.has(id));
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
          {vehicle ? `Choose what to send about ${vehicle.name}. ` : 'Choose what to send. '}
          It is one PDF, with the documents at the end.
        </Text>
        {things === null ? <ActivityIndicator color={Colors.primary} style={styles.waiting} /> : (
          <>
            <View style={styles.links}>
              <LinkButton
                label={every ? 'Clear all' : 'Choose everything'}
                onPress={() => setPicked(every ? new Set() : new Set(all))}
              />
              {count > 0 ? (
                <LinkButton
                  label="Download a spreadsheet"
                  onPress={() => writeExport(table(), 'csv').then(() => said('saved'), () => said('failed'))}
                />
              ) : null}
            </View>
            {typeof pdf === 'object' && pdf?.missed.length ? (
              <Text style={styles.words} accessibilityRole="alert">
                {`Not attached, because the file could not be opened: ${pdf.missed.join(', ')}.`}
              </Text>
            ) : null}
            {papers.length > 0 && !vehicle ? (
              <RecordRow
                picture={iconPicture('document')}
                title="Attach the documents"
                detail={`${papers.length} document${papers.length === 1 ? '' : 's'}`}
                selected={attach}
                onPress={() => setAttach(!attach)}
              />
            ) : null}
            {held > 0 && count > 0 ? (
              <RecordRow
                picture={iconPicture('document')}
                title="Include private documents"
                detail={withPrivate ? `${held} will be sent` : `${held} left out`}
                selected={withPrivate}
                onPress={() => setWithPrivate(!withPrivate)}
              />
            ) : null}
            {holds ? holds.rows.map((row) => (
              <RecordRow
                key={row.id}
                title={row.title}
                detail={row.detail}
                selected={picked.has(row.id)}
                onPress={() => toggle(row.id)}
              />
            )) : (
              <>
                <RecordRow
                  picture={iconPicture('house')}
                  title={WHOLE_HOUSE}
                  detail="Facts, shut-offs and documents"
                  selected={picked.has(HOUSE)}
                  onPress={() => toggle(HOUSE)}
                />
                {rooms.map((room) => (
                  <RecordRow
                    key={room.id}
                    picture={iconPicture('document')}
                    title={`${room.name} documents`}
                    detail={`${room.count} document${room.count === 1 ? '' : 's'}`}
                    selected={picked.has(room.id)}
                    onPress={() => toggle(room.id)}
                  />
                ))}
                {items.map((thing) => (
                  <RecordRow
                    key={thing.id}
                    picture={itemPicture(thing)}
                    url={urls[thing.photoPaths[0] ?? '']}
                    title={thingHeadline(thing)}
                    detail={itemLineAway(thing)}
                    selected={picked.has(thing.id)}
                    onPress={() => toggle(thing.id)}
                  />
                ))}
              </>
            )}
          </>
        )}
      </ScrollView>
      <Foot
        hint={count === 0 ? 'Nothing chosen' : pdf === 'making' ? 'Making the PDF'
          : pdf === 'failed' ? "Couldn't make the PDF" : typeof pdf === 'object' && pdf ? `${count} chosen, ${size(pdf.bytes.length)}` : `${count} chosen`}
      >
        <SolidButton
          label={pdf === 'failed' ? 'Try again' : verb}
          disabled={count === 0 || pdf === 'making'}
          onPress={() => {
            if (pdf === 'failed') setPicked((now) => new Set(now));
            else if (pdf && pdf !== 'making') {
              void shareFile(pdf.bytes, pdf.name, 'application/pdf', `${vehicle?.name ?? place?.name ?? 'Home'} records`).then(said);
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
