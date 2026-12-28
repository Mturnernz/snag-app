import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';

import {
  documentName, endsOnLabel, formatExactDate, formatMoney, thingDetailLine, thingHeadline,
} from '@snag/supabase-queries';
import ConfirmDialog from '@snag/app-core/components/ConfirmDialog';
import EmptyState from '@snag/app-core/components/EmptyState';
import { Group, groupedStyles, Pill, PrimaryButton, Row, SectionTitle } from '@snag/app-core/components/Grouped';
import Icon from '@snag/app-core/components/Icon';
import PhotoViewer from '@snag/app-core/components/PhotoViewer';
import ScreenHeader from '@snag/app-core/components/ScreenHeader';
import Sheet from '@snag/app-core/components/Sheet';
import SignedImage from '@snag/app-core/components/SignedImage';
import { Text } from '@snag/app-core/components/Text';
import { Colors, MIN_TOUCH_TARGET, Radius, Spacing, Typography } from '@snag/app-core/constants/theme';
import { useHousehold } from '@snag/app-core/hooks/useHousehold';
import { useToast } from '@snag/app-core/hooks/useToast';
import { showAlert } from '@snag/app-core/lib/alert';
import {
  deleteDocument, deleteStoredFiles, getDocument, getFileUrls, getThings, setDocumentFor, updateDocument,
} from '@snag/app-core/lib/supabase';

import { DocumentFields, DocumentForField } from '../components/DocumentFields';
import ShareDocumentSheet from '../components/ShareDocumentSheet';
import {
  detailsFrom, draftOf, EMPTY_DRAFT, type DocumentDraft, type DocumentFor,
} from '../lib/documentForm';
import { openFile } from '../lib/openFile';
import { DOCUMENT_KIND_LABELS, type HouseDocument, type RootStackParamList, type Thing } from '../types';

/** One document: its pages, what it says, and what it is for. */
export default function DocumentDetailScreen() {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { documentId } = useRoute<RouteProp<RootStackParamList, 'DocumentDetail'>>().params;
  const { locations } = useHousehold();
  const { showToast } = useToast();

  const [document, setDocument] = useState<HouseDocument | null>(null);
  const [state, setState] = useState<'loading' | 'ready' | 'gone' | 'failed'>('loading');
  const [things, setThings] = useState<Thing[]>([]);
  const [urls, setUrls] = useState<Record<string, string>>({});
  const [viewing, setViewing] = useState<number | null>(null);
  const [menu, setMenu] = useState(false);
  const [sharing, setSharing] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [editing, setEditing] = useState<'details' | 'for' | null>(null);
  const [draft, setDraft] = useState<DocumentDraft>(EMPTY_DRAFT);
  const [target, setTarget] = useState<DocumentFor>({ wholeHouse: false, thingIds: [] });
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
      const [signed, items] = await Promise.all([
        getFileUrls(next.photoPaths).catch(() => ({})),
        // Only for choosing what it is for; the page stands without it.
        getThings(next.propertyId).catch(() => []),
      ]);
      if (mine !== seq.current) return;
      setUrls(signed);
      setThings(items);
    } catch {
      if (mine === seq.current) setState((now) => (now === 'ready' ? now : 'failed'));
    }
  }, [documentId]);
  useEffect(() => { void load(); }, [load]);

  function edit(what: 'details' | 'for') {
    if (!document) return;
    setMenu(false);
    setProblem(null);
    setDraft(draftOf(document));
    setTarget({ wholeHouse: document.wholeHouse, thingIds: document.things.map((t) => t.id) });
    setEditing(what);
  }

  async function save() {
    if (!document || busy) return;
    setProblem(null);
    setBusy(true);
    try {
      if (editing === 'for') {
        await setDocumentFor(document.id, target.wholeHouse, target.thingIds);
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
      <View style={groupedStyles.screen}>
        <ScreenHeader title="Document" />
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
      </View>
    );
  }

  const files = document.photoPaths.length + document.documentPaths.length;
  const facts = [
    { label: 'From', value: document.fromName },
    { label: 'Date', value: formatExactDate(document.dated) },
    { label: 'Amount paid', value: formatMoney(document.amount) },
    { label: endsOnLabel(document.kind), value: formatExactDate(document.endsOn) },
  ].filter((fact) => fact.value);
  const photos = document.photoPaths.map((path) => urls[path]).filter(Boolean);

  return (
    <View style={groupedStyles.screen}>
      <ScreenHeader
        title={DOCUMENT_KIND_LABELS[document.kind]}
        rightSlot={(
          <Pressable
            onPress={() => setMenu(true)}
            style={styles.more}
            accessibilityRole="button"
            accessibilityLabel="More"
          >
            <Icon name="more" size="md" color={Colors.textPrimary} />
          </Pressable>
        )}
      />
      <ScrollView contentContainerStyle={groupedStyles.content}>
        <Text style={groupedStyles.largeTitle} accessibilityRole="header">{document.name}</Text>

        {document.photoPaths.length > 0 ? (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.strip}>
            {document.photoPaths.map((path, index) => (
              <Pressable
                key={path}
                onPress={() => {
                  const at = photos.indexOf(urls[path]);
                  if (at >= 0) setViewing(at);
                }}
                accessibilityRole="button"
                accessibilityLabel={`Open page ${index + 1}`}
              >
                <SignedImage uri={urls[path]} style={styles.page} accessibilityLabel={`Page ${index + 1}`} />
              </Pressable>
            ))}
          </ScrollView>
        ) : null}
        {document.documentPaths.length > 0 ? (
          <Group>
            {document.documentPaths.map((path) => (
              <Row
                key={path}
                title={documentName(path)}
                accessibilityLabel={`Open ${documentName(path)}`}
                onPress={() => openFile(path)}
                leading={<Icon name="document" size="md" color={Colors.primary} />}
              />
            ))}
          </Group>
        ) : null}

        {document.notes ? <Text style={styles.notes}>{document.notes}</Text> : null}

        {facts.length > 0 ? (
          <Group>
            {facts.map((fact) => (
              <View key={fact.label} style={styles.fact}>
                <Text style={styles.factLabel}>{fact.label}</Text>
                <Text style={styles.factValue}>{fact.value}</Text>
              </View>
            ))}
          </Group>
        ) : null}

        <View style={groupedStyles.block}>
          <SectionTitle
            title="For"
            action={<Pill label="Change" accessibilityLabel="Change what it is for" onPress={() => edit('for')} />}
          />
          <Group>
            {document.wholeHouse ? <Row title="Whole house" /> : null}
            {document.things.map((thing) => (
              <Row
                key={thing.id}
                title={thingHeadline(thing as Thing)}
                subtitle={[thingDetailLine(thing as Thing), thing.room].filter(Boolean).join(', ')}
                onPress={() => navigation.navigate('ThingDetail', { thingId: thing.id })}
              />
            ))}
            {!document.wholeHouse && document.things.length === 0 ? (
              <Row title="Nothing chosen yet" subtitle="It stays under To sort until you choose." />
            ) : null}
          </Group>
        </View>
      </ScrollView>

      <Sheet visible={menu} title={document.name} onClose={() => setMenu(false)}>
        <Group>
          <Row title="Edit details" onPress={() => edit('details')} />
          {files > 0 ? (
            <Row
              title="Share"
              onPress={() => {
                setMenu(false);
                setSharing(true);
              }}
            />
          ) : null}
          <Row
            title="Delete"
            tone="danger"
            onPress={() => {
              setMenu(false);
              setDeleting(true);
            }}
          />
        </Group>
      </Sheet>

      <Sheet
        visible={editing !== null}
        title={editing === 'for' ? 'What is it for?' : 'Edit details'}
        onClose={() => setEditing(null)}
        footer={<PrimaryButton label="Save" busy={busy} onPress={save} />}
      >
        {problem ? <Text style={styles.problem} accessibilityRole="alert">{problem}</Text> : null}
        {editing === 'for' ? (
          <DocumentForField value={target} onChange={setTarget} things={things} locations={locations} />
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
  waiting: { marginTop: Spacing.xxxl },
  more: { width: MIN_TOUCH_TARGET, height: MIN_TOUCH_TARGET, alignItems: 'center', justifyContent: 'center' },
  strip: { gap: Spacing.sm },
  // A page is taller than it is wide.
  page: { width: 168, height: 224, borderRadius: Radius.input, backgroundColor: Colors.sunken },
  notes: { fontSize: Typography.body, lineHeight: 24, color: Colors.textPrimary },
  fact: {
    flexDirection: 'row', alignItems: 'baseline', gap: Spacing.md, minHeight: MIN_TOUCH_TARGET,
    paddingHorizontal: Spacing.lg, paddingVertical: Spacing.md,
  },
  factLabel: { fontSize: Typography.body, color: Colors.textMuted },
  factValue: { flex: 1, minWidth: 0, textAlign: 'right', fontSize: Typography.body, color: Colors.textPrimary },
  problem: { fontSize: Typography.subhead, lineHeight: 20, color: Colors.danger },
});
