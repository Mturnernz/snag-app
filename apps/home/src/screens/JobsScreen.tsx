import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';

import { areaWord, shoppingCount, snagHeadline, snagsWithNewNotes, type NoteStamp } from '@snag/supabase-queries';
import EmptyState from '@snag/app-core/components/EmptyState';
import Icon from '@snag/app-core/components/Icon';
import { Text } from '@snag/app-core/components/Text';
import { Colors, Typography } from '@snag/app-core/constants/theme';
import { useEdgeInsets } from '@snag/app-core/hooks/useEdgeInsets';
import { useHousehold } from '@snag/app-core/hooks/useHousehold';
import { useOnReturn } from '@snag/app-core/hooks/useOnReturn';
import { NEW_VISIT_MS, RETURN_RELOAD_MS } from '@snag/app-core/lib/foreground';
import { getNotesSince, getSnags, getThings, markListSeen } from '@snag/app-core/lib/supabase';
import { useDockClearance } from '@snag/app-core/navigation/Dock';

import JobRow from '../components/JobRow';
import MarkDoneSheet from '../components/MarkDoneSheet';
import {
  DueText, GUTTER, HomeChips, iconPicture, LinkButton, PillButton, RecordRow, Section, Tick,
} from '../components/RecordParts';
import { useJobs } from '../hooks/useJobs';
import { useNewJob } from '../hooks/useNewJob';
import { useVehicles } from '../hooks/useVehicles';
import { jobPicture, jobsByRoom, jobsFor } from '../lib/jobs';
import { dueNow, dueWords } from '../lib/upkeep';
import { vehicleJobTitle } from '../lib/vehicles';
import type { RootStackParamList, Snag, Thing } from '../types';

/**
 * What needs doing: the jobs Snag lists, in Snag Home (the owner's decision).
 *
 * What the other person added or wrote comes first, because nothing is sent to
 * anybody's phone. Then the service dates that are due, at every home, and then
 * the jobs a room at a time. A tick finishes one and offers *Undo*.
 *
 * With a boat, car or caravan chosen along the top, only its own.
 */
export default function JobsScreen() {
  const clearance = useDockClearance();
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const insets = useEdgeInsets();
  const { activeProperty, locations, profile, properties } = useHousehold();
  const { vehicles, vehicle, show } = useVehicles();
  const placeId = activeProperty?.id ?? null;
  const { jobs: all, urls, failed, load, finish } = useJobs(placeId, navigation);
  const newJob = useNewJob();
  const [refreshing, setRefreshing] = useState(false);

  /** Only for a vehicle kept inside a home, whose jobs are told apart by what they are about. */
  const [things, setThings] = useState<Thing[]>([]);
  useEffect(() => {
    let live = true;
    setThings([]);
    if (placeId) getThings(placeId).then((rows) => { if (live) setThings(rows); }, () => {});
    return () => { live = false; };
  }, [placeId]);
  const jobs = useMemo(() => jobsFor(all ?? [], vehicle, things), [all, vehicle, things]);

  // Every home's, because something due at the other one is still due.
  const [dates, setDates] = useState<Snag[]>([]);
  const loadDates = useCallback(async () => {
    try {
      setDates(await getSnags({ kind: 'upkeep', status: ['open', 'doing'] }));
    } catch {
      // Never fatal: the jobs are still the jobs.
    }
  }, []);
  useEffect(() => { void loadDates(); }, [loadDates]);
  useEffect(() => navigation.addListener('focus', loadDates), [navigation, loadDates]);
  const due = useMemo(
    () => dates.filter((job) => dueNow(job)).sort((a, b) => a.dueAt!.localeCompare(b.dueAt!)),
    [dates],
  );
  const [finishing, setFinishing] = useState<Snag | null>(null);
  const dueTitle = (job: Snag) => vehicleJobTitle(job, vehicles) ?? snagHeadline(job);

  /** A service belongs to an item, so it opens there; anything else opens on its own page. */
  function openDate(job: Snag) {
    const about = job.linkedThings[0];
    const its = vehicles.find((one) => job.linkedThings.some((t) => t.id === one.id));
    if (its) {
      show(its);
      navigation.navigate('Main', { screen: 'House' });
    } else if (about) navigation.navigate('ThingDetail', { thingId: about.id });
    else navigation.navigate('UpkeepDetail', { snagId: job.id });
  }

  /**
   * When this list was last looked at, here or in Snag. Stamped once a visit:
   * on every focus, opening a job and coming back would empty *New*.
   */
  const [since, setSince] = useState<string | null>(null);
  const [notes, setNotes] = useState<NoteStamp[]>([]);
  const stamped = useRef(false);
  useEffect(() => {
    if (stamped.current) return;
    stamped.current = true;
    markListSeen().then(setSince, () => {});
  }, []);
  useEffect(() => {
    if (since) getNotesSince(since).then(setNotes, () => {});
  }, [since, all]);
  useOnReturn((awayMs) => {
    if (!(navigation.isFocused?.() ?? true)) return;
    void loadDates();
    if (awayMs >= NEW_VISIT_MS) markListSeen().then(setSince, () => {});
  }, RETURN_RELOAD_MS);

  const written = useMemo(() => snagsWithNewNotes(notes, profile.id, since), [notes, profile.id, since]);
  const added = (job: Snag) => !!since && job.reporterId !== profile.id && job.createdAt > since;
  const fresh = jobs.filter((job) => added(job) || written.has(job.id));
  const rest = jobsByRoom(jobs.filter((job) => !fresh.includes(job)), locations);
  // One trip to the shop, whatever each thing is for.
  const toBuy = shoppingCount(all ?? []);

  const open = (job: Snag) => navigation.navigate('Job', { snagId: job.id });
  const placeOf = (job: Snag) => (properties.length > 1 && !vehicleJobTitle(job, vehicles)
    ? properties.find((home) => home.id === job.propertyId)?.name : null);

  const sections = [
    fresh.length > 0 && { title: 'New', rows: fresh.map((job) => (
      <JobRow
        key={job.id}
        job={job}
        urls={urls}
        room
        news={added(job) ? `from ${job.reporterName}` : 'new note'}
        onPress={() => open(job)}
        onDone={() => { void finish(job); }}
      />
    )) },
    due.length > 0 && { title: 'Service dates due', rows: due.map((job) => (
      <RecordRow
        key={job.id}
        picture={jobPicture({ ...job, photoPaths: [] }, vehicles)}
        title={dueTitle(job)}
        detail={<><DueText job={job}>{dueWords(job)}</DueText>{placeOf(job) ?? job.room ? `, ${placeOf(job) ?? job.room}` : ''}</>}
        accessibilityLabel={[dueTitle(job), dueWords(job), placeOf(job) ?? job.room].filter(Boolean).join(', ')}
        onPress={() => openDate(job)}
        accessory={<Tick onPress={() => setFinishing(job)} accessibilityLabel={`Mark ${dueTitle(job)} done`} />}
      />
    )) },
    ...rest.map(({ key, room, jobs: here }) => ({
      // One heading over everything, when nothing has a room, would say nothing.
      title: room ?? (rest.length === 1 && vehicle ? 'To do' : `Not in ${areaWord(activeProperty?.kind) === 'area' ? 'an area' : 'a room'}`),
      key,
      rows: here.map((job) => (
        <JobRow key={job.id} job={job} urls={urls} onPress={() => open(job)} onDone={() => { void finish(job); }} />
      )),
    })),
  ].filter((one): one is { title: string; rows: React.JSX.Element[] } => !!one);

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
              await Promise.all([load(), loadDates()]);
              setRefreshing(false);
            }}
            tintColor={Colors.primary}
          />
        )}
      >
        <View style={styles.header}>
          <Text style={styles.title} accessibilityRole="header">Jobs</Text>
          <PillButton
            label="New job"
            onPress={() => { void newJob.start({ thing: vehicle }); }}
            // For a desktop, or somebody who knows they want to type.
            onLongPress={() => newJob.type({ thing: vehicle })}
          />
        </View>
        <HomeChips flush />

        {all === null && failed ? (
          <EmptyState
            icon="wrench"
            title="Couldn't load your jobs"
            message="Check your connection. Nothing has been lost."
            actionLabel="Try again"
            onAction={load}
          />
        ) : all === null ? (
          // Never *0 to do* before anybody has looked.
          <ActivityIndicator color={Colors.primary} style={styles.waiting} accessibilityLabel="Loading" />
        ) : (
          <>
            {jobs.length > 0 ? <Text style={styles.count}>{`${jobs.length} to do`}</Text> : null}
            {toBuy > 0 ? (
              <View style={styles.buy}>
                <RecordRow
                  lead={<Icon name="cart" size={23} color={Colors.textPrimary} />}
                  title={`${toBuy} to buy`}
                  onPress={() => navigation.navigate('ToBuy')}
                />
              </View>
            ) : null}
            {jobs.length === 0 ? (
              <View style={styles.empty}>
                <Text style={styles.emptyTitle}>Nothing needs doing</Text>
                <Text style={styles.words}>Take a photo of something broken, and it waits here until it is fixed.</Text>
              </View>
            ) : null}
            {sections.map(({ title, rows }, index) => (
              <Section key={title} title={title} first={index === 0 && jobs.length > 0}>{rows}</Section>
            ))}
            <View style={styles.more}>
              <LinkButton label="Finished jobs" onPress={() => navigation.navigate('FinishedJobs')} />
              {jobs.length > 0 ? (
                <LinkButton label="Send jobs for a quote" onPress={() => navigation.navigate('SendJobs')} />
              ) : null}
            </View>
          </>
        )}
      </ScrollView>

      {newJob.sheets}
      <MarkDoneSheet
        job={finishing}
        title={finishing ? dueTitle(finishing) : undefined}
        vehicle={!!finishing && !!vehicleJobTitle(finishing, vehicles)}
        onClose={() => setFinishing(null)}
        onDone={(job) => {
          setFinishing(null);
          setDates((now) => now.map((one) => (one.id === job.id ? job : one)));
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  content: { paddingHorizontal: GUTTER, flexGrow: 1 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  title: {
    flexShrink: 1, fontSize: 30, lineHeight: 35, letterSpacing: -0.6, fontWeight: Typography.bold, color: Colors.textPrimary,
  },
  waiting: { marginTop: 48 },
  count: { fontSize: 16, lineHeight: 22, color: Colors.textMuted, marginTop: 10, marginBottom: 10 },
  buy: {
    borderTopWidth: 1, borderBottomWidth: 1, borderColor: Colors.hairline, marginBottom: 18,
  },
  more: { borderTopWidth: 1, borderTopColor: Colors.hairline, marginTop: GUTTER, paddingTop: 10 },
  empty: { marginTop: 24, gap: 4 },
  emptyTitle: { fontSize: 20, lineHeight: 26, fontWeight: Typography.bold, color: Colors.textPrimary },
  words: { fontSize: 16, lineHeight: 22, color: Colors.textPrimary },
});
