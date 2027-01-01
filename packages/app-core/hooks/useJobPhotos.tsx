import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';

import ConfirmDialog from '../components/ConfirmDialog';
import { Group, Row } from '../components/Grouped';
import Icon from '../components/Icon';
import PhotoRemoveButton from '../components/PhotoRemoveButton';
import PhotoViewer from '../components/PhotoViewer';
import Sheet from '../components/Sheet';
import SignedImage from '../components/SignedImage';
import { Colors, Radius, Spacing } from '../constants/theme';
import { addPhotos, PhotoSource } from '../lib/addPhotos';
import { showAlert } from '../lib/alert';
import { deleteFileLater, keepFile, withoutPhoto, withPhotoBack } from '../lib/photoEdits';
import { getFileUrls, getSnag, updateSnag } from '../lib/supabase';
import type { Snag } from '../types';
import { PHOTO_REFRESH_MS, useKeepCurrent } from './useKeepCurrent';
import { useToast } from './useToast';

interface Options {
  snagId: string;
  snag: Snag | null;
  setSnag: React.Dispatch<React.SetStateAction<Snag | null>>;
  busy: boolean;
  setBusy: (busy: boolean) => void;
  navigation: { isFocused?: () => boolean };
  /** The photo is all the job has, and somebody would rather say what is wrong. */
  onSayWhatsWrong: () => void;
}

/**
 * A job's photographs: looking at them, adding to them, taking one off and
 * keeping them current with the other phone. One hook for an issue and an
 * upkeep job, so the upload and removal rules exist once.
 *
 * `strip` goes at the top of the page, `overlays` beside its other sheets, and
 * `ask` opens *Add a photo*.
 */
export function useJobPhotos({ snagId, snag, setSnag, busy, setBusy, navigation, onSayWhatsWrong }: Options) {
  const { showToast } = useToast();
  const [photoUrls, setPhotoUrls] = useState<Record<string, string>>({});
  // Whether the links have been asked for and answered at least once: a photo
  // still without one after that is a photo that cannot be opened.
  const [signedOnce, setSignedOnce] = useState(false);
  // A path with no link yet — the page just opened, a photo was just added
  // here, or the other phone added one — is signed as it arrives. It used to be
  // signed only when the page loaded, so a photo added on this page sat as an
  // empty frame until the job was opened again.
  const photoKey = snag?.photoPaths.join('\n') ?? '';
  useEffect(() => {
    const paths = photoKey ? photoKey.split('\n') : [];
    if (!paths.some((path) => !photoUrls[path])) return undefined;
    let live = true;
    getFileUrls(paths)
      .then((urls) => {
        if (!live) return;
        setPhotoUrls((prev) => ({ ...prev, ...urls }));
        setSignedOnce(true);
      })
      .catch(() => {});
    return () => { live = false; };
  }, [photoKey]);
  // Which photo is open full screen, or null. An index rather than a URL, so
  // the viewer's own next/previous walk the same strip.
  const [viewing, setViewing] = useState<number | null>(null);
  const [addingPhoto, setAddingPhoto] = useState(false);
  /** A photo whose × was pressed when it is all the job has, while that is said. */
  const [onlyPhoto, setOnlyPhoto] = useState<string | null>(null);

  /**
   * **The photos stay current while the page is open.** A photo added or taken
   * off on the other phone reaches this one when the app comes back to the
   * front and every half minute while the page is showing (`useKeepCurrent`).
   * Only the photos and their links, never the rest of the page: a re-read of
   * the whole job could land on top of something half typed in a box. Never
   * while a write of this page's own is in flight or the viewer is open on an
   * index, and never fatal.
   *
   * `photoSeq` orders it against this page's own photo writes: a read that
   * started before a write and landed after it would put the old strip back.
   */
  const photoSeq = useRef(0);
  const refreshPhotos = useCallback(async () => {
    if (navigation.isFocused && !navigation.isFocused()) return;
    const seq = ++photoSeq.current;
    try {
      const fresh = await getSnag(snagId);
      if (seq !== photoSeq.current) return;
      setSnag((s) => (s ? { ...s, photoPaths: fresh.photoPaths } : s));
      // Signed again on the way past: a link kept since the page opened may
      // have expired. getFileUrls hands back the ones it has while they last.
      // Merged rather than replaced, so a photo taken off a moment ago keeps
      // its link for *Undo* to put back.
      const urls = await getFileUrls(fresh.photoPaths);
      if (seq === photoSeq.current) setPhotoUrls((prev) => ({ ...prev, ...urls }));
    } catch {
      // The strip stays as it was.
    }
  }, [snagId, navigation]);
  useKeepCurrent(refreshPhotos, PHOTO_REFRESH_MS, busy || viewing !== null);

  /**
   * Another angle, or the plate you went back for.
   *
   * Every photo write starts from the paths **as they are now**, read just
   * before it. The strip on screen is whatever was there when the page last
   * read it, and a list built from it would put back a photo the other phone
   * took off, or drop one it added — a change that reached everybody, undone
   * by somebody who never saw it.
   */
  async function handleAddPhotos(source: PhotoSource) {
    if (!snag || busy) return;
    setBusy(true);
    try {
      await addPhotos(snag.householdId, async (added) => {
        photoSeq.current += 1;
        const fresh = await getSnag(snag.id);
        setSnag(await updateSnag(snag.id, { photoPaths: [...fresh.photoPaths, ...added] }));
        showToast(added.length === 1 ? 'Photo added' : `${added.length} photos added`);
      }, source);
    } finally {
      setBusy(false);
    }
  }

  /**
   * Whether this photo is all the job has: no other photo and no words.
   * `snags_has_something` refuses to leave a job with neither, so removing it
   * is not offered. The dialog offers to say what's wrong instead, which is
   * what makes the photo removable.
   */
  function onlyThing(row: Snag, path: string): boolean {
    return row.photoPaths.every((p) => p === path) && !row.description?.trim();
  }

  /**
   * One photo off the job, at once, with *Undo* on the toast — the thing
   * page's ×, which asks nothing, with a way back from a mis-tap instead.
   *
   * The row is written now, so it is gone for everyone. The file waits until
   * Undo can no longer want it (`deleteFileLater`), and only once the row has
   * been written: a file deleted under a row still pointing at it is a blank
   * tile on both phones. Removing a photo does not start the job, for the same
   * reason adding one doesn't.
   */
  async function handleRemovePhoto(path: string) {
    if (!snag || busy) return;
    if (onlyThing(snag, path)) {
      setOnlyPhoto(path);
      return;
    }
    const snagId = snag.id;
    setBusy(true);
    try {
      photoSeq.current += 1;
      const fresh = await getSnag(snagId);
      const index = fresh.photoPaths.indexOf(path);
      if (index < 0) {
        // Already taken off, on the other phone.
        setSnag(fresh);
        return;
      }
      if (onlyThing(fresh, path)) {
        // The words went, on the other phone, since the page last read them.
        setSnag(fresh);
        setOnlyPhoto(path);
        return;
      }
      setSnag(await updateSnag(snagId, { photoPaths: withoutPhoto(fresh.photoPaths, path) }));
      deleteFileLater(path);
      showToast('Photo removed', {
        label: 'Undo',
        onPress: () => { void undoRemovePhoto(snagId, path, index); },
      });
    } catch (err: any) {
      showAlert("Couldn't remove that", err?.message ?? 'Please try again.');
    } finally {
      setBusy(false);
    }
  }

  /**
   * The photo back where it was. The file is kept first, before anything can
   * wait, so the timer cannot win. Written into the paths as they are now, so
   * a photo the other phone added meanwhile stays. It may land after the page
   * is gone — the toast outlives it — and the row is put right either way.
   */
  async function undoRemovePhoto(snagId: string, path: string, index: number) {
    keepFile(path);
    photoSeq.current += 1;
    setBusy(true);
    try {
      const fresh = await getSnag(snagId);
      setSnag(await updateSnag(snagId, { photoPaths: withPhotoBack(fresh.photoPaths, path, index) }));
    } catch (err: any) {
      // Not back on the row, so nothing points at the file: let it go after all.
      deleteFileLater(path);
      showAlert("Couldn't put that back", err?.message ?? 'Please try again.');
    } finally {
      setBusy(false);
    }
  }

  const ask = () => setAddingPhoto(true);
  // For a page that draws the first photo itself.
  const open = (index: number) => setViewing(index);
  if (!snag) return { ask, open, urls: photoUrls, strip: null, overlays: null };

  const strip = (
    <>
        {snag.photoPaths.length === 1 ? (
          // One photograph gets the page's width: at 220pt it sat beside a
          // blank half of the screen, on the page opened to look at it.
          <View style={styles.photoHeroCell}>
            <Pressable
              onPress={() => setViewing(0)}
              disabled={!photoUrls[snag.photoPaths[0]]}
              accessibilityRole="imagebutton"
              accessibilityLabel="Open this photo"
            >
              <SignedImage uri={photoUrls[snag.photoPaths[0]]} style={styles.photoHero} resizeMode="cover" />
            </Pressable>
            {/* Removing is in the viewer. A photo that will not open has no
                viewer to remove it from, so it keeps the × here. */}
            {signedOnce && !photoUrls[snag.photoPaths[0]] ? (
              <PhotoRemoveButton onPress={() => handleRemovePhoto(snag.photoPaths[0])} disabled={busy} />
            ) : null}
          </View>
        ) : snag.photoPaths.length > 1 ? (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.photoStrip}>
            {snag.photoPaths.map((path, i) => (
              <View key={path} style={styles.photoCell}>
                <Pressable
                  onPress={() => setViewing(i)}
                  disabled={!photoUrls[path]}
                  accessibilityRole="imagebutton"
                  accessibilityLabel="Open this photo"
                >
                  <SignedImage uri={photoUrls[path]} style={styles.photo} resizeMode="cover" />
                </Pressable>
                {/* Removing is in the viewer. A photo that will not open has no
                viewer to remove it from, so it keeps the × here. */}
            {signedOnce && !photoUrls[path] ? (
              <PhotoRemoveButton onPress={() => handleRemovePhoto(path)} disabled={busy} />
            ) : null}
              </View>
            ))}
          </ScrollView>
        ) : null}
    </>
  );

  const overlays = (
    <>
      <Sheet visible={addingPhoto} title="Add a photo" onClose={() => setAddingPhoto(false)}>
        <Group>
          <Row
            title="Take photo"
            accessibilityLabel="Take a photo"
            leading={<Icon name="camera-outline" size="md" color={Colors.primary} />}
            onPress={() => {
              setAddingPhoto(false);
              handleAddPhotos('camera');
            }}
          />
          <Row
            title="Choose photos"
            leading={<Icon name="images-outline" size="md" color={Colors.primary} />}
            onPress={() => {
              setAddingPhoto(false);
              handleAddPhotos('library');
            }}
          />
        </Group>
      </Sheet>

      <PhotoViewer
        visible={viewing !== null}
        photos={snag.photoPaths.map((path) => photoUrls[path]).filter(Boolean)}
        startIndex={viewing ?? 0}
        onClose={() => setViewing(null)}
        // Removing is in the viewer, where the photo has just been looked at.
        // The viewer closes first: the toast's Undo, and the dialog for a
        // photo that is all the job has, both belong to the page under it.
        onRemove={(index) => {
          const path = snag.photoPaths.filter((one) => photoUrls[one])[index];
          setViewing(null);
          if (path) handleRemovePhoto(path);
        }}
      />

      {/* The one time the × does not remove at once. A photo that is all the
          job has cannot go (`snags_has_something`), so this offers the words
          that would let it go instead of a removal the server would refuse. */}
      <ConfirmDialog
        visible={onlyPhoto !== null}
        title="This photo is all the job has"
        message="Say what's wrong first, then the photo can go. Otherwise there'd be nothing to go on."
        confirmLabel="Say what's wrong"
        cancelLabel="Keep it"
        onConfirm={() => {
          setOnlyPhoto(null);
          onSayWhatsWrong();
        }}
        onCancel={() => setOnlyPhoto(null)}
      />
    </>
  );

  return { ask, open, urls: photoUrls, strip, overlays };
}

const styles = StyleSheet.create({
  photoStrip: { marginBottom: Spacing.sm },
  photo: {
    width: 220,
    height: 165,
    borderRadius: Radius.card,
    backgroundColor: Colors.border,
  },
  photoCell: { marginRight: Spacing.sm },
  // Edge to edge, flush under the header: the photo is the page.
  photoHeroCell: { marginHorizontal: -Spacing.lg, marginTop: -Spacing.lg, marginBottom: Spacing.sm },
  photoHero: {
    width: '100%',
    aspectRatio: 3 / 2,
    backgroundColor: Colors.border,
  },
});
