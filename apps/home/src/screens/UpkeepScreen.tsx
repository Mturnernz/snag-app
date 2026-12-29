import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';

import { describeDue, snagHeadline } from '@snag/supabase-queries';
import EmptyState from '@snag/app-core/components/EmptyState';
import ScreenHeader from '@snag/app-core/components/ScreenHeader';
import Icon from '@snag/app-core/components/Icon';
import { Colors, MIN_TOUCH_TARGET, Spacing } from '@snag/app-core/constants/theme';
import { useCreateRoom } from '@snag/app-core/hooks/useCreateRoom';
import { useHousehold } from '@snag/app-core/hooks/useHousehold';
import { useOnReturn } from '@snag/app-core/hooks/useOnReturn';
import { useToast } from '@snag/app-core/hooks/useToast';
import { showAlert } from '@snag/app-core/lib/alert';
import { RETURN_RELOAD_MS } from '@snag/app-core/lib/foreground';
import { createSnag, getSnags, setSnagStatus } from '@snag/app-core/lib/supabase';

import AddUpkeepSheet, { type NewUpkeep } from '../components/AddUpkeepSheet';
import { Foot, HomeChips, OutlineButton, RecordRow, Section, SolidButton } from '../components/RecordParts';
import { useVehicles } from '../hooks/useVehicles';
import { vehicleJobTitle } from '../lib/vehicles';
import { doneWords, howOften, upkeepSections } from '../lib/upkeep';
import type { RootStackParamList, Snag } from '../types';

/**
 * What comes round — the gutters, the filters, the smoke alarms — soonest
 * first.
 *
 * Marking one done does not close it: `set_snag_status` rolls the date forward
 * by its repeat and it goes back down the list. There is one scheduling
 * mechanism and it is that one; Schedule, behind the calendar in the header, reads the same rows by date.
 * Nothing here sends anybody anything.
 */
export default function UpkeepScreen() {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { activeProperty, locations } = useHousehold();
  const createRoom = useCreateRoom();
  const { showToast } = useToast();
  const { vehicles } = useVehicles();
  const titleOf = (job: Snag) => vehicleJobTitle(job, vehicles) ?? snagHeadline(job);
  const placeId = activeProperty?.id ?? null;

  const [jobs, setJobs] = useState<Snag[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [adding, setAdding] = useState(false);
  const [ticking, setTicking] = useState<string | null>(null);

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

  const sections = useMemo(() => upkeepSections(jobs ?? []), [jobs]);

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
    if (!placeId) throw new Error('Add a home before adding a service date.');
    await createSnag({ propertyId: placeId, ...job });
    setAdding(false);
    showToast('Saved');
    await load();
  }

  return (
    <View style={styles.container}>
      <ScreenHeader
        title="Service dates"
        onBack={() => navigation.goBack()}
        rightSlot={(
          <Pressable
            onPress={() => navigation.navigate('Schedule')}
            style={styles.tick}
            accessibilityRole="button"
            accessibilityLabel="See them by month"
          >
            <Icon name="calendar" size="md" color={Colors.textPrimary} />
          </Pressable>
        )}
      />

      <ScrollView
        contentContainerStyle={styles.content}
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
        <HomeChips flush homesOnly />
        {jobs === null && failed ? (
          <EmptyState
            icon="repeat-outline"
            title="Couldn't load the service dates"
            message="Check your connection. Nothing has been lost."
            actionLabel="Try again"
            onAction={load}
          />
        ) : jobs === null ? (
          <ActivityIndicator color={Colors.primary} style={styles.waiting} />
        ) : sections.length === 0 ? (
          <EmptyState
            icon="repeat-outline"
            title="No service dates yet"
            message="Such as gutters, filters or a heat pump service. A line appears on the first page when one is due."
            actionLabel="Add a service date"
            onAction={() => setAdding(true)}
          />
        ) : (
          sections.map((section, index) => (
            <Section key={section.key} title={section.title} first={index === 0}>
              {section.data.map((job) => (
                <RecordRow
                  key={job.id}
                  title={titleOf(job)}
                  detail={[describeDue(job), job.room, howOften(job)].filter(Boolean).join(', ')}
                  onPress={() => navigation.navigate('UpkeepDetail', { snagId: job.id })}
                  // A sibling of the row's own tap, never inside it.
                  accessory={(
                    <OutlineButton
                      label="Done"
                      onPress={() => finish(job)}
                      disabled={ticking !== null}
                      accessibilityLabel={`Mark ${titleOf(job)} done`}
                    />
                  )}
                />
              ))}
            </Section>
          ))
        )}
      </ScrollView>

      <Foot hint="Gutters, filters or a heat pump">
        <SolidButton label="Add" onPress={() => setAdding(true)} accessibilityLabel="Add a service date" />
      </Foot>

      <AddUpkeepSheet
        visible={adding}
        locations={locations}
        onAdd={add}
        onCreateRoom={createRoom}
        onClose={() => setAdding(false)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  content: { paddingHorizontal: 20, paddingBottom: Spacing.xl, flexGrow: 1 },
  waiting: { marginTop: Spacing.xxxl },
  tick: { width: MIN_TOUCH_TARGET, height: MIN_TOUCH_TARGET, alignItems: 'center', justifyContent: 'center' },
});
