import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, View,
} from 'react-native';
import { RouteProp, useNavigation, useRoute } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';

import { dayKey, formatExactDate, snagHeadline } from '@snag/supabase-queries';
import { jobUrl } from '@snag/integrations/links';
import ConfirmDialog from '@snag/app-core/components/ConfirmDialog';
import EditSnagSheet from '@snag/app-core/components/EditSnagSheet';
import EmptyState from '@snag/app-core/components/EmptyState';
import Icon from '@snag/app-core/components/Icon';
import JobNotes from '@snag/app-core/components/JobNotes';
import LinkAssetsSheet from '@snag/app-core/components/LinkAssetsSheet';
import RepeatSheet from '@snag/app-core/components/RepeatSheet';
import ScreenHeader from '@snag/app-core/components/ScreenHeader';
import Sheet from '@snag/app-core/components/Sheet';
import { Text } from '@snag/app-core/components/Text';
import { Colors, MIN_TOUCH_TARGET, Typography } from '@snag/app-core/constants/theme';
import { useCreateRoom } from '@snag/app-core/hooks/useCreateRoom';
import { useHousehold } from '@snag/app-core/hooks/useHousehold';
import { useJobPhotos } from '@snag/app-core/hooks/useJobPhotos';
import { useKeyboardInset } from '@snag/app-core/hooks/useKeyboardInset';
import { useToast } from '@snag/app-core/hooks/useToast';
import { showAlert } from '@snag/app-core/lib/alert';
import { openUrl } from '@snag/app-core/lib/openUrl';
import {
  deleteSnag, deleteStoredFiles, getComments, getSnag, getThings, setSnagStatus, setSnagThings, updateSnag,
} from '@snag/app-core/lib/supabase';

import MarkDoneSheet from '../components/MarkDoneSheet';
import { DueText, Foot, GUTTER, iconPicture, LinkButton, RecordRow, Section, SolidButton } from '../components/RecordParts';
import SetDateSheet from '../components/SetDateSheet';
import { useVehicles } from '../hooks/useVehicles';
import { itemPicture, itemsOf } from '../lib/record';
import { howOften } from '../lib/upkeep';
import { vehicleJobTitle } from '../lib/vehicles';
import type { Comment, RootStackParamList, Snag, Thing } from '../types';

const DAY_MS = 86_400_000;
const reason = (err: unknown) => (err instanceof Error ? err.message : 'Please try again.');

/**
 * One job that comes round: how often, when it is next due, what it is about
 * and what was said last time.
 *
 * **It is the issue page's rows with the issue left out.** No shopping list and
 * no status: a job here is always waiting for its next date. *Mark done* asks
 * what every other one asks and rolls the date forward, and *Stop doing this* is the one way a
 * job leaves — it clears the repeat and then finishes it, so its notes stay on
 * the record. Clearing the repeat alone would leave a job that never comes
 * round sitting in a list of things that do.
 */
export default function UpkeepDetailScreen() {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { params } = useRoute<RouteProp<RootStackParamList, 'UpkeepDetail'>>();
  const keyboard = useKeyboardInset();
  const { profile, locations } = useHousehold();
  const { showToast } = useToast();
  const createRoom = useCreateRoom();
  const { vehicles } = useVehicles();

  const [job, setJob] = useState<Snag | null>(null);
  const [comments, setComments] = useState<Comment[]>([]);
  const [noteWaiting, setNoteWaiting] = useState(false);
  const [busy, setBusy] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [editing, setEditing] = useState(false);
  const [repeating, setRepeating] = useState(false);
  const [confirming, setConfirming] = useState<'stop' | 'delete' | null>(null);
  const [things, setThings] = useState<Thing[] | null>(null);
  const [picking, setPicking] = useState(false);
  const [finishing, setFinishing] = useState(false);
  const [dating, setDating] = useState(false);

  const load = useCallback(async () => {
    try {
      const [next, said] = await Promise.all([getSnag(params.snagId), getComments(params.snagId)]);
      setJob(next);
      setComments(said);
    } catch (err: unknown) {
      showAlert("Couldn't load that", err instanceof Error ? err.message : 'It may have been deleted.');
      navigation.goBack();
    }
  }, [params.snagId, navigation]);
  useEffect(() => { void load(); }, [load]);

  const photos = useJobPhotos({
    snagId: params.snagId, snag: job, setSnag: setJob, busy, setBusy, navigation, onSayWhatsWrong: () => setEditing(true),
  });

  /** One write, with the page showing what came back. False when it was refused, and said. */
  async function write(title: string, act: () => Promise<Snag>): Promise<Snag | null> {
    setBusy(true);
    try {
      const next = await act();
      setJob(next);
      return next;
    } catch (err: unknown) {
      showAlert(title, reason(err));
      return null;
    } finally {
      setBusy(false);
    }
  }

  async function openItems() {
    if (!job) return;
    setPicking(true);
    if (things) return;
    // Never fatal: the picker says there is nothing to choose from.
    setThings(itemsOf(await getThings(job.propertyId).catch(() => [])));
  }

  /**
   * How often. A date already set is left alone, and a job with none gets one a
   * cycle out. **Rearranging is not starting**: a date or a repeat moves a job
   * to *doing* on the server, so one that was open is put back.
   */
  async function pickRepeat(days: number | null) {
    if (!job || days === null || (job.repeatDays === days && job.dueAt)) return;
    setBusy(true);
    try {
      let next = await updateSnag(job.id, {
        repeatDays: days,
        dueAt: job.dueAt ?? new Date(Date.now() + days * DAY_MS).toISOString(),
      });
      if (job.status === 'open' && next.status === 'doing') next = await setSnagStatus(job.id, 'open');
      setJob(next);
    } finally {
      setBusy(false);
    }
  }

  /** The repeat goes first, or finishing would roll the job forward again. */
  async function stop() {
    setConfirming(null);
    if (!job) return;
    const next = await write("Couldn't stop that", async () => {
      await updateSnag(job.id, { repeatDays: null, dueAt: null });
      return setSnagStatus(job.id, 'done');
    });
    if (!next) return;
    showToast('Stopped. Its notes are kept.');
    navigation.goBack();
  }

  async function remove() {
    setConfirming(null);
    if (!job) return;
    try {
      const files = job.photoPaths;
      await deleteSnag(job.id);
      await deleteStoredFiles(files);
      showToast('Deleted');
      navigation.goBack();
    } catch (err: unknown) {
      showAlert("Couldn't delete that", reason(err));
    }
  }

  if (!job) {
    return (
      <View style={styles.loading}>
        <ActivityIndicator size="large" color={Colors.primary} />
      </View>
    );
  }

  // A one-off job is Snag's. This only happens from a link typed or kept.
  if (job.kind === 'issue') {
    return (
      <View style={styles.flex}>
        <ScreenHeader title={job.room ?? 'Job'} onBack={() => navigation.goBack()} />
        <View style={styles.elsewhere}>
          <EmptyState
            icon="open-outline"
            title="This is in Snag"
            message={`${snagHeadline(job)} is a one-off job, which is in the Snag app.`}
            actionLabel="Open it in Snag"
            onAction={() => openUrl(jobUrl(job.id))}
          />
        </View>
      </View>
    );
  }

  const linked = job.linkedThings;
  const stopped = job.status === 'done';
  const vehicle = vehicles.find((one) => linked.some((t) => t.id === one.id));
  const title = vehicleJobTitle(job, vehicles) ?? snagHeadline(job);
  const nextDue = stopped ? 'Stopped' : job.dueAt ? formatExactDate(dayKey(job.dueAt)) : 'No date yet';

  return (
    <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScreenHeader
        title="Service date"
        onBack={() => navigation.goBack()}
        rightSlot={(
          <Pressable
            onPress={() => setMenuOpen(true)}
            style={styles.headerAction}
            accessibilityRole="button"
            accessibilityLabel="More"
          >
            <Icon name="more" size="md" color={Colors.textPrimary} />
          </Pressable>
        )}
      />

      <ScrollView
        contentContainerStyle={[styles.content, keyboard > 0 && { paddingBottom: keyboard + 24 }]}
        keyboardShouldPersistTaps="handled"
      >
        {photos.strip}

        <View style={styles.titleRow}>
          <View style={styles.grow}>
            <Text style={styles.title} accessibilityRole="header">{title}</Text>
            {job.room ? <Text style={styles.detail}>{job.room}</Text> : null}
          </View>
          <Pressable
            onPress={() => setEditing(true)}
            disabled={busy}
            style={styles.titleTap}
            accessibilityRole="button"
            accessibilityLabel="Edit the words or the room"
          >
            <Icon name="edit" size={24} color={Colors.textPrimary} />
          </Pressable>
          <Pressable
            onPress={photos.ask}
            disabled={busy}
            style={styles.titleTap}
            accessibilityRole="button"
            accessibilityLabel="Add a photo"
          >
            <Icon name="camera" size={24} color={Colors.textPrimary} />
          </Pressable>
        </View>

        <View style={styles.pairs}>
          <Pressable
            onPress={() => setRepeating(true)}
            disabled={busy}
            style={styles.pair}
            accessibilityRole="button"
            accessibilityLabel={`How often: ${howOften(job) ?? 'not set'}`}
          >
            <Text style={styles.pairLabel}>How often</Text>
            <Text style={[styles.pairValue, styles.pairLink]}>{(howOften(job) ?? 'Add how often').replace(/^e/, 'E')}</Text>
          </Pressable>
          <View style={styles.pair}>
            <Text style={styles.pairLabel}>Next due</Text>
            <Text style={styles.pairValue}>{stopped ? nextDue : <DueText job={job}>{nextDue}</DueText>}</Text>
          </View>
          {job.lastDoneAt ? (
            <View style={styles.pair}>
              <Text style={styles.pairLabel}>Last done</Text>
              <Text style={styles.pairValue}>{formatExactDate(dayKey(job.lastDoneAt))}</Text>
            </View>
          ) : null}
        </View>

        <JobNotes
          jobId={job.id}
          me={profile.id}
          comments={comments}
          onComments={setComments}
          onWaiting={setNoteWaiting}
        />

        <Section title={vehicle ? 'For' : 'Items'}>
          {linked.map((one) => {
            const model = [one.make, one.model].filter(Boolean).join(' ');
            return (
              <RecordRow
                key={one.id}
                picture={vehicle?.id === one.id ? itemPicture(vehicle) : iconPicture('thing')}
                title={one.name ?? (model || 'An item')}
                detail={one.name ? model || one.room : one.room}
                onPress={() => navigation.navigate('ThingDetail', { thingId: one.id })}
              />
            );
          })}
          {/* A vehicle's date stays its own: the picker holds the home's items. */}
          {!vehicle
            ? <LinkButton label={linked.length > 0 ? 'Change the items' : 'Add an item'} onPress={openItems} /> : null}
        </Section>
      </ScrollView>

      <View style={{ marginBottom: keyboard }}>
        <Foot hint={noteWaiting ? 'Your note is not added yet' : undefined}>
          {stopped ? (
            <SolidButton
              label="Start again"
              disabled={busy}
              onPress={async () => {
                if (await write("Couldn't start that again", () => setSnagStatus(job.id, 'open'))) setRepeating(true);
              }}
            />
          ) : job.dueAt
            ? <SolidButton label="Mark done" disabled={busy} onPress={() => setFinishing(true)} />
            : <SolidButton label="Set date" disabled={busy} onPress={() => setDating(true)} />}
        </Foot>
      </View>

      <Sheet visible={menuOpen} title={title} onClose={() => setMenuOpen(false)}>
        <View>
          {stopped ? null : (
            <RecordRow title="Stop doing this" onPress={() => { setMenuOpen(false); setConfirming('stop'); }} />
          )}
          <RecordRow title="Delete this" onPress={() => { setMenuOpen(false); setConfirming('delete'); }} />
        </View>
      </Sheet>

      {photos.overlays}

      <MarkDoneSheet
        job={finishing ? job : null}
        title={title}
        vehicle={!!vehicle}
        onClose={() => setFinishing(false)}
        onDone={(next) => {
          setFinishing(false);
          setJob(next);
          // One about no item keeps what was done in its notes, which are on this page.
          void load();
        }}
      />
      <SetDateSheet
        job={dating ? job : null}
        title={title}
        onClose={() => setDating(false)}
        onSaved={(next) => {
          setDating(false);
          setJob(next);
          showToast('Saved');
        }}
      />

      <RepeatSheet
        visible={repeating}
        current={job.repeatDays}
        onPick={pickRepeat}
        onClose={() => setRepeating(false)}
        canStop={false}
      />

      <EditSnagSheet
        visible={editing}
        snag={job}
        locations={locations}
        busy={busy}
        onCreateRoom={createRoom}
        onSave={async (update) => {
          setEditing(false);
          await write("Couldn't save that", () => updateSnag(job.id, update));
        }}
        onCancel={() => setEditing(false)}
      />

      <LinkAssetsSheet
        visible={picking}
        things={things ?? []}
        loading={things === null}
        linkedIds={linked.map((one) => one.id)}
        room={job.room}
        locations={locations}
        busy={busy}
        onSave={async (ids) => {
          const next = await write("Couldn't save that", async () => {
            await setSnagThings(job.id, ids);
            return getSnag(job.id);
          });
          if (next) setPicking(false);
        }}
        onCancel={() => setPicking(false)}
      />

      <ConfirmDialog
        visible={confirming === 'stop'}
        title="Stop doing this?"
        message="It won't come round again. Its notes and photos are kept."
        confirmLabel="Stop"
        onConfirm={stop}
        onCancel={() => setConfirming(null)}
      />
      <ConfirmDialog
        visible={confirming === 'delete'}
        title="Delete this?"
        message="This deletes its notes and photos too."
        confirmLabel="Delete"
        destructive
        onConfirm={remove}
        onCancel={() => setConfirming(null)}
      />
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, backgroundColor: Colors.background },
  loading: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: Colors.background },
  elsewhere: { flex: 1, justifyContent: 'center', paddingHorizontal: GUTTER },
  headerAction: {
    width: MIN_TOUCH_TARGET, height: MIN_TOUCH_TARGET, alignItems: 'center', justifyContent: 'center',
  },
  content: { paddingHorizontal: GUTTER, paddingTop: 18, paddingBottom: 40, gap: 8 },
  titleRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 4 },
  grow: { flex: 1, minWidth: 0 },
  title: { fontSize: 28, lineHeight: 33, letterSpacing: -0.5, fontWeight: Typography.bold, color: Colors.textPrimary },
  detail: { fontSize: 16, lineHeight: 22, color: Colors.textMuted, marginTop: 4 },
  titleTap: { width: MIN_TOUCH_TARGET, minHeight: MIN_TOUCH_TARGET, alignItems: 'center', justifyContent: 'center' },
  pairs: { marginTop: 8 },
  pair: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 16, minHeight: MIN_TOUCH_TARGET,
  },
  pairLabel: { fontSize: 16, lineHeight: 22, color: Colors.textPrimary },
  pairValue: { flexShrink: 1, textAlign: 'right', fontSize: 16, lineHeight: 22, fontWeight: Typography.semibold, color: Colors.textPrimary },
  pairLink: { color: Colors.primary },
});
