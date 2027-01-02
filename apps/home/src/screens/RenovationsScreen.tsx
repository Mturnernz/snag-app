import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';

import { renovationCosts, type Renovation } from '@snag/supabase-queries';
import EmptyState from '@snag/app-core/components/EmptyState';
import { Text } from '@snag/app-core/components/Text';
import { Colors, Typography } from '@snag/app-core/constants/theme';
import { useEdgeInsets } from '@snag/app-core/hooks/useEdgeInsets';
import { useHousehold } from '@snag/app-core/hooks/useHousehold';
import { useOnReturn } from '@snag/app-core/hooks/useOnReturn';
import { RETURN_RELOAD_MS } from '@snag/app-core/lib/foreground';
import { getFileUrls } from '@snag/app-core/lib/supabase';
import { useDockClearance } from '@snag/app-core/navigation/Dock';
import { renovations } from '@snag/integrations';

import PictureView from '../components/PictureView';
import { GUTTER, HomeChips, OutlineButton, RecordRow, Section } from '../components/RecordParts';
import RenovationSheet from '../components/RenovationSheet';
import { dollars, renovationPicture, toPayWords } from '../lib/renovations';
import type { RootStackParamList } from '../types';

/** This home's renovations: the ones underway as cards, then what is planned and what is finished. */
export default function RenovationsScreen() {
  const clearance = useDockClearance();
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const insets = useEdgeInsets();
  const { activeProperty } = useHousehold();
  const placeId = activeProperty?.id ?? null;
  const [all, setAll] = useState<Renovation[] | null>(null);
  const [urls, setUrls] = useState<Record<string, string>>({});
  const [failed, setFailed] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [adding, setAdding] = useState(false);

  const seq = useRef(0);
  const load = useCallback(async () => {
    if (!placeId) return;
    const mine = ++seq.current;
    try {
      const rows = await renovations.list(placeId);
      if (mine !== seq.current) return;
      setAll(rows);
      setFailed(false);
      const covers = rows.flatMap((one) => one.project.photoPaths.slice(0, 1));
      const signed = covers.length > 0 ? await getFileUrls(covers).catch(() => ({})) : {};
      if (mine === seq.current) setUrls(signed);
    } catch {
      if (mine === seq.current) setFailed(true);
    }
  }, [placeId]);
  useEffect(() => {
    setAll(null);
    void load();
  }, [load]);
  // The first time it is in front is the read above.
  const first = useRef(true);
  useEffect(() => navigation.addListener('focus', () => {
    if (first.current) first.current = false;
    else void load();
  }), [navigation, load]);
  useOnReturn(() => { if (navigation.isFocused?.() ?? true) void load(); }, RETURN_RELOAD_MS);

  const open = (projectId: string) => navigation.navigate('Renovation', { projectId });
  const at = (status: Renovation['project']['status']) => (all ?? []).filter((one) => one.project.status === status);
  const pictureOf = ({ project, rooms }: Renovation) => renovationPicture(project.name, rooms, project.photoPaths[0] ?? null);
  const row = (one: Renovation) => {
    const { total } = renovationCosts(one);
    const picture = pictureOf(one);
    return (
      <RecordRow
        key={one.project.id}
        picture={picture}
        url={urls[picture.path ?? '']}
        title={one.project.name}
        amount={total === null ? null : dollars(total)}
        accessibilityLabel={[one.project.name, total === null ? null : dollars(total)].filter(Boolean).join(', ')}
        onPress={() => open(one.project.id)}
      />
    );
  };
  const sections = [{ title: 'Planned', rows: at('planned') }, { title: 'Finished', rows: at('done') }]
    .filter((one) => one.rows.length > 0);

  return (
    <View style={styles.container}>
      <ScrollView
        contentContainerStyle={[
          styles.content, { paddingTop: insets.top + 24, paddingBottom: Math.max(clearance, 64) + GUTTER },
        ]}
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
          <Text style={styles.title} accessibilityRole="header">Renovations</Text>
        </View>
        <HomeChips flush homesOnly />

        {all === null && failed ? (
          <EmptyState
            icon="projects"
            title="Couldn't load your renovations"
            message="Check your connection. Nothing has been lost."
            actionLabel="Try again"
            onAction={load}
          />
        ) : all === null ? (
          <ActivityIndicator color={Colors.primary} style={styles.waiting} accessibilityLabel="Loading" />
        ) : (
          <>
            {all.length === 0 ? (
              <View style={styles.empty}>
                <Text style={styles.emptyTitle}>No renovations</Text>
                <Text style={styles.words}>Add one to keep its costs, invoices and documents together.</Text>
              </View>
            ) : null}
            {at('underway').map((one) => {
              const picture = pictureOf(one);
              const words = toPayWords(one);
              return (
                <Pressable
                  key={one.project.id}
                  onPress={() => open(one.project.id)}
                  style={styles.card}
                  accessibilityRole="button"
                  accessibilityLabel={[one.project.name, words].filter(Boolean).join(', ')}
                >
                  <PictureView picture={picture} url={urls[picture.path ?? '']} iconSize={48} style={styles.picture} />
                  <Text style={styles.name} numberOfLines={2}>{one.project.name}</Text>
                  {words ? <Text style={styles.detail}>{words}</Text> : null}
                </Pressable>
              );
            })}
            {sections.map(({ title, rows }, index) => (
              <Section key={title} title={title} first={index === 0 && at('underway').length === 0}>{rows.map(row)}</Section>
            ))}
            <View style={styles.add}>
              <OutlineButton label="Add a renovation" full onPress={() => setAdding(true)} />
            </View>
          </>
        )}
      </ScrollView>
      {activeProperty ? (
        <RenovationSheet
          visible={adding}
          propertyId={activeProperty.id}
          onClose={() => setAdding(false)}
          onSaved={(project) => {
            setAdding(false);
            void load();
            open(project.id);
          }}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  content: { paddingHorizontal: GUTTER, flexGrow: 1 },
  header: { minHeight: 48, justifyContent: 'center', marginBottom: 10 },
  title: { fontSize: 30, lineHeight: 35, letterSpacing: -0.6, fontWeight: Typography.bold, color: Colors.textPrimary },
  waiting: { marginTop: 48 },
  card: { marginTop: 8, marginBottom: 12 },
  picture: { height: 196, borderRadius: 20 },
  name: { marginTop: 10, fontSize: 20, lineHeight: 26, fontWeight: Typography.bold, color: Colors.textPrimary },
  detail: { fontSize: 16, lineHeight: 22, color: Colors.textMuted },
  add: { marginTop: GUTTER },
  empty: { marginTop: 24, gap: 4 },
  emptyTitle: { fontSize: 20, lineHeight: 26, fontWeight: Typography.bold, color: Colors.textPrimary },
  words: { fontSize: 16, lineHeight: 22, color: Colors.textPrimary },
});
