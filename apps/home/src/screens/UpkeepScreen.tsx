import React, { useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';

import { describeDue, dueState, placeTitle, snagHeadline } from '@snag/supabase-queries';
import EmptyState from '@snag/app-core/components/EmptyState';
import Fab from '@snag/app-core/components/Fab';
import { Group, Row, SectionTitle } from '@snag/app-core/components/Grouped';
import HomePickerSheet from '@snag/app-core/components/HomePickerSheet';
import Icon from '@snag/app-core/components/Icon';
import { Text } from '@snag/app-core/components/Text';
import { Colors, MIN_TOUCH_TARGET, Spacing, Typography } from '@snag/app-core/constants/theme';
import { useCreateRoom } from '@snag/app-core/hooks/useCreateRoom';
import { useEdgeInsets } from '@snag/app-core/hooks/useEdgeInsets';
import { useFirstCapture } from '@snag/app-core/hooks/useFirstCapture';
import { useHousehold } from '@snag/app-core/hooks/useHousehold';
import { useOnReturn } from '@snag/app-core/hooks/useOnReturn';
import { useToast } from '@snag/app-core/hooks/useToast';
import { showAlert } from '@snag/app-core/lib/alert';
import { RETURN_RELOAD_MS } from '@snag/app-core/lib/foreground';
import { createSnag, getSnags, setSnagStatus } from '@snag/app-core/lib/supabase';
import { RouteContext, useDockClearance } from '@snag/app-core/navigation/Dock';

import AddUpkeepSheet, { type NewUpkeep } from '../components/AddUpkeepSheet';
import { doneWords, dueNow, howOften, upkeepSections } from '../lib/upkeep';
import type { RootStackParamList, Snag } from '../types';

/**
 * What comes round — the gutters, the filters, the smoke alarms — soonest
 * first.
 *
 * Marking one done does not close it: `set_snag_status` rolls the date forward
 * by its repeat and it goes back down the list. There is one scheduling
 * mechanism and it is that one; Schedule, behind the calendar here, reads the same rows by date.
 * Nothing here sends anybody anything.
 */
export default function UpkeepScreen() {
  const clearance = useDockClearance();
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const insets = useEdgeInsets();
  const { properties, activeProperty, locations } = useHousehold();
  const createRoom = useCreateRoom();
  const { showToast } = useToast();
  const placeId = activeProperty?.id ?? null;

  const [jobs, setJobs] = useState<Snag[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [adding, setAdding] = useState(false);
  const [ticking, setTicking] = useState<string | null>(null);
  const [placesOpen, setPlacesOpen] = useState(false);

  // An older read landing late must not put back a job just finished.
  const seq = useRef(0);
  const load = useCallback(async () => {
    if (!placeId) return;
    const mine = ++seq.current;
    try {
      const next = await getSnags({ propertyId: placeId, kind: 'upkeep', status: ['open', 'doing'] });
      if (mine !== seq.current) return;
      setJobs(next);
      setFailed(false);
    } catch {
      if (mine === seq.current) setFailed(true);
    }
  }, [placeId]);

  useEffect(() => {
    setJobs(null);
    void load();
  }, [load]);
  useEffect(() => navigation.addListener('focus', load), [navigation, load]);
  useOnReturn(() => {
    if (navigation.isFocused?.() ?? true) void load();
  }, RETURN_RELOAD_MS);

  // The dock's + on You, and the tour's *Try it*.
  const newJob = (useContext(RouteContext) as { params?: { newJob?: number } } | undefined)?.params?.newJob;
  useEffect(() => {
    if (newJob) setAdding(true);
  }, [newJob]);
  const firstCapture = useFirstCapture();
  useEffect(() => {
    if (placeId && firstCapture.takeAction(['addUpkeep'])) setAdding(true);
  }, [placeId, firstCapture]);

  const sections = useMemo(() => upkeepSections(jobs ?? []), [jobs]);
  const due = (jobs ?? []).filter((job) => dueNow(job)).length;

  async function finish(job: Snag) {
    if (ticking) return;
    setTicking(job.id);
    seq.current += 1;
    try {
      const updated = await setSnagStatus(job.id, 'done');
      setJobs((now) => (now ?? []).map((one) => (one.id === job.id ? updated : one)));
      showToast(doneWords(updated));
    } catch (err: unknown) {
      showAlert("Couldn't mark that done", err instanceof Error ? err.message : 'Please try again.');
    } finally {
      setTicking(null);
    }
  }

  async function add(job: NewUpkeep) {
    if (!placeId) throw new Error('Add a place before adding upkeep.');
    await createSnag({ propertyId: placeId, ...job });
    setAdding(false);
    showToast('Added');
    await load();
  }

  return (
    <View style={[styles.container, { paddingTop: insets.top }]}>
      <View style={styles.header}>
        <View style={styles.headRow}>
          <Pressable
            onPress={() => setPlacesOpen(true)}
            disabled={properties.length < 2}
            style={styles.place}
            accessibilityRole={properties.length > 1 ? 'button' : undefined}
          >
            <Text style={styles.title} accessibilityRole="header">{placeTitle(activeProperty, properties)}</Text>
            {properties.length > 1 ? <Icon name="chevron-down" size="sm" color={Colors.textMuted} /> : null}
          </Pressable>
          <Pressable
            onPress={() => navigation.navigate('Schedule')}
            style={styles.tick}
            accessibilityRole="button"
            accessibilityLabel="Schedule"
          >
            <Icon name="calendar" size="md" color={Colors.primary} />
          </Pressable>
        </View>
        {jobs && jobs.length > 0 ? (
          <Text style={styles.sub}>{due > 0 ? `${due} due now` : 'Nothing due this week'}</Text>
        ) : null}
      </View>

      <ScrollView
        contentContainerStyle={[
          styles.content,
          { paddingBottom: Math.max(clearance, Spacing.xxxl) + Spacing.lg },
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
        {jobs === null && failed ? (
          <EmptyState
            icon="repeat-outline"
            title="Couldn't load your upkeep"
            message="Check your connection. Nothing has been lost."
            actionLabel="Try again"
            onAction={load}
          />
        ) : jobs === null ? (
          <ActivityIndicator color={Colors.primary} style={styles.waiting} />
        ) : sections.length === 0 ? (
          <EmptyState
            icon="repeat-outline"
            title="Nothing comes round yet"
            message="Gutters, filters, smoke alarm batteries. Say how often, and what is due next sits at the top."
            actionLabel="Add upkeep"
            onAction={() => setAdding(true)}
          />
        ) : (
          sections.map((section) => (
            <View key={section.key} style={styles.section}>
              <SectionTitle title={section.title} count={section.data.length} />
              <Group>
                {section.data.map((job) => (
                  <Row
                    key={job.id}
                    title={snagHeadline(job)}
                    subtitle={[describeDue(job), job.room, howOften(job)].filter(Boolean).join(' · ')}
                    onPress={() => navigation.navigate('UpkeepDetail', { snagId: job.id })}
                    leading={dueState(job) === 'overdue'
                      ? <Icon name="alert-circle-outline" size="md" color={Colors.due.overdueFg} />
                      : undefined}
                    // A sibling of the row's own tap, never inside it.
                    accessory={(
                      <Pressable
                        onPress={() => finish(job)}
                        disabled={ticking !== null}
                        style={styles.tick}
                        accessibilityRole="button"
                        accessibilityLabel={`Mark ${snagHeadline(job)} done`}
                      >
                        <Icon
                          name="checkmark-circle-outline"
                          size="lg"
                          color={ticking === job.id ? Colors.chevron : Colors.primary}
                        />
                      </Pressable>
                    )}
                  />
                ))}
              </Group>
            </View>
          ))
        )}
      </ScrollView>

      <Fab onPress={() => setAdding(true)} accessibilityLabel="Add upkeep" />

      <AddUpkeepSheet
        visible={adding}
        locations={locations}
        onAdd={add}
        onCreateRoom={createRoom}
        onClose={() => setAdding(false)}
      />
      <HomePickerSheet visible={placesOpen} onClose={() => setPlacesOpen(false)} />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  header: { paddingHorizontal: Spacing.lg, paddingTop: Spacing.md },
  headRow: { flexDirection: 'row', alignItems: 'center' },
  place: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: Spacing.xs },
  title: {
    fontSize: Typography.largeTitle, lineHeight: 41, minHeight: 41, fontWeight: Typography.bold,
    color: Colors.textPrimary, letterSpacing: -0.4,
  },
  sub: { fontSize: Typography.sm, color: Colors.textMuted },
  content: { padding: Spacing.lg, gap: Spacing.xl, flexGrow: 1 },
  section: { gap: Spacing.sm },
  waiting: { marginTop: Spacing.xxxl },
  tick: {
    width: MIN_TOUCH_TARGET, height: MIN_TOUCH_TARGET, alignItems: 'center', justifyContent: 'center',
  },
});
