import React, { useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';

import {
  isToSort, looseFiles, placeTitle, searchDocuments, searchLooseFiles, type LooseFile,
} from '@snag/supabase-queries';
import EmptyState from '@snag/app-core/components/EmptyState';
import Fab from '@snag/app-core/components/Fab';
import { Group, SectionTitle } from '@snag/app-core/components/Grouped';
import HomePickerSheet from '@snag/app-core/components/HomePickerSheet';
import Icon from '@snag/app-core/components/Icon';
import { Text, TextInput } from '@snag/app-core/components/Text';
import { Colors, MIN_TOUCH_TARGET, Radius, Spacing, Typography } from '@snag/app-core/constants/theme';
import { useEdgeInsets } from '@snag/app-core/hooks/useEdgeInsets';
import { useHousehold } from '@snag/app-core/hooks/useHousehold';
import { useToast } from '@snag/app-core/hooks/useToast';
import { useDockClearance } from '@snag/app-core/navigation/Dock';

import AddDocumentSheet from '../components/AddDocumentSheet';
import { Chip } from '../components/DocumentFields';
import DocumentRow, { LooseFileRow } from '../components/DocumentRow';
import { useDocuments } from '../hooks/useDocuments';
import { openFile } from '../lib/openFile';
import {
  DOCUMENT_KIND_PLURALS, DOCUMENT_KINDS, type DocumentKind, type RootStackParamList,
} from '../types';

/**
 * Receipts, warranties, manuals, policies and council papers.
 *
 * What nobody has said a use for is at the top, under *To sort*: a paper
 * photographed in a hurry is kept, and finding it again is what makes that
 * safe. Files attached to an item before documents had details are listed too,
 * so nothing already kept is missing from here.
 */
export default function DocumentsScreen() {
  const clearance = useDockClearance();
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const insets = useEdgeInsets();
  const { properties, activeProperty, locations } = useHousehold();
  const { showToast } = useToast();
  const { documents, things, failed, load } = useDocuments(activeProperty?.id ?? null, navigation);

  const [query, setQuery] = useState('');
  const [kind, setKind] = useState<DocumentKind | null>(null);
  const [adding, setAdding] = useState(false);
  const [detailing, setDetailing] = useState<LooseFile | null>(null);
  const [placesOpen, setPlacesOpen] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  const all = documents ?? [];
  const kinds = useMemo(
    () => DOCUMENT_KINDS.filter((one) => (documents ?? []).some((d) => d.kind === one)),
    [documents],
  );
  // The last document of a kind may have gone while it was the filter.
  const only = kind && kinds.includes(kind) ? kind : null;
  const found = searchDocuments(all, query).filter((d) => !only || d.kind === only);
  const toSort = found.filter(isToSort);
  const sorted = found.filter((d) => !isToSort(d));
  const loose = looseFiles(things);
  const looseFound = only ? [] : searchLooseFiles(loose, query);
  const total = all.length + loose.length;

  const open = (documentId: string) => navigation.navigate('DocumentDetail', { documentId });

  return (
    <View style={[styles.container, { paddingTop: insets.top }]}>
      <View style={styles.header}>
        <Pressable
          onPress={() => setPlacesOpen(true)}
          disabled={properties.length < 2}
          style={styles.place}
          accessibilityRole={properties.length > 1 ? 'button' : undefined}
        >
          <Text style={styles.title} accessibilityRole="header">{placeTitle(activeProperty, properties)}</Text>
          {properties.length > 1 ? <Icon name="chevron-down" size="sm" color={Colors.textMuted} /> : null}
        </Pressable>
        {documents && total > 0 ? (
          <Text style={styles.sub}>{total === 1 ? '1 document' : `${total} documents`}</Text>
        ) : null}
      </View>

      <ScrollView
        contentContainerStyle={[
          styles.content,
          { paddingBottom: Math.max(clearance, Spacing.xxxl) + Spacing.lg },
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
          <EmptyState
            icon="document"
            title="No documents yet"
            message="Keep receipts, warranties, manuals and insurance here, beside the item they are for."
            actionLabel="Add a document"
            onAction={() => setAdding(true)}
          />
        ) : (
          <>
            <View style={styles.searchRow}>
              <Icon name="search" size="md" color={Colors.textMuted} />
              <TextInput
                style={styles.search}
                value={query}
                onChangeText={setQuery}
                placeholder="Search documents"
                placeholderTextColor={Colors.textMuted}
                autoCorrect={false}
                autoCapitalize="none"
                returnKeyType="search"
                accessibilityLabel="Search documents"
              />
              {query ? (
                <Pressable
                  onPress={() => setQuery('')}
                  style={styles.clear}
                  accessibilityRole="button"
                  accessibilityLabel="Clear the search"
                >
                  <Icon name="close-circle" size="md" color={Colors.textMuted} />
                </Pressable>
              ) : null}
            </View>

            {kinds.length > 1 ? (
              <View style={styles.kinds}>
                <Chip label="All" on={!only} onPress={() => setKind(null)} />
                {kinds.map((one) => (
                  <Chip
                    key={one}
                    label={DOCUMENT_KIND_PLURALS[one]}
                    on={only === one}
                    onPress={() => setKind(only === one ? null : one)}
                  />
                ))}
              </View>
            ) : null}

            {toSort.length > 0 ? (
              <View style={styles.section}>
                <SectionTitle title="To sort" count={toSort.length} />
                <Group>
                  {toSort.map((d) => <DocumentRow key={d.id} document={d} onPress={() => open(d.id)} />)}
                </Group>
              </View>
            ) : null}
            {sorted.length > 0 ? (
              <View style={styles.section}>
                {toSort.length > 0 || looseFound.length > 0
                  ? <SectionTitle title="Sorted" count={sorted.length} /> : null}
                <Group>
                  {sorted.map((d) => <DocumentRow key={d.id} document={d} onPress={() => open(d.id)} />)}
                </Group>
              </View>
            ) : null}
            {looseFound.length > 0 ? (
              <View style={styles.section}>
                <SectionTitle title="No details yet" count={looseFound.length} />
                <Group>
                  {looseFound.map((one) => (
                    <LooseFileRow
                      key={one.path}
                      path={one.path}
                      thing={one.thing}
                      onOpen={() => openFile(one.path)}
                      onDetails={() => setDetailing(one)}
                    />
                  ))}
                </Group>
              </View>
            ) : null}
            {found.length + looseFound.length === 0 ? (
              <Text style={styles.none}>No documents match “{query.trim()}”.</Text>
            ) : null}
          </>
        )}
      </ScrollView>

      <Fab onPress={() => setAdding(true)} accessibilityLabel="Add a document" />

      {activeProperty ? (
        <AddDocumentSheet
          visible={adding || !!detailing}
          householdId={activeProperty.householdId}
          propertyId={activeProperty.id}
          things={things}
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
      <HomePickerSheet visible={placesOpen} onClose={() => setPlacesOpen(false)} />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  header: { paddingHorizontal: Spacing.lg, paddingTop: Spacing.md },
  place: { flexDirection: 'row', alignItems: 'center', gap: Spacing.xs },
  title: {
    fontSize: Typography.largeTitle, lineHeight: 41, minHeight: 41, fontWeight: Typography.bold,
    color: Colors.textPrimary, letterSpacing: -0.4,
  },
  sub: { fontSize: Typography.sm, color: Colors.textMuted },
  content: { padding: Spacing.lg, gap: Spacing.lg, flexGrow: 1 },
  waiting: { marginTop: Spacing.xxxl },
  searchRow: {
    flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, minHeight: MIN_TOUCH_TARGET,
    paddingLeft: Spacing.md, borderRadius: Radius.input, backgroundColor: Colors.sunken,
  },
  search: { flex: 1, minWidth: 0, minHeight: MIN_TOUCH_TARGET, fontSize: Typography.body, color: Colors.textPrimary },
  clear: { width: MIN_TOUCH_TARGET, height: MIN_TOUCH_TARGET, alignItems: 'center', justifyContent: 'center' },
  kinds: { flexDirection: 'row', flexWrap: 'wrap', columnGap: Spacing.sm },
  section: { gap: Spacing.sm },
  none: { fontSize: Typography.body, color: Colors.textMuted, textAlign: 'center', marginTop: Spacing.xl },
});
