import React, { useMemo, useState } from 'react';
import { ActivityIndicator, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';

import { isToCheck, isToSort, looseFiles, searchDocuments, searchLooseFiles, type LooseFile } from '@snag/supabase-queries';
import EmptyState from '@snag/app-core/components/EmptyState';
import Icon from '@snag/app-core/components/Icon';
import Sheet from '@snag/app-core/components/Sheet';
import { Text, TextInput } from '@snag/app-core/components/Text';
import { Colors, MIN_TOUCH_TARGET, Typography } from '@snag/app-core/constants/theme';
import { useEdgeInsets } from '@snag/app-core/hooks/useEdgeInsets';
import { useHousehold } from '@snag/app-core/hooks/useHousehold';
import { useToast } from '@snag/app-core/hooks/useToast';
import { useDockClearance } from '@snag/app-core/navigation/Dock';

import AddDocumentSheet from '../components/AddDocumentSheet';
import { DocumentRecordRow, LooseFileRow } from '../components/DocumentRow';
import { NO_OUTLINE } from '../components/noOutline';
import { AddPill, GUTTER, HomeChips, iconPicture, LinkButton, OutlineButton, RecordRow, Section } from '../components/RecordParts';
import EmailDocumentsSheet from '../components/EmailDocumentsSheet';
import { documentEmailEnabled } from '../lib/documentEmail';
import { useDocuments } from '../hooks/useDocuments';
import { useVehicles } from '../hooks/useVehicles';
import { isFinish } from '../lib/finishes';
import { openFile } from '../lib/openFile';
import { isWorkDone, itemsOf, subjectsOf } from '../lib/record';
import { homeDocuments, partsOf, vehicleDocuments } from '../lib/vehicles';
import {
  DOCUMENT_KIND_PLURALS, DOCUMENT_KINDS, type DocumentKind, type RootStackParamList,
} from '../types';

/**
 * Every document for this home: the ones with nothing chosen yet first, then
 * the rest, one type at a time when somebody chooses one.
 *
 * Work somebody typed in is a note about an item and is on that item's page; it
 * has no pages of its own, so it is not listed as a document.
 *
 * With a boat, car or caravan chosen along the top, only what is for it.
 *
 * What is about the whole house, and the account, are rows above the list (the
 * owner's decision; they were under the rooms on Records). They are drawn
 * whatever the documents did: signing out must not wait on a read.
 */
export default function DocumentsScreen() {
  const clearance = useDockClearance();
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const insets = useEdgeInsets();
  const { activeProperty, locations } = useHousehold();
  const { showToast } = useToast();
  const { vehicle } = useVehicles();
  const { documents, things, failed, load } = useDocuments(activeProperty?.id ?? null, navigation);

  const [query, setQuery] = useState('');
  const [typing, setTyping] = useState(false);
  const [kind, setKind] = useState<DocumentKind | null>(null);
  const [choosing, setChoosing] = useState(false);
  const [adding, setAdding] = useState(false);
  const [emailing, setEmailing] = useState(false);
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
  const toSort = found.filter((d) => isToSort(d) && (toCheck === 0 || !isToCheck(d)));
  const sorted = found.filter((d) => !isToSort(d) && (!only || d.kind === only));
  const loose = looseFiles(vehicle ? partsOf(vehicle, things) : itemsOf(things));
  const looseFound = only ? [] : searchLooseFiles(loose, query);
  const total = all.length + loose.length;
  const items = itemsOf(things);
  const searching = query.trim().length > 0;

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
          <Text style={styles.title} accessibilityRole="header">Documents</Text>
          <AddPill onPress={() => setAdding(true)} accessibilityLabel="Add a document" />
        </View>
        <View style={styles.homes}><HomeChips flush /></View>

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
        {searching ? null : (
          <View style={styles.details}>
            {vehicle || !documentEmailEnabled() ? null : (
              <RecordRow
                picture={iconPicture('search')}
                title="Find my house papers"
                detail="Bring in what is already in your email"
                onPress={() => navigation.navigate('FindPapers')}
              />
            )}
            {vehicle ? null : (
              <>
                <RecordRow
                  picture={iconPicture('house')}
                  title="Whole house"
                  detail="Insurance, council papers and facts"
                  onPress={() => navigation.navigate('HouseRoom', { room: null })}
                />
                {items.some(isFinish) ? (
                  <RecordRow
                    picture={iconPicture('paint')}
                    title="Finishes"
                    detail="Paint, tiles and flooring"
                    onPress={() => navigation.navigate('Finishes')}
                  />
                ) : null}
                <RecordRow
                  picture={iconPicture('calendar')}
                  title="Service dates"
                  detail="What is due next, and how often"
                  onPress={() => navigation.navigate('Upkeep')}
                />
              </>
            )}
            {items.length > 0 || vehicle ? (
              <RecordRow
                picture={iconPicture('share')}
                title="Share records"
                detail="For a repair, a claim or a new owner"
                onPress={() => navigation.navigate('ShareRecords')}
              />
            ) : null}
            <RecordRow
              picture={iconPicture('person')}
              title="Account"
              detail="Your name, your household and signing out"
              onPress={() => navigation.navigate('Profile')}
            />
          </View>
        )}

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
            {toSort.length + toCheck > 0 ? (
              <Section title="To sort" first={searching}>
                {toCheck > 0 ? (
                  <RecordRow
                    picture={iconPicture('mail')}
                    title="Check your papers"
                    detail={`${toCheck} from your email`}
                    onPress={() => navigation.navigate('CheckPapers')}
                  />
                ) : null}
                {toSort.map((d) => (
                  <DocumentRecordRow
                    key={d.id}
                    document={d}
                    onPress={() => open(d.id)}
                    accessory={(
                      <OutlineButton label="Sort" accessibilityLabel={`Sort ${d.name}`} onPress={() => open(d.id, true)} />
                    )}
                  />
                ))}
              </Section>
            ) : null}
            {sorted.length > 0 || only ? (
              <Section
                title={only ? DOCUMENT_KIND_PLURALS[only] : 'All types'}
                first={searching && toSort.length === 0}
                action={kinds.length > 1 ? (
                  <LinkButton label="Choose a type" onPress={() => setChoosing(true)} />
                ) : null}
              >
                {sorted.map((d) => <DocumentRecordRow key={d.id} document={d} onPress={() => open(d.id)} />)}
              </Section>
            ) : null}
            {looseFound.length > 0 ? (
              <Section title="No details yet" first={searching && toSort.length + sorted.length === 0}>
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
            {toCheck + toSort.length + sorted.length + looseFound.length === 0 ? (
              <Text style={styles.words}>Nothing found for “{query.trim()}”.</Text>
            ) : null}
          </>
        )}
        {documents !== null && !vehicle && !query && documentEmailEnabled() ? (
          <View style={styles.email}>
            <RecordRow
              picture={iconPicture('mail')}
              title="Add documents by email"
              detail="Forward receipts and manuals"
              onPress={() => setEmailing(true)}
            />
          </View>
        ) : null}
      </ScrollView>
      {activeProperty ? (
        <EmailDocumentsSheet visible={emailing} home={activeProperty} onClose={() => setEmailing(false)} />
      ) : null}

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
      {activeProperty ? (
        <AddDocumentSheet
          visible={adding || !!detailing}
          householdId={activeProperty.householdId}
          propertyId={activeProperty.id}
          things={subjectsOf(things)}
          about={vehicle}
          locations={locations}
          file={detailing}
          onClose={() => {
            setAdding(false);
            setDetailing(null);
          }}
          onAdded={() => {
            setAdding(false);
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
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, marginBottom: 12 },
  title: {
    flex: 1, minWidth: 0, fontSize: 30, lineHeight: 35, letterSpacing: -0.6, fontWeight: Typography.bold,
    color: Colors.textPrimary,
  },
  homes: { marginHorizontal: -GUTTER },
  waiting: { marginTop: 48 },
  email: { marginTop: 24 },
  search: {
    flexDirection: 'row', alignItems: 'center', gap: 4, marginBottom: 4, paddingLeft: 14, borderRadius: 28,
    borderWidth: 1, borderColor: Colors.hairline,
  },
  searchOn: { borderColor: Colors.primary },
  searchBox: {
    flex: 1, minWidth: 0, minHeight: MIN_TOUCH_TARGET, paddingHorizontal: 8, borderRadius: 12, fontSize: 16,
    color: Colors.textPrimary,
  },
  details: { paddingTop: 4 },
  empty: { borderTopWidth: 1, borderTopColor: Colors.hairline, marginTop: GUTTER, paddingTop: GUTTER, gap: 6 },
  emptyTitle: { fontSize: 20, lineHeight: 26, fontWeight: Typography.bold, color: Colors.textPrimary },
  words: { fontSize: 16, lineHeight: 22, color: Colors.textPrimary },
});
