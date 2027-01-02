import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';

import { dayKey, formatExactDate, snagHeadline, thingHeadline, thingsInArea } from '@snag/supabase-queries';
import ConfirmDialog from '@snag/app-core/components/ConfirmDialog';
import EditSnagSheet from '@snag/app-core/components/EditSnagSheet';
import EmptyState from '@snag/app-core/components/EmptyState';
import Icon from '@snag/app-core/components/Icon';
import JobNotes from '@snag/app-core/components/JobNotes';
import LinkAssetsSheet from '@snag/app-core/components/LinkAssetsSheet';
import Sheet from '@snag/app-core/components/Sheet';
import { Text, TextInput } from '@snag/app-core/components/Text';
import { Colors, MIN_TOUCH_TARGET, Radius, Typography } from '@snag/app-core/constants/theme';
import { useCreateRoom } from '@snag/app-core/hooks/useCreateRoom';
import { useHousehold } from '@snag/app-core/hooks/useHousehold';
import { useJobPhotos } from '@snag/app-core/hooks/useJobPhotos';
import { useToast } from '@snag/app-core/hooks/useToast';
import { showAlert } from '@snag/app-core/lib/alert';
import {
  deleteSnag, deleteStoredFiles, getComments, getSnag, getThings, setPartBought, setSnagStatus, setSnagThings,
  updateSnag,
} from '@snag/app-core/lib/supabase';

import MarkDoneSheet from '../components/MarkDoneSheet';
import PicturePage from '../components/PicturePage';
import { Chip } from '../components/DocumentFields';
import {
  chipWrap, Foot, iconPicture, LinkButton, OutlineButton, RecordRow, Section, SolidButton,
} from '../components/RecordParts';
import { useVehicles } from '../hooks/useVehicles';
import { jobPicture, jobsChanged } from '../lib/jobs';
import { itemLine, itemPicture, itemsOf, subjectsOf } from '../lib/record';
import type { Comment, RootStackParamList, Snag, Thing } from '../types';

type Nav = NativeStackNavigationProp<RootStackParamList>;
const reason = (err: unknown) => (err instanceof Error ? err.message : 'Please try again.');
/** More than this and the chips are a page of their own; *Something else* has the rest. */
const OFFERED = 8;

/** One job, by id: a link from one job to another starts the page again. */
export default function JobScreen() {
  const { params } = useRoute<RouteProp<RootStackParamList, 'Job'>>();
  return <Job key={params.snagId} snagId={params.snagId} />;
}

/**
 * One job, in a card over the page it was opened from: what it is, what it is
 * about, what was said, and what it needs from the shop.
 *
 * Every tap writes when it is pressed. *Mark done* asks who and what it cost,
 * and a job about an item goes in that item's history.
 */
function Job({ snagId }: { snagId: string }) {
  const navigation = useNavigation<Nav>();
  const { profile, locations } = useHousehold();
  const { showToast } = useToast();
  const createRoom = useCreateRoom();
  const { vehicles } = useVehicles();

  const [job, setJob] = useState<Snag | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [comments, setComments] = useState<Comment[]>([]);
  const [noteWaiting, setNoteWaiting] = useState(false);
  const [things, setThings] = useState<Thing[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState<'menu' | 'edit' | 'about' | 'done' | 'delete' | null>(null);

  const load = useCallback(async () => {
    try {
      const [next, said] = await Promise.all([getSnag(snagId), getComments(snagId)]);
      // A service date has a page of its own.
      if (next.kind === 'upkeep') {
        navigation.replace('UpkeepDetail', { snagId });
        return;
      }
      setJob(next);
      setComments(said);
      setFailed(null);
      // Never fatal: without them nothing is offered, and the job is still the job.
      setThings(await getThings(next.propertyId).catch(() => []));
    } catch (err) {
      setFailed(reason(err));
    }
  }, [snagId, navigation]);
  useEffect(() => { void load(); }, [load]);

  const photos = useJobPhotos({
    snagId, snag: job, setSnag: setJob, busy, setBusy, navigation, onSayWhatsWrong: () => setOpen('edit'),
  });

  /** One write, with the page showing what came back. */
  async function write(title: string, act: () => Promise<Snag>): Promise<Snag | null> {
    setBusy(true);
    try {
      const next = await act();
      setJob(next);
      return next;
    } catch (err) {
      showAlert(title, reason(err));
      return null;
    } finally {
      setBusy(false);
    }
  }
  const link = (ids: string[]) => write("Couldn't save that", async () => {
    await setSnagThings(snagId, ids);
    return getSnag(snagId);
  });

  async function remove() {
    setOpen(null);
    if (!job) return;
    try {
      const files = job.photoPaths;
      await deleteSnag(job.id);
      void deleteStoredFiles(files);
      showToast('Deleted');
      jobsChanged();
      navigation.goBack();
    } catch (err) {
      showAlert("Couldn't delete that", reason(err));
    }
  }

  const near = useMemo(() => (job?.room && things ? thingsInArea(itemsOf(things), job.room) : []), [job?.room, things]);

  if (!job) {
    return (
      <PicturePage modal picture={iconPicture('wrench')} title={failed ? 'This job' : ' '}>
        {failed ? (
          <EmptyState
            icon="alert-circle-outline"
            title="Couldn't load that"
            message={failed}
            actionLabel="Try again"
            onAction={load}
          />
        ) : <ActivityIndicator color={Colors.primary} style={styles.waiting} />}
      </PicturePage>
    );
  }

  const done = job.status === 'done';
  const title = snagHeadline(job);
  const picture = jobPicture(job, vehicles);
  const url = photos.urls[picture.path ?? ''];
  const facts = [
    job.reporterId === profile.id ? null : `Added by ${job.reporterName}`,
    done && job.doneAt ? `Done ${formatExactDate(dayKey(job.doneAt))}` : null,
  ].filter(Boolean).join(', ');

  return (
    <>
      <PicturePage
        modal
        picture={picture}
        url={url}
        onPicture={url ? () => photos.open(0) : undefined}
        title={title}
        detail={job.room}
        onDetail={() => navigation.navigate('HouseRoom', { room: job.room })}
        onEdit={() => setOpen('menu')}
        editLabel="Change this job"
        footer={(
          <Foot hint={noteWaiting ? 'Your note is not added yet' : undefined}>
            {done ? (
              <OutlineButton
                label="Open it again"
                disabled={busy}
                onPress={async () => {
                  if (await write("Couldn't open that again", () => setSnagStatus(job.id, 'open'))) jobsChanged();
                }}
              />
            ) : <SolidButton label="Mark done" disabled={busy} onPress={() => setOpen('done')} />}
          </Foot>
        )}
      >
        {job.room ? null : <LinkButton label="Choose a room" onPress={() => setOpen('edit')} />}
        {facts ? <Text style={styles.facts}>{facts}</Text> : null}
        {job.photoPaths.length > 1 ? <View style={styles.strip}>{photos.strip}</View> : null}

        {job.linkedThings.length > 0 ? (
          <Section title="About" action={<LinkButton label="Change" accessibilityLabel="Change what it is about" onPress={() => setOpen('about')} />}>
            {job.linkedThings.map((one) => {
              const thing = things?.find((t) => t.id === one.id);
              const model = [one.make, one.model].filter(Boolean).join(' ');
              return (
                <RecordRow
                  key={one.id}
                  picture={{ ...(thing ? itemPicture(thing) : jobPicture({ ...job, linkedThings: [one] }, vehicles)), path: null }}
                  title={one.name ?? (model || 'An item')}
                  detail={(thing && itemLine(thing)) || (one.name ? model : null)}
                  onPress={() => navigation.navigate('ThingDetail', { thingId: one.id })}
                />
              );
            })}
          </Section>
        ) : !done && things && subjectsOf(things).length > 0 ? (
          <Section title={near.length > 0 ? 'Is it about one of these?' : 'About'}>
            {near.length > 0 ? (
              <View style={[chipWrap, styles.chips]}>
                {near.slice(0, OFFERED).map((thing) => (
                  <Chip key={thing.id} label={thingHeadline(thing)} onPress={() => { if (!busy) void link([thing.id]); }} />
                ))}
              </View>
            ) : null}
            <LinkButton label={near.length > 0 ? 'Something else' : 'Choose an item'} onPress={() => setOpen('about')} />
          </Section>
        ) : null}

        <View style={styles.notes}>
          <JobNotes jobId={job.id} me={profile.id} comments={comments} onComments={setComments} onWaiting={setNoteWaiting} />
        </View>

        <ToBuy job={job} setJob={setJob} navigation={navigation} />
      </PicturePage>

      {photos.overlays}

      <Sheet visible={open === 'menu'} title={title} onClose={() => setOpen(null)}>
        <View>
          <RecordRow title="Change the words or the room" onPress={() => setOpen('edit')} />
          <RecordRow title="Add a photo" onPress={() => { setOpen(null); photos.ask(); }} />
          <RecordRow title="Delete this job" onPress={() => setOpen('delete')} />
        </View>
      </Sheet>

      <MarkDoneSheet
        job={open === 'done' ? job : null}
        onClose={() => setOpen(null)}
        onDone={() => {
          setOpen(null);
          jobsChanged();
          navigation.goBack();
        }}
      />

      <EditSnagSheet
        visible={open === 'edit'}
        snag={job}
        locations={locations}
        busy={busy}
        onCreateRoom={createRoom}
        onSave={async (update) => {
          setOpen(null);
          await write("Couldn't save that", () => updateSnag(job.id, update));
        }}
        onCancel={() => setOpen(null)}
      />

      <LinkAssetsSheet
        visible={open === 'about'}
        things={subjectsOf(things ?? [])}
        loading={things === null}
        linkedIds={job.linkedThings.map((one) => one.id)}
        room={job.room}
        locations={locations}
        busy={busy}
        onSave={async (ids) => { if (await link(ids)) setOpen(null); }}
        onCancel={() => setOpen(null)}
      />

      <ConfirmDialog
        visible={open === 'delete'}
        title="Delete this job?"
        message="This deletes its notes and photos too."
        confirmLabel="Delete"
        destructive
        onConfirm={remove}
        onCancel={() => setOpen(null)}
      />
    </>
  );
}

/**
 * What it needs from the shop. A tick says it has been got, and the box adds
 * one when it is left, so nothing typed here is lost by closing the job.
 */
function ToBuy({ job, setJob, navigation }: {
  job: Snag;
  setJob: React.Dispatch<React.SetStateAction<Snag | null>>;
  navigation: Nav;
}) {
  const [draft, setDraft] = useState('');
  // Return and the blur after it land in one press, before React has drawn again.
  const box = useRef('');
  const now = useRef(job);
  now.current = job;

  async function parts(next: string[], words: string | null) {
    try {
      const saved = await updateSnag(job.id, { parts: next });
      now.current = saved;
      setJob(saved);
    } catch (err) {
      if (words) { box.current = words; setDraft(words); }
      showAlert("Couldn't save that", reason(err));
    }
  }
  function add() {
    const words = box.current.trim();
    box.current = '';
    setDraft('');
    if (words && !now.current.parts.includes(words)) void parts([...now.current.parts, words], words);
  }
  const adding = useRef(add);
  adding.current = add;
  useEffect(() => navigation.addListener('beforeRemove', () => adding.current()), [navigation]);

  async function got(item: string, bought: boolean) {
    const put = (on: boolean) => setJob((was) => was && {
      ...was, bought: on ? [...was.bought.filter((one) => one !== item), item] : was.bought.filter((one) => one !== item),
    });
    put(bought);
    try {
      await setPartBought(job.id, item, bought);
    } catch (err) {
      put(!bought);
      showAlert("Couldn't tick that off", reason(err));
    }
  }

  return (
    <Section title="To buy">
      {job.parts.map((item) => {
        const has = job.bought.includes(item);
        return (
          <RecordRow
            key={item}
            title={item}
            struck={has}
            selected={has}
            onPress={() => { void got(item, !has); }}
            accessory={(
              <Pressable
                onPress={() => { void parts(now.current.parts.filter((one) => one !== item), null); }}
                style={styles.remove}
                accessibilityRole="button"
                accessibilityLabel={`Remove ${item}`}
              >
                <Icon name="close" size={18} color={Colors.textMuted} />
              </Pressable>
            )}
          />
        );
      })}
      <View style={styles.adding}>
        <TextInput
          style={styles.box}
          value={draft}
          onChangeText={(next) => { box.current = next; setDraft(next); }}
          onSubmitEditing={add}
          onBlur={add}
          returnKeyType="done"
          maxLength={120}
          accessibilityLabel="Something to buy"
        />
        <OutlineButton label="Add to list" onPress={add} />
      </View>
    </Section>
  );
}

const styles = StyleSheet.create({
  waiting: { marginTop: 48 },
  facts: { fontSize: 14, lineHeight: 19, color: Colors.textMuted },
  strip: { marginTop: 14 },
  chips: { marginTop: 4, marginBottom: 2 },
  notes: { marginTop: 20 },
  remove: { width: MIN_TOUCH_TARGET, height: MIN_TOUCH_TARGET, alignItems: 'center', justifyContent: 'center', marginRight: -14 },
  adding: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 8 },
  box: {
    flex: 1, minWidth: 0, minHeight: 50, borderRadius: Radius.input, backgroundColor: Colors.sunken,
    paddingHorizontal: 13, fontSize: Typography.body, color: Colors.textPrimary,
  },
});
