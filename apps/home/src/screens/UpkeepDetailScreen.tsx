import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, View,
} from 'react-native';
import { RouteProp, useNavigation, useRoute } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';

import { dayKey, dueState, formatDayFirst, snagHeadline } from '@snag/supabase-queries';
import { jobUrl } from '@snag/integrations/links';
import Button from '@snag/app-core/components/Button';
import ConfirmDialog from '@snag/app-core/components/ConfirmDialog';
import DueBadge from '@snag/app-core/components/DueBadge';
import EditSnagSheet from '@snag/app-core/components/EditSnagSheet';
import EmptyState from '@snag/app-core/components/EmptyState';
import { AddRow, Group, Row, SectionTitle } from '@snag/app-core/components/Grouped';
import Icon from '@snag/app-core/components/Icon';
import JobNotes from '@snag/app-core/components/JobNotes';
import LinkAssetsSheet from '@snag/app-core/components/LinkAssetsSheet';
import RepeatSheet from '@snag/app-core/components/RepeatSheet';
import ScreenHeader from '@snag/app-core/components/ScreenHeader';
import Sheet from '@snag/app-core/components/Sheet';
import StickyActionBar from '@snag/app-core/components/StickyActionBar';
import { Text } from '@snag/app-core/components/Text';
import { Colors, MIN_TOUCH_TARGET, Radius, Spacing, Typography } from '@snag/app-core/constants/theme';
import { useCreateRoom } from '@snag/app-core/hooks/useCreateRoom';
import { useHousehold } from '@snag/app-core/hooks/useHousehold';
import { useJobPhotos } from '@snag/app-core/hooks/useJobPhotos';
import { useKeyboardInset } from '@snag/app-core/hooks/useKeyboardInset';
import { useToast } from '@snag/app-core/hooks/useToast';
import { showAlert } from '@snag/app-core/lib/alert';
import { openUrl } from '@snag/app-core/lib/openUrl';
import { relativeDay } from '@snag/app-core/lib/relativeDay';
import {
  deleteSnag, deleteStoredFiles, getComments, getSnag, getThings, setSnagStatus, setSnagThings, updateSnag,
} from '@snag/app-core/lib/supabase';

import { doneWords, howOften } from '../lib/upkeep';
import type { Comment, RootStackParamList, Snag, Thing } from '../types';

const DAY_MS = 86_400_000;
const reason = (err: unknown) => (err instanceof Error ? err.message : 'Please try again.');

/**
 * One job that comes round: how often, when it is next due, what it is about
 * and what was said last time.
 *
 * **It is the issue page's rows with the issue left out.** No shopping list and
 * no status: a job here is always waiting for its next date. *Mark done* rolls
 * the date forward (`set_snag_status`), and *Stop doing this* is the one way a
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
    setThings(await getThings(job.propertyId).catch(() => []));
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

  async function finish() {
    if (!job) return;
    const next = await write("Couldn't mark that done", () => setSnagStatus(job.id, 'done'));
    if (next) showToast(doneWords(next));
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
    showToast('Stopped — its notes are kept');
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
            message={`${snagHeadline(job)} is a one-off job, so it lives in the Snag app.`}
            actionLabel="Open it in Snag"
            onAction={() => openUrl(jobUrl(job.id))}
          />
        </View>
      </View>
    );
  }

  const linked = job.linkedThings;
  const stopped = job.status === 'done';

  return (
    <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScreenHeader
        title={job.room ?? 'Upkeep'}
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
        contentContainerStyle={[styles.content, keyboard > 0 && { paddingBottom: keyboard + Spacing.lg }]}
        keyboardShouldPersistTaps="handled"
      >
        {photos.strip}

        <View style={styles.titleRow}>
          <Text style={styles.title}>{snagHeadline(job)}</Text>
          <Pressable
            onPress={() => setEditing(true)}
            disabled={busy}
            style={styles.titleTap}
            accessibilityRole="button"
            accessibilityLabel="Edit the words or the room"
          >
            <Icon name="create-outline" size="sm" color={Colors.textMuted} />
          </Pressable>
          <Pressable
            onPress={photos.ask}
            disabled={busy}
            style={styles.titleTap}
            accessibilityRole="button"
            accessibilityLabel="Add a photo"
          >
            <Icon name="camera-outline" size="sm" color={Colors.textMuted} />
          </Pressable>
        </View>

        <View style={styles.facts}>
          {!stopped && dueState(job) !== 'none' ? (
            <View style={styles.fact}><DueBadge snag={job} /></View>
          ) : null}
          <Pressable
            onPress={() => setRepeating(true)}
            disabled={busy}
            style={styles.fact}
            accessibilityRole="button"
            accessibilityLabel={`How often: ${howOften(job) ?? 'not set'}`}
          >
            <View style={styles.pill}>
              <Icon name="repeat" size="sm" color={Colors.textSecondary} />
              <Text style={styles.pillText}>{howOften(job) ?? 'Say how often'}</Text>
              <Icon name="chevron-down" size="sm" color={Colors.textMuted} />
            </View>
          </Pressable>
        </View>
        <Text style={styles.small}>
          {[
            stopped ? 'Stopped' : job.dueAt ? `Next due ${formatDayFirst(dayKey(job.dueAt))}` : 'No date yet',
            job.lastDoneAt ? `last done ${relativeDay(job.lastDoneAt).toLowerCase()}` : null,
          ].filter(Boolean).join(' · ')}
        </Text>

        <JobNotes
          jobId={job.id}
          me={profile.id}
          comments={comments}
          onComments={setComments}
          onWaiting={setNoteWaiting}
        />

        <View style={styles.block}>
          <SectionTitle title="Linked items" />
          <Group>
            {linked.map((one) => (
              <Row
                key={one.id}
                title={one.name ?? ([one.make, one.model].filter(Boolean).join(' ') || 'An item')}
                subtitle={[one.make, one.model].filter(Boolean).join(' ') || one.room}
                onPress={() => navigation.navigate('ThingDetail', { thingId: one.id })}
              />
            ))}
            <AddRow label={linked.length > 0 ? 'Change linked items' : 'Link an item'} onPress={openItems} />
          </Group>
        </View>
      </ScrollView>

      <View style={{ marginBottom: keyboard }}>
        <StickyActionBar
          hint={noteWaiting ? 'Note not added yet — kept on this device' : undefined}
          hintTone="warn"
        >
          {stopped ? (
            <Button
              label="Start again"
              variant="outline"
              onPress={async () => {
                if (await write("Couldn't start that again", () => setSnagStatus(job.id, 'open'))) setRepeating(true);
              }}
              loading={busy}
              fullWidth
            />
          ) : (
            <Button
              label="Mark done"
              icon="checkmark-circle-outline"
              onPress={finish}
              loading={busy}
              fullWidth
            />
          )}
        </StickyActionBar>
      </View>

      <Sheet visible={menuOpen} title={snagHeadline(job)} onClose={() => setMenuOpen(false)}>
        <Group>
          {stopped ? null : (
            <Row title="Stop doing this" onPress={() => { setMenuOpen(false); setConfirming('stop'); }} />
          )}
          <Row title="Delete this" tone="danger" onPress={() => { setMenuOpen(false); setConfirming('delete'); }} />
        </Group>
      </Sheet>

      {photos.overlays}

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
        message="It leaves Upkeep and won't come round again. Its notes and photos are kept."
        confirmLabel="Stop"
        onConfirm={stop}
        onCancel={() => setConfirming(null)}
      />
      <ConfirmDialog
        visible={confirming === 'delete'}
        title="Delete this?"
        message="It'll be gone for good, along with its notes and photos."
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
  elsewhere: { flex: 1, justifyContent: 'center', paddingHorizontal: Spacing.lg },
  headerAction: {
    width: MIN_TOUCH_TARGET, height: MIN_TOUCH_TARGET, alignItems: 'center', justifyContent: 'center',
  },
  content: { padding: Spacing.lg, paddingBottom: Spacing.xxxl, gap: Spacing.sm },
  titleRow: { flexDirection: 'row', alignItems: 'flex-start', gap: Spacing.sm },
  title: {
    flex: 1, minWidth: 0, fontSize: Typography.xl, fontWeight: Typography.bold, color: Colors.textPrimary,
  },
  titleTap: {
    width: MIN_TOUCH_TARGET, minHeight: MIN_TOUCH_TARGET, alignItems: 'flex-end', justifyContent: 'center',
  },
  facts: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: Spacing.sm },
  fact: { minHeight: MIN_TOUCH_TARGET, justifyContent: 'center' },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.xs,
    minHeight: 30,
    paddingHorizontal: Spacing.sm + 2,
    borderRadius: Radius.button,
    backgroundColor: Colors.sunken,
  },
  pillText: { fontSize: Typography.sm, color: Colors.textSecondary },
  small: { fontSize: Typography.sm, color: Colors.textMuted },
  block: { marginTop: Spacing.xl, gap: Spacing.sm + 2 },
});
