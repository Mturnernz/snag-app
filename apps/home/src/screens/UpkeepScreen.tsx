import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';

import { snagHeadline } from '@snag/supabase-queries';
import EmptyState from '@snag/app-core/components/EmptyState';
import ScreenHeader from '@snag/app-core/components/ScreenHeader';
import { Colors, Spacing } from '@snag/app-core/constants/theme';
import { useCreateRoom } from '@snag/app-core/hooks/useCreateRoom';
import { useHousehold } from '@snag/app-core/hooks/useHousehold';
import { useOnReturn } from '@snag/app-core/hooks/useOnReturn';
import { useToast } from '@snag/app-core/hooks/useToast';
import { RETURN_RELOAD_MS } from '@snag/app-core/lib/foreground';
import { createSnag, getSnags } from '@snag/app-core/lib/supabase';

import AddUpkeepSheet, { type NewUpkeep } from '../components/AddUpkeepSheet';
import MarkDoneSheet from '../components/MarkDoneSheet';
import { AddFoot, DueText, HomeChips, LinkButton, OutlineButton, RecordRow, Section } from '../components/RecordParts';
import SetDateSheet from '../components/SetDateSheet';
import { useAdd } from '../hooks/useAdd';
import { useVehicles } from '../hooks/useVehicles';
import { vehicleJobTitle } from '../lib/vehicles';
import { dueWords, howOften, upkeepSections } from '../lib/upkeep';
import type { RootStackParamList, Snag } from '../types';

/**
 * What comes round — the gutters, the filters, the smoke alarms — soonest
 * first.
 *
 * Marking one done does not close it: `set_snag_status` rolls the date forward
 * by its repeat and it goes back down the list. There is one scheduling
 * mechanism and it is that one. It asks when, who and what it cost first, as it
 * does on an item (`MarkDoneSheet`).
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
  /** The one being marked done, and the one being given a day. */
  const [finishing, setFinishing] = useState<Snag | null>(null);
  const [dating, setDating] = useState<Snag | null>(null);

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

  const everything = useAdd({ onAdded: load });
  const sections = useMemo(() => upkeepSections(jobs ?? []), [jobs]);

  /** The row as it came back, over any older read still on its way. */
  function put(job: Snag) {
    seq.current += 1;
    setJobs((now) => (now ?? []).map((one) => (one.id === job.id ? job : one)).filter((one) => one.status !== 'done'));
  }
  const isVehicles = (job: Snag | null) => !!job && !!vehicleJobTitle(job, vehicles);

  async function add(job: NewUpkeep) {
    if (!placeId) throw new Error('Add a home before adding a service date.');
    await createSnag({ propertyId: placeId, ...job });
    setAdding(false);
    showToast('Saved');
    await load();
  }

  return (
    <View style={styles.container}>
      <ScreenHeader title="Service dates" onBack={() => navigation.goBack()} />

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
                  detail={(
                    <>
                      {job.dueAt ? <DueText job={job}>{dueWords(job)}</DueText> : null}
                      {[job.dueAt ? '' : null, job.room, howOften(job)].filter((one) => one !== null).join(', ')}
                    </>
                  )}
                  onPress={() => navigation.navigate('UpkeepDetail', { snagId: job.id })}
                  // A sibling of the row's own tap, never inside it.
                  accessory={(
                    <OutlineButton
                      label={job.dueAt ? 'Mark done' : 'Set date'}
                      onPress={() => (job.dueAt ? setFinishing(job) : setDating(job))}
                      accessibilityLabel={job.dueAt ? `Mark ${titleOf(job)} done` : `Set date for ${titleOf(job)}`}
                    />
                  )}
                />
              ))}
            </Section>
          ))
        )}
        {/* For what is no item: the gutters, a chimney. */}
        {sections.length > 0 ? <LinkButton label="Add a service date" onPress={() => setAdding(true)} /> : null}
      </ScrollView>

      <AddFoot onPress={everything.menu} />
      {everything.sheets}

      <MarkDoneSheet
        job={finishing}
        title={finishing ? titleOf(finishing) : undefined}
        vehicle={isVehicles(finishing)}
        onClose={() => setFinishing(null)}
        onDone={(job) => {
          setFinishing(null);
          put(job);
        }}
      />
      <SetDateSheet
        job={dating}
        title={dating ? titleOf(dating) : ''}
        onClose={() => setDating(null)}
        onSaved={(job) => {
          setDating(null);
          put(job);
          showToast('Saved');
        }}
      />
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
});
