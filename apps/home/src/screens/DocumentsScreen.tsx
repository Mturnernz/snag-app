import React, { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';

import {
  isToCheck, looseFiles, searchDocuments, searchLooseFiles, type LooseFile, type RenovationPaper,
} from '@snag/supabase-queries';
import EmptyState from '@snag/app-core/components/EmptyState';
import Icon from '@snag/app-core/components/Icon';
import Sheet from '@snag/app-core/components/Sheet';
import { Text, TextInput } from '@snag/app-core/components/Text';
import { Colors, MIN_TOUCH_TARGET, Typography } from '@snag/app-core/constants/theme';
import { useEdgeInsets } from '@snag/app-core/hooks/useEdgeInsets';
import { useHousehold } from '@snag/app-core/hooks/useHousehold';
import { useToast } from '@snag/app-core/hooks/useToast';
import { useDockClearance } from '@snag/app-core/navigation/Dock';
import { renovations } from '@snag/integrations';

import AddDocumentSheet from '../components/AddDocumentSheet';
import { ListedDocumentRow, LooseFileRow } from '../components/DocumentRow';
import { NO_OUTLINE } from '../components/noOutline';
import {
  AddPill, GUTTER, HomeChips, iconPicture, LinkButton, RecordRow, Section,
} from '../components/RecordParts';
import { PaperRow } from '../components/RenovationRows';
import { documentEmailEnabled } from '../lib/documentEmail';
import { useAdd } from '../hooks/useAdd';
import { useDocuments } from '../hooks/useDocuments';
import { useVehicles } from '../hooks/useVehicles';
import { openFile } from '../lib/openFile';
import { documentsByMonth, isWorkDone, itemsOf, subjectsOf } from '../lib/record';
import { homeDocuments, partsOf, vehicleDocuments } from '../lib/vehicles';
import {
  DOCUMENT_KIND_PLURALS, DOCUMENT_KINDS, type DocumentKind, type HouseDocument, type RootStackParamList,
} from '../types';

/**
 * Every document for this home in one list, by the month on each (the owner's
 * decision), one type at a time when somebody chooses one. What each is for is
 * a pill at the end of its row, or *Sort* while nobody has said.
 *
 * Work somebody typed in is a note about an item and is on that item's page; it
 * has no pages of its own, so it is not listed as a document.
 *
 * With a boat, car or caravan chosen along the top, only what is for it.
 *
 * It opens on the documents: the house's own pages and the account are on
 * Records (the owner's decision; they were rows above the list here).
 */
export default function DocumentsScreen() {
  const clearance = useDockClearance();
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const insets = useEdgeInsets();
  const { activeProperty, locations } = useHousehold();
  const { showToast } = useToast();
  const { vehicle } = useVehicles();
  const { documents, things, failed, load } = useDocuments(activeProperty?.id ?? null, navigation);

  // Kept in Snag Projects, and for this home all the same. Read after the page is up, and never fatal.
  const placeId = activeProperty?.id ?? null;
  const [kept, setKept] = useState<RenovationPaper[]>([]);
  useEffect(() => {
    let live = true;
    if (placeId && documents) renovations.papers(placeId).then((rows) => { if (live) setKept(rows); }, () => {});
    return () => { live = false; };
  }, [placeId, documents]);
  useEffect(() => setKept([]), [placeId]);

  const adding = useAdd({ things, vehicle, onAdded: load });
  const [query, setQuery] = useState('');
  const [typing, setTyping] = useState(false);
  const [kind, setKind] = useState<DocumentKind | null>(null);
  const [choosing, setChoosing] = useState(false);
  const [detailing, setDetailing] = useState<LooseFile | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const all = useMemo(() => {
    const here = documents ?? [];
    return (vehicle ? vehicleDocuments(vehicle, things, here) : homeDocuments(things, here)).filter((d) => !isWorkDone(d));
  }, [documents, things, vehicle]);
  const kinds = useMemo(() => DOCUMENT_KINDS.filter((one) => all.some((d) => d.kind === one)), [all]);
  // The last document of a kind may have gone while it was the filter.
  const only = kind && kinds.includes(kind) ? kind : null;
  const found = searchDocuments(all, query);
  // Emailed papers are checked together on a page of their own, so they are one row here. A search still finds each.
  const toCheck = vehicle || query.trim() ? 0 : found.filter(isToCheck).length;
  const listed = found.filter((d) => (toCheck === 0 || !isToCheck(d)) && (!only || d.kind === only));
  const loose = looseFiles(vehicle ? partsOf(vehicle, things) : itemsOf(things));
  const looseFound = only ? [] : searchLooseFiles(loose, query);
  const typed = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  // A file with no type of its own is under no type but *All types*.
  const ours = vehicle || only ? [] : kept.filter((one) => {
    const text = `${one.name} ${one.detail} ${one.projectName} ${one.dated?.slice(0, 4) ?? ''}`.toLowerCase();
    return typed.every((word) => text.includes(word));
  });
  const everything: (HouseDocument | RenovationPaper)[] = ours.length === 0 ? listed : [...listed, ...ours]
    .sort((a, b) => (b.dated ?? '').localeCompare(a.dated ?? ''));
  const total = all.length + loose.length + (vehicle ? 0 : kept.length);
  const shown = listed.length + looseFound.length + ours.length;

  const open = (documentId: string, sort = false) => (
    navigation.navigate('DocumentDetail', sort ? { documentId, sort } : { documentId })
  );

  return (
    <View style={styles.container}>
      <ScrollView
        contentContainerStyle={[
          styles.content, { paddingTop: insets.top + 24, paddingBottom: Math.max(clearance, 64) + GUTTER },
        ]}
        keyboardShouldPersistTaps="handled"
        refreshControl={(
          <RefreshControl
            refreshing={refreshing}
            onRefresh={async () => {
              setRefreshing(true);
              await load();
              setRefreshing(false);
            }}
            tintColor={Colors.primary}
          />
        )}
      >
        <View style={styles.header}>
          <Text style={styles.title} accessibilityRole="header">All documents</Text>
          <AddPill onPress={adding.menu} />
        </View>
        <HomeChips flush />

        {/* A short list is read faster than it is searched. */}
        {documents !== null && (total > 8 || query) ? (
          <View style={[styles.search, typing && styles.searchOn]}>
            <Icon name="search" size={20} color={Colors.textMuted} />
            <TextInput
              style={[styles.searchBox, NO_OUTLINE]}
              ring={false}
              onFocus={() => setTyping(true)}
              onBlur={() => setTyping(false)}
              value={query}
              onChangeText={setQuery}
              placeholder="Search documents"
              placeholderTextColor={Colors.textMuted}
              autoCorrect={false}
              autoCapitalize="none"
              returnKeyType="search"
              accessibilityLabel="Search documents"
            />
          </View>
        ) : null}
        {documents === null && failed ? (
          <EmptyState
            icon="document"
            title="Couldn't load your documents"
            message="Check your connection. Nothing has been lost."
            actionLabel="Try again"
            onAction={load}
          />
        ) : documents === null ? (
          <ActivityIndicator color={Colors.primary} style={styles.waiting} />
        ) : total === 0 ? (
          <View style={styles.empty}>
            <Text style={styles.emptyTitle}>No documents yet</Text>
            <Text style={styles.words}>
              {vehicle
                ? 'Keep its receipts, warrants, registration and insurance here.'
                : 'Keep receipts, warranties, manuals and insurance here, with the item each one is for.'}
            </Text>
          </View>
        ) : (
          <>
            {toCheck > 0 && !only ? (
              <RecordRow
                picture={iconPicture('mail')}
                title="Check your papers"
                detail={`${toCheck} from your email`}
                onPress={() => navigation.navigate('CheckPapers')}
              />
            ) : null}
            {shown > 0 ? (
              <View style={styles.count}>
                <Text style={styles.countWords}>
                  {only ? DOCUMENT_KIND_PLURALS[only] : `${shown} ${shown === 1 ? 'document' : 'documents'}`}
                </Text>
                {kinds.length > 1 ? <LinkButton label="Choose a type" onPress={() => setChoosing(true)} /> : null}
              </View>
            ) : null}
            {documentsByMonth(everything).map((month) => (
              <View key={month.title} style={styles.month}>
                <Text style={styles.monthTitle} accessibilityRole="header">{month.title}</Text>
                {month.documents.map((d) => ('path' in d ? <PaperRow key={d.path} paper={d} tag /> : (
                  <ListedDocumentRow
                    key={d.id}
                    document={d}
                    about={vehicle?.id}
                    onPress={() => open(d.id)}
                    onSort={() => open(d.id, true)}
                  />
                )))}
              </View>
            ))}
            {looseFound.length > 0 ? (
              <Section title="No details yet" first={toCheck + listed.length + ours.length === 0}>
                {looseFound.map((one) => (
                  <LooseFileRow
                    key={one.path}
                    path={one.path}
                    thing={one.thing}
                    onOpen={() => openFile(one.path)}
                    onDetails={() => setDetailing(one)}
                  />
                ))}
              </Section>
            ) : null}
            {toCheck + shown === 0 ? (
              <Text style={styles.words}>Nothing found for “{query.trim()}”.</Text>
            ) : null}
          </>
        )}
        {documents !== null && !vehicle && !query && documentEmailEnabled() ? (
          <View style={styles.email}>
            <RecordRow
              picture={iconPicture('mail')}
              title="Papers from your email"
              detail="Find old ones, or forward new ones"
              onPress={() => navigation.navigate('FindPapers')}
            />
          </View>
        ) : null}
      </ScrollView>

      <Sheet visible={choosing} title="Choose a type" onClose={() => setChoosing(false)}>
        <View>
          {([null, ...kinds] as (DocumentKind | null)[]).map((one) => (
            <RecordRow
              key={one ?? 'all'}
              title={one ? DOCUMENT_KIND_PLURALS[one] : 'All types'}
              selected={only === one}
              onPress={() => {
                setKind(one);
                setChoosing(false);
              }}
            />
          ))}
        </View>
      </Sheet>
      {adding.sheets}
      {/* The details of a file already on an item. */}
      {activeProperty ? (
        <AddDocumentSheet
          visible={!!detailing}
          householdId={activeProperty.householdId}
          propertyId={activeProperty.id}
          things={subjectsOf(things)}
          about={vehicle}
          locations={locations}
          file={detailing}
          onClose={() => setDetailing(null)}
          onAdded={() => {
            setDetailing(null);
            showToast('Saved');
            void load();
          }}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  content: { paddingHorizontal: GUTTER, flexGrow: 1 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  title: {
    flex: 1, minWidth: 0, fontSize: 30, lineHeight: 35, letterSpacing: -0.6, fontWeight: Typography.bold,
    color: Colors.textPrimary,
  },
  waiting: { marginTop: 48 },
  email: { marginTop: 24 },
  search: {
    flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 12, paddingLeft: 14, borderRadius: 28,
    borderWidth: 1, borderColor: Colors.hairline,
  },
  searchOn: { borderColor: Colors.primary },
  searchBox: {
    flex: 1, minWidth: 0, minHeight: MIN_TOUCH_TARGET, paddingHorizontal: 8, borderRadius: 12, fontSize: 16,
    color: Colors.textPrimary,
  },
  count: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, minHeight: 48, marginTop: 8 },
  countWords: { flexShrink: 1, fontSize: 16, lineHeight: 22, color: Colors.textMuted },
  month: { marginBottom: 18 },
  monthTitle: { fontSize: 18, lineHeight: 24, fontWeight: Typography.bold, color: Colors.textPrimary },
  empty: { borderTopWidth: 1, borderTopColor: Colors.hairline, marginTop: GUTTER, paddingTop: GUTTER, gap: 6 },
  emptyTitle: { fontSize: 20, lineHeight: 26, fontWeight: Typography.bold, color: Colors.textPrimary },
  words: { fontSize: 16, lineHeight: 22, color: Colors.textPrimary },
});
