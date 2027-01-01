import React, { useRef, useState } from 'react';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';

import { useHousehold } from '@snag/app-core/hooks/useHousehold';
import { compressAndUpload, photoFileName, pickPhotos, takePhoto } from '@snag/app-core/lib/photoUpload';
import { createSnag, updateSnag } from '@snag/app-core/lib/supabase';

import NewJobSheet from '../components/NewJobSheet';
import { jobsChanged } from '../lib/jobs';
import type { RootStackParamList, Snag, Thing } from '../types';

/** Where a job starts out filed: a room, and what it is about. */
interface About { room?: string | null; thing?: Thing | null }

/**
 * A new job, the same wherever it is pressed: the camera at once, the photo
 * saved first, and then what is wrong and where. Coming back without a photo
 * asks for the words instead, and nothing exists until those are sent.
 *
 * The page only says where it is, as with Add (`useAdd`).
 */
export function useNewJob({ place }: {
  /** Where it is filed, when that may not be the home being shown. */
  place?: { id: string; householdId: string } | null;
} = {}) {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { activeProperty, locations } = useHousehold();
  const home = place ?? activeProperty;

  const [open, setOpen] = useState<'photo' | 'words' | null>(null);
  const [about, setAbout] = useState<About>({});
  const [uri, setUri] = useState<string | null>(null);
  const [saving, setSaving] = useState<'saving' | 'saved' | 'failed'>('saving');
  /** The job being made from the photo. *Done* waits for it. */
  const made = useRef<Promise<Snag | null>>(Promise.resolve(null));

  function file(photo: string, where: About) {
    setSaving('saving');
    made.current = (async () => {
      try {
        if (!home) throw new Error('No home yet');
        const { path, error } = await compressAndUpload(photo, photoFileName(home.householdId));
        if (!path) throw error ?? new Error('It did not upload');
        const job = await createSnag({
          propertyId: home.id, room: where.room ?? null, description: null, photoPaths: [path], thingId: where.thing?.id ?? null,
        });
        setSaving('saved');
        jobsChanged();
        return job;
      } catch {
        setSaving('failed');
        return null;
      }
    })();
  }

  function withPhoto(photo: string, where: About) {
    setUri(photo);
    setOpen('photo');
    file(photo, where);
  }

  /** Called from inside the press, because a browser opens the camera only from one. */
  async function start(where: About = {}) {
    const pending = takePhoto();
    setAbout(where);
    const photo = await pending;
    if (photo) withPhoto(photo, where);
    else setOpen('words');
  }

  async function fromLibrary() {
    const { uris } = await pickPhotos();
    if (uris[0]) withPhoto(uris[0], about);
  }

  function show(job: Snag) {
    setOpen(null);
    jobsChanged();
    navigation.navigate('Job', { snagId: job.id });
  }

  /** What was answered about a job the photo already made. Throws with a sentence. */
  async function answer(words: string, room: string | null): Promise<Snag> {
    const job = await made.current;
    if (!job) throw new Error('The photo is not saved yet. Try it again, or add the job without it.');
    if (!words && room === job.room) return job;
    return updateSnag(job.id, { ...(words ? { description: words } : null), ...(room !== job.room ? { room } : null) });
  }

  const sheets = (
    <NewJobSheet
      open={open}
      uri={uri}
      saving={saving}
      rooms={locations.map((one) => one.name)}
      room={about.room ?? null}
      about={about.thing?.name ?? null}
      onTakePhoto={() => { void start(about); }}
      onChoosePhoto={() => { void fromLibrary(); }}
      onRetry={() => { if (uri) file(uri, about); }}
      onSave={async (words, room) => {
        // The words alone, for a job with no photo or one that would not upload.
        if (open === 'words' || saving === 'failed') {
          if (!home) throw new Error('Add a home before adding a job.');
          show(await createSnag({
            propertyId: home.id, room, description: words, photoPaths: [], thingId: about.thing?.id ?? null,
          }));
        } else show(await answer(words, room));
      }}
      onLeave={(words, room) => {
        const asked = open === 'photo';
        setOpen(null);
        // It is saved already; what was typed goes with it.
        if (asked) void answer(words, room).then(jobsChanged, () => {});
      }}
    />
  );

  return { start, type: (where: About = {}) => { setAbout(where); setOpen('words'); }, sheets };
}
