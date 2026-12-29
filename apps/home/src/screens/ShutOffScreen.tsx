import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';

import ConfirmDialog from '@snag/app-core/components/ConfirmDialog';
import EmptyState from '@snag/app-core/components/EmptyState';
import PhotoViewer from '@snag/app-core/components/PhotoViewer';
import ScreenHeader from '@snag/app-core/components/ScreenHeader';
import Sheet from '@snag/app-core/components/Sheet';
import { Text } from '@snag/app-core/components/Text';
import { Colors } from '@snag/app-core/constants/theme';
import { useToast } from '@snag/app-core/hooks/useToast';
import { addPhotos, type PhotoSource } from '@snag/app-core/lib/addPhotos';
import { showAlert } from '@snag/app-core/lib/alert';
import { deleteStoredFiles, deleteThing, getFileUrls, getThing, updateThing } from '@snag/app-core/lib/supabase';

import PicturePage from '../components/PicturePage';
import { iconPicture, LinkButton, RecordRow, Section } from '../components/RecordParts';
import ShutOffForm from '../components/ShutOffForm';
import { OTHER_SHUT_OFF, SHUT_OFFS, SHUT_TONES, roomTone, type Picture } from '../lib/record';
import type { RootStackParamList, Thing } from '../types';

/** Where to turn one thing off, and how: the photo, the words, nothing else. */
export default function ShutOffScreen() {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { thingId } = useRoute<RouteProp<RootStackParamList, 'ShutOff'>>().params;
  const { showToast } = useToast();
  const [thing, setThing] = useState<Thing | null>(null);
  const [urls, setUrls] = useState<Record<string, string>>({});
  const [failed, setFailed] = useState(false);
  const [open, setOpen] = useState<'menu' | 'edit' | 'delete' | 'photo' | null>(null);

  const load = useCallback(async () => {
    try {
      const found = await getThing(thingId);
      setThing(found);
      setFailed(false);
      if (found.photoPaths.length > 0) setUrls(await getFileUrls(found.photoPaths).catch(() => ({})));
    } catch {
      setFailed(true);
    }
  }, [thingId]);
  useEffect(() => { void load(); }, [load]);

  if (!thing) {
    return (
      <View style={styles.screen}>
        <ScreenHeader title="Shut-off" />
        {failed ? (
          <EmptyState
            icon="alert-circle-outline"
            title="Couldn't load this shut-off"
            message="Check your connection."
            actionLabel="Try again"
            onAction={load}
          />
        ) : <ActivityIndicator color={Colors.primary} />}
      </View>
    );
  }

  const look = SHUT_OFFS[thing.name ?? ''] ?? OTHER_SHUT_OFF;
  const picture: Picture = {
    ...iconPicture(look.icon),
    path: thing.photoPaths[0] ?? null,
    drawing: look.drawing ? { name: look.drawing } : null,
  };
  const link = urls[thing.photoPaths[0] ?? ''];

  /** One photo: a new one takes the old one's place. */
  async function photo(source: PhotoSource) {
    setOpen(null);
    await addPhotos(thing!.householdId, async (paths) => {
      const old = thing!.photoPaths;
      setThing(await updateThing(thing!.id, { photoPaths: [paths[0]] }));
      void deleteStoredFiles([...old, ...paths.slice(1)]);
      setUrls(await getFileUrls([paths[0]]).catch(() => ({})));
    }, source);
  }

  async function remove() {
    setOpen(null);
    try {
      await deleteThing(thing!.id);
      void deleteStoredFiles(thing!.photoPaths);
      showToast('Deleted');
      navigation.goBack();
    } catch (err) {
      showAlert("Couldn't delete that", err instanceof Error ? err.message : 'Please try again.');
    }
  }

  return (
    <>
      <PicturePage
        picture={picture}
        url={link}
        onPicture={link ? () => setOpen('photo') : undefined}
        title={`Turn off the ${(thing.name ?? '').toLowerCase()}`}
        onEdit={() => setOpen('menu')}
        editLabel="Edit this shut-off"
      >
        {thing.notes ? (
          <View style={[styles.how, { backgroundColor: (SHUT_TONES[thing.name ?? ''] ?? roomTone(null)).panel }]}>
            <Text style={styles.howText}>{thing.notes}</Text>
          </View>
        ) : null}
        <Section title="Where it is" first={!!thing.notes}>
          <Text style={styles.where}>{thing.spec.where}</Text>
        </Section>
        {thing.photoPaths.length === 0 ? (
          <View style={styles.links}>
            <LinkButton label="Take a photo of it" onPress={() => photo('camera')} />
            <LinkButton label="Choose a photo" onPress={() => photo('library')} />
          </View>
        ) : null}
      </PicturePage>

      <Sheet visible={open === 'menu'} title={thing.name ?? 'Shut-off'} onClose={() => setOpen(null)}>
        <View>
          <RecordRow title="Edit the details" onPress={() => setOpen('edit')} />
          <RecordRow title="Take a new photo" onPress={() => photo('camera')} />
          <RecordRow title="Choose a photo" onPress={() => photo('library')} />
          <RecordRow title="Delete" onPress={() => setOpen('delete')} />
        </View>
      </Sheet>
      <ShutOffForm
        visible={open === 'edit'}
        propertyId={thing.propertyId}
        shutOff={thing}
        onClose={() => setOpen(null)}
        onSaved={(saved) => {
          setThing(saved);
          setOpen(null);
          showToast('Saved');
        }}
      />
      <ConfirmDialog
        visible={open === 'delete'}
        title={`Delete the ${(thing.name ?? '').toLowerCase()} shut-off?`}
        message="This deletes it for everyone in this home."
        confirmLabel="Delete"
        destructive
        onCancel={() => setOpen(null)}
        onConfirm={() => { void remove(); }}
      />
      <PhotoViewer visible={open === 'photo'} photos={link ? [link] : []} startIndex={0} onClose={() => setOpen(null)} />
    </>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Colors.background },
  how: { borderRadius: 18, padding: 16, marginTop: 18 },
  howText: { fontSize: 19, lineHeight: 27, color: Colors.textPrimary },
  where: { fontSize: 17, lineHeight: 24, color: Colors.textPrimary },
  links: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 24 },
});
