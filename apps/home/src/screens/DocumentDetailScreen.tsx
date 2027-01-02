import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';

import {
  documentName, endsOnLabel, formatExactDate, formatMoney, isToSort, thingDetailLine, thingHeadline,
} from '@snag/supabase-queries';
import ConfirmDialog from '@snag/app-core/components/ConfirmDialog';
import EmptyState from '@snag/app-core/components/EmptyState';
import { PrimaryButton } from '@snag/app-core/components/Grouped';
import Icon from '@snag/app-core/components/Icon';
import PhotoViewer from '@snag/app-core/components/PhotoViewer';
import Sheet from '@snag/app-core/components/Sheet';
import SignedImage from '@snag/app-core/components/SignedImage';
import { Text } from '@snag/app-core/components/Text';
import { Colors, Spacing, Typography } from '@snag/app-core/constants/theme';
import { renovations } from '@snag/integrations';
import { useToast } from '@snag/app-core/hooks/useToast';
import { showAlert } from '@snag/app-core/lib/alert';
import {
  deleteDocument, deleteStoredFiles, getDocument, getFileUrls, getLocations, getThings, setDocumentFor, updateDocument,
} from '@snag/app-core/lib/supabase';

import { DocumentFields, DocumentForField } from '../components/DocumentFields';
import { documentIcon } from '../components/DocumentRow';
import PdfPaper from '../components/PdfPaper';
import PicturePage from '../components/PicturePage';
import { Foot, iconPicture, LinkButton, RecordRow, Section, SolidButton } from '../components/RecordParts';
import RenovationField, { NO_RENOVATION, type RenovationAnswer } from '../components/RenovationField';
import ShareDocumentSheet from '../components/ShareDocumentSheet';
import {
  detailsFrom, draftOf, EMPTY_DRAFT, FOR_NOTHING, type DocumentDraft, type DocumentFor,
} from '../lib/documentForm';
import { openFile } from '../lib/openFile';
import { itemPicture, roomPicture, subjectsOf } from '../lib/record';
import { hasOwnPlace, isVehicle, vehicleLine } from '../lib/vehicles';
import { DOCUMENT_KIND_LABELS, type HouseDocument, type Location, type RootStackParamList, type Thing } from '../types';

/** One document: its pages, what it says, and what it is for. A card over the page it was opened from. */
export default function DocumentDetailScreen() {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { documentId, sort } = useRoute<RouteProp<RootStackParamList, 'DocumentDetail'>>().params;
  const { showToast } = useToast();

  const [document, setDocument] = useState<HouseDocument | null>(null);
  const [state, setState] = useState<'loading' | 'ready' | 'gone' | 'failed'>('loading');
  const [things, setThings] = useState<Thing[]>([]);
  // Its own place's rooms: a link can open one while the app is showing another home.
  const [locations, setLocations] = useState<Location[]>([]);
  const [urls, setUrls] = useState<Record<string, string>>({});
  const [itemUrls, setItemUrls] = useState<Record<string, string>>({});
  const [viewing, setViewing] = useState<number | null>(null);
  const [menu, setMenu] = useState(false);
  const [sharing, setSharing] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [editing, setEditing] = useState<'details' | 'for' | null>(null);
  const [draft, setDraft] = useState<DocumentDraft>(EMPTY_DRAFT);
  const [target, setTarget] = useState<DocumentFor>(FOR_NOTHING);
  const [reno, setReno] = useState<RenovationAnswer>(NO_RENOVATION);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const seq = useRef(0);
  const load = useCallback(async () => {
    const mine = ++seq.current;
    try {
      const next = await getDocument(documentId);
      if (mine !== seq.current) return;
      setDocument(next);
      setState(next ? 'ready' : 'gone');
      if (!next) return;
      const [signed, items, rooms] = await Promise.all([
        getFileUrls(next.photoPaths).catch(() => ({})),
        // Only for choosing what it is for; the page stands without it.
        getThings(next.propertyId).catch(() => []),
        getLocations(next.propertyId).catch(() => []),
      ]);
      if (mine !== seq.current) return;
      setUrls(signed);
      setThings(items);
      setLocations(rooms);
      const about = [
        ...items.filter((t) => next.things.some((d) => d.id === t.id)).map((t) => t.photoPaths[0]),
        ...next.rooms.map((r) => roomPicture(r.name, items).path),
      ].filter((path): path is string => !!path);
      if (about.length > 0) setItemUrls(await getFileUrls(about).catch(() => ({})));
    } catch {
      if (mine === seq.current) setState((now) => (now === 'ready' ? now : 'failed'));
    }
  }, [documentId]);
  useEffect(() => { void load(); }, [load]);

  // Opened from *Sort*: straight to choosing, once.
  const sorting = useRef(!!sort);
  useEffect(() => {
    if (!sorting.current || !document) return;
    sorting.current = false;
    edit('for');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [document]);

  function edit(what: 'details' | 'for') {
    if (!document) return;
    setMenu(false);
    setProblem(null);
    setDraft(draftOf(document));
    setTarget({
      wholeHouse: document.wholeHouse, thingIds: document.things.map((t) => t.id), locationIds: document.rooms.map((r) => r.id),
    });
    setReno({ projectId: document.projectId, paid: false });
    setEditing(what);
  }

  async function save() {
    if (!document || busy) return;
    setProblem(null);
    setBusy(true);
    try {
      if (editing === 'for') {
        await setDocumentFor(document.id, target.wholeHouse, target.thingIds, target.locationIds);
        if (reno.projectId !== document.projectId) await renovations.setDocument(document.id, reno.projectId, reno.paid);
      } else {
        const result = detailsFrom(draft, things.filter((t) => document.things.some((d) => d.id === t.id)));
        if ('problem' in result) {
          setProblem(result.problem);
          return;
        }
        await updateDocument(document.id, result.details);
      }
      setEditing(null);
      showToast('Saved');
      await load();
    } catch (err) {
      setProblem(err instanceof Error ? err.message : "Couldn't save that. Try again.");
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    if (!document) return;
    setDeleting(false);
    try {
      await deleteStoredFiles(await deleteDocument(document.id));
      showToast('Deleted');
      navigation.goBack();
    } catch (err) {
      showAlert("Couldn't delete that", err instanceof Error ? err.message : 'Please try again.');
    }
  }

  if (!document) {
    return (
      <PicturePage modal picture={iconPicture('document')} title="Document">
        {state === 'loading' ? (
          <ActivityIndicator color={Colors.primary} style={styles.waiting} />
        ) : (
          <EmptyState
            icon="document"
            title={state === 'gone' ? 'This document has been deleted' : "Couldn't load that document"}
            message={state === 'gone' ? 'It may have been deleted on another phone.' : 'Check your connection and try again.'}
            actionLabel={state === 'failed' ? 'Try again' : undefined}
            onAction={state === 'failed' ? load : undefined}
          />
        )}
      </PicturePage>
    );
  }

  const files = document.photoPaths.length + document.documentPaths.length;
  const unsorted = isToSort(document);
  const facts = [
    { label: 'Type', value: DOCUMENT_KIND_LABELS[document.kind] },
    { label: 'From', value: document.fromName },
    { label: 'Date', value: formatExactDate(document.dated) },
    { label: 'Cost', value: formatMoney(document.amount) },
    { label: endsOnLabel(document.kind), value: formatExactDate(document.endsOn) },
  ].filter((fact) => fact.value);
  const photos = document.photoPaths.map((path) => urls[path]).filter(Boolean);
  const view = (path: string) => {
    const at = photos.indexOf(urls[path]);
    if (at >= 0) setViewing(at);
  };
  const [cover, ...rest] = document.photoPaths;

  return (
    <View style={styles.over}>
      <PicturePage
        modal
        picture={iconPicture(documentIcon(document.kind))}
        hero={(
          <Pressable
            onPress={() => (cover ? view(cover) : document.documentPaths[0] ? openFile(document.documentPaths[0]) : undefined)}
            disabled={files === 0}
            style={[styles.hero, files === 0 && styles.heroNote]}
            accessibilityRole={files > 0 ? 'imagebutton' : undefined}
            accessibilityLabel={files === 0 ? undefined
              : cover ? 'Open page 1' : `Open ${documentName(document.documentPaths[0])}`}
          >
            {cover ? (
              <SignedImage uri={urls[cover]} style={styles.paper} resizeMode="cover" accessibilityLabel="Page 1" />
            ) : document.documentPaths[0] ? (
              <PdfPaper path={document.documentPaths[0]} icon={documentIcon(document.kind)} />
            ) : (
              <View style={[styles.paper, styles.sheet]}>
                <Icon name={documentIcon(document.kind)} size={40} color={Colors.textPrimary} />
              </View>
            )}
          </Pressable>
        )}
        title={document.name}
        onEdit={() => setMenu(true)}
        editLabel="Edit this document"
        footer={unsorted || files > 0 ? (
          <Foot hint={unsorted ? 'No room or item chosen' : files === 1 ? '1 file' : `${files} files`}>
            {unsorted
              ? <SolidButton label="Choose what it is for" onPress={() => edit('for')} />
              : <SolidButton label="Share" onPress={() => setSharing(true)} />}
          </Foot>
        ) : undefined}
      >
        <View style={styles.facts}>
          {facts.map((fact) => (
            <View key={fact.label} style={styles.fact}>
              <Text style={styles.factLabel}>{fact.label}</Text>
              <Text style={styles.factValue}>{fact.value}</Text>
            </View>
          ))}
        </View>
        {document.notes && document.notes !== document.name ? <Text style={styles.notes}>{document.notes}</Text> : null}

        {unsorted ? null : (
          <Section
            title="For"
            action={<LinkButton label="Change" accessibilityLabel="Change what it is for" onPress={() => edit('for')} />}
          >
            {document.wholeHouse ? (
              <RecordRow picture={iconPicture('house')} title="Whole house" />
            ) : null}
            {document.rooms.map((room) => (
              <RecordRow
                key={room.id}
                picture={roomPicture(room.name, things)}
                url={itemUrls[roomPicture(room.name, things).path ?? '']}
                title={room.name}
                onPress={() => navigation.navigate('HouseRoom', { room: room.name })}
              />
            ))}
            {document.things.map((thing) => {
              const whole = things.find((one) => one.id === thing.id);
              return (
                <RecordRow
                  key={thing.id}
                  picture={itemPicture(whole ?? { ...thing, spec: {}, photoPaths: [] })}
                  url={itemUrls[whole?.photoPaths[0] ?? '']}
                  title={thingHeadline(thing as Thing)}
                  detail={whole && isVehicle(whole)
                    ? vehicleLine(whole)
                    : [thingDetailLine(thing as Thing), thing.room].filter(Boolean).join(', ')}
                  onPress={() => navigation.navigate('ThingDetail', { thingId: thing.id })}
                />
              );
            })}
            {document.projectId ? (
              <RecordRow
                picture={iconPicture('projects')}
                title={document.projectName ?? 'Renovation'}
                detail="Renovation"
                onPress={() => navigation.navigate('Renovation', { projectId: document.projectId! })}
              />
            ) : null}
          </Section>
        )}

        {rest.length > 0 || document.documentPaths.length > (cover ? 0 : 1) ? (
          <Section title="Pages">
            {rest.length > 0 ? (
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.strip}>
                {document.photoPaths.map((path, index) => (
                  <Pressable
                    key={path}
                    onPress={() => view(path)}
                    accessibilityRole="imagebutton"
                    accessibilityLabel={`Open page ${index + 1} of ${document.photoPaths.length}`}
                  >
                    <SignedImage uri={urls[path]} style={styles.page} accessibilityLabel={`Page ${index + 1}`} />
                  </Pressable>
                ))}
              </ScrollView>
            ) : null}
            {document.documentPaths.map((path) => (
              <RecordRow
                key={path}
                picture={iconPicture('document')}
                title={documentName(path)}
                accessibilityLabel={`Open the file ${documentName(path)}`}
                onPress={() => openFile(path)}
              />
            ))}
          </Section>
        ) : null}
      </PicturePage>

      <Sheet visible={menu} title={document.name} onClose={() => setMenu(false)}>
        <View>
          <RecordRow title="Edit the details" onPress={() => edit('details')} />
          <RecordRow title="Change what it is for" onPress={() => edit('for')} />
          {files > 0 ? (
            <RecordRow
              title="Share"
              onPress={() => {
                setMenu(false);
                setSharing(true);
              }}
            />
          ) : null}
          <RecordRow
            title="Delete"
            onPress={() => {
              setMenu(false);
              setDeleting(true);
            }}
          />
        </View>
      </Sheet>

      <Sheet
        visible={editing !== null}
        title={editing === 'for' ? 'What is it for?' : 'Edit the details'}
        onClose={() => setEditing(null)}
        footer={<PrimaryButton label="Save" busy={busy} onPress={save} />}
      >
        {problem ? <Text style={styles.problem} accessibilityRole="alert">{problem}</Text> : null}
        {editing === 'for' ? (
          <>
            <DocumentForField
              value={target}
              onChange={setTarget}
              things={subjectsOf(things)}
              locations={locations}
              wholeHouseOffered={!things.some((t) => isVehicle(t) && hasOwnPlace(t))}
            />
            <RenovationField
              propertyId={document.propertyId}
              value={reno}
              was={document.projectId}
              onChange={setReno}
              invoice={document.kind === 'receipt'}
              cost={document.amount === null ? '' : String(document.amount)}
            />
          </>
        ) : (
          <DocumentFields draft={draft} onChange={setDraft} />
        )}
      </Sheet>

      <ShareDocumentSheet visible={sharing} document={document} onClose={() => setSharing(false)} />
      <ConfirmDialog
        visible={deleting}
        title={`Delete ${document.name}?`}
        message={files > 0
          ? `This deletes ${files === 1 ? 'its file' : `its ${files} files`} for everyone in this home.`
          : 'This deletes it for everyone in this home.'}
        confirmLabel="Delete"
        destructive
        onCancel={() => setDeleting(false)}
        onConfirm={() => { void remove(); }}
      />
      <PhotoViewer
        visible={viewing !== null}
        photos={photos}
        startIndex={viewing ?? 0}
        onClose={() => setViewing(null)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  over: { flex: 1 },
  waiting: { marginTop: Spacing.xxxl },
  // Tall enough that the page starts under the x and the pencil.
  hero: { height: 424, backgroundColor: '#DFE6E2', alignItems: 'center', justifyContent: 'flex-end' },
  heroNote: { height: 240 },
  paper: {
    width: 230, height: 316, marginBottom: 12, borderTopLeftRadius: 4, borderTopRightRadius: 4,
    backgroundColor: Colors.white,
  },
  sheet: { flexShrink: 1, alignItems: 'center', justifyContent: 'center' },
  facts: { marginTop: 14 },
  fact: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 16, minHeight: 46, paddingVertical: 8,
  },
  factLabel: { fontSize: 16, lineHeight: 22, color: Colors.textMuted },
  factValue: {
    flex: 1, minWidth: 0, textAlign: 'right', fontSize: 16, lineHeight: 22, fontWeight: Typography.semibold,
    color: Colors.textPrimary,
  },
  notes: { fontSize: 16, lineHeight: 23, color: Colors.textPrimary, marginTop: 8 },
  strip: { gap: 10, paddingVertical: 6 },
  page: { width: 120, height: 160, borderRadius: 8, backgroundColor: '#DFE6E2' },
  problem: { fontSize: Typography.subhead, lineHeight: 20, color: Colors.danger },
});
