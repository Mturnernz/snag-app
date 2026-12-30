import React, { useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp, NativeStackScreenProps } from '@react-navigation/native-stack';

import { thingsInArea, WHOLE_HOUSE } from '@snag/supabase-queries';
import ConfirmDialog from '@snag/app-core/components/ConfirmDialog';
import EmptyState from '@snag/app-core/components/EmptyState';
import PhotoViewer from '@snag/app-core/components/PhotoViewer';
import Sheet from '@snag/app-core/components/Sheet';
import { Text, TextInput } from '@snag/app-core/components/Text';
import { Colors, Radius, Spacing, Typography } from '@snag/app-core/constants/theme';
import { useHousehold } from '@snag/app-core/hooks/useHousehold';
import { useToast } from '@snag/app-core/hooks/useToast';
import type { PhotoSource } from '@snag/app-core/lib/addPhotos';
import { showAlert } from '@snag/app-core/lib/alert';
import { deleteLocation, renameLocation } from '@snag/app-core/lib/supabase';

import AddDocumentSheet from '../components/AddDocumentSheet';
import AddFinishSheet from '../components/AddFinishSheet';
import AddThingSheet from '../components/AddThingSheet';
import { DocumentRecordRow } from '../components/DocumentRow';
import FactSheet from '../components/FactSheet';
import PicturePage from '../components/PicturePage';
import { Foot, iconPicture, LinkButton, RecordRow, Section, SolidButton } from '../components/RecordParts';
import RoomRecords from '../components/RoomRecords';
import { useAddThing } from '../hooks/useAddThing';
import { usePlace } from '../hooks/usePlace';
import { finishesOf } from '../lib/finishes';
import {
  countRoom, factsOf, itemsOf, papersInRoom, papersNotUnder, roomPhotoOf, roomPicture, roomTone, subjectsOf,
  type Picture,
} from '../lib/record';
import { removeRoomPhoto, setRoomPhoto } from '../lib/thingPhotos';
import type { HouseDocument, RootStackParamList, Thing } from '../types';

type Props = NativeStackScreenProps<RootStackParamList, 'HouseRoom'>;
type Nav = NativeStackNavigationProp<RootStackParamList>;

const HOUSE_PICTURE: Picture = { ...iconPicture('house'), drawing: { name: 'outside' } };

/** A room, in a card over the page it was opened from, or the whole house, which is a page. */
export default function HouseRoomScreen({ route }: Props) {
  const { room } = route.params;
  return room === null ? <WholeHouse /> : <Room room={room} />;
}

function Failed({ onPress }: { onPress: () => void }) {
  return (
    <EmptyState
      icon="alert-circle-outline"
      title="Couldn't load this page"
      message="Check your connection. Nothing has been lost."
      actionLabel="Try again"
      onAction={onPress}
    />
  );
}

function Room({ room }: { room: string }) {
  const navigation = useNavigation<Nav>();
  const { locations, reloadLocations } = useHousehold();
  const { showToast } = useToast();
  const { place, things, documents, urls, failed, reload } = usePlace(navigation, {
    cover: (t) => t.room === room, papers: true,
  });
  /** This room's tag, when the place still has one by this name. */
  const location = locations.find((one) => one.name === room) ?? null;

  const [open, setOpen] = useState<'add' | 'menu' | 'photo' | 'rename' | 'remove' | 'view' | 'document' | 'finish' | null>(null);
  const [newName, setNewName] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  const renameBusy = useRef(false);
  const adding = useAddThing(reload, room);

  const all = useMemo(() => itemsOf(things ?? []), [things]);
  const items = useMemo(() => thingsInArea(all, room), [all, room]);
  const papers = papersInRoom(documents, room);
  /** One about an item in this room is under that item. */
  const rest = papersNotUnder(items, papers);
  const picture = roomPicture(room, things ?? []);
  const own = roomPhotoOf(things ?? [], room);
  const link = urls[picture.path ?? ''];
  const { action } = roomTone(room);

  async function photo(source: PhotoSource) {
    setOpen(null);
    if (!place) return;
    await setRoomPhoto(place, room, own, source);
    await reload();
  }

  const paperRow = (document: HouseDocument) => (
    <DocumentRecordRow
      key={document.id}
      document={document}
      hideFor
      onPress={() => navigation.navigate('DocumentDetail', { documentId: document.id })}
    />
  );

  /** Renaming a room renames everything filed under it at this place, in one call. */
  async function rename() {
    if (!location || renameBusy.current) return;
    const next = newName.trim();
    if (!next || next === location.name) return setOpen(null);
    renameBusy.current = true;
    try {
      await renameLocation(location.id, next);
      await reloadLocations();
      setOpen(null);
      navigation.setParams({ room: next } as never);
    } catch (err) {
      setProblem(err instanceof Error ? err.message : "Couldn't rename that room.");
    } finally {
      renameBusy.current = false;
    }
    return undefined;
  }

  /** The room stops being offered. What is filed in it keeps the name. */
  async function remove() {
    if (!location) return;
    setOpen(null);
    try {
      await deleteLocation(location.id);
      await reloadLocations();
      if (items.length === 0) navigation.goBack();
    } catch (err) {
      showAlert("Couldn't remove that room", err instanceof Error ? err.message : 'Please try again.');
    }
  }

  return (
    <>
      <PicturePage
        modal
        picture={picture}
        url={link}
        onPicture={link ? () => setOpen('view') : undefined}
        title={room}
        detail={things ? countRoom(items.length, papers.length) : null}
        onEdit={location || own ? () => setOpen('menu') : undefined}
        editLabel="Edit this room"
        footer={(
          <Foot hint="Items, documents or photos">
            <SolidButton
              label="Add"
              colour={action}
              onPress={() => setOpen('add')}
              accessibilityLabel={`Add to ${room}`}
            />
          </Foot>
        )}
      >
        {things === null ? (
          failed ? <Failed onPress={reload} /> : <ActivityIndicator color={Colors.primary} style={styles.waiting} />
        ) : (
          <>
            {own ? null : <LinkButton label="Add a photo of this room" colour={action} onPress={() => setOpen('photo')} />}
            <RoomRecords items={items} all={all} documents={documents} urls={urls} />
            {rest.length > 0 ? <Section title="Documents">{rest.map(paperRow)}</Section> : null}
          </>
        )}
      </PicturePage>

      <Sheet visible={open === 'add'} title={`Add to ${room.toLowerCase()}`} onClose={() => setOpen(null)}>
        <View>
          <RecordRow
            picture={iconPicture('camera')}
            title="An item"
            detail="Take a photo of its label, or enter the details"
            onPress={() => {
              setOpen(null);
              adding.open({ room });
            }}
          />
          <RecordRow
            picture={iconPicture('paint')}
            title="A finish"
            detail="Paint, a tile, flooring or a benchtop"
            onPress={() => setOpen('finish')}
          />
          <RecordRow
            picture={iconPicture('bulb')}
            title="A fitting"
            detail="Such as a tap, handle or light"
            onPress={() => {
              setOpen(null);
              adding.open({ room, kind: 'fitting' });
            }}
          />
          <RecordRow
            picture={iconPicture('document')}
            title="A document"
            detail="Take a photo, choose a file or write a note"
            onPress={() => setOpen('document')}
          />
          <RecordRow
            picture={iconPicture('photos')}
            title={own ? 'A new photo of this room' : 'A photo of this room'}
            onPress={() => setOpen('photo')}
          />
        </View>
      </Sheet>

      <Sheet visible={open === 'photo'} title="A photo of this room" onClose={() => setOpen(null)}>
        <View>
          <RecordRow picture={iconPicture('camera')} title="Take a photo" onPress={() => photo('camera')} />
          <RecordRow picture={iconPicture('photos')} title="Choose a photo" onPress={() => photo('library')} />
        </View>
      </Sheet>

      <Sheet visible={open === 'menu'} title={room} onClose={() => setOpen(null)}>
        <View>
          <RecordRow title={own ? 'Change the photo' : 'Add a photo'} onPress={() => setOpen('photo')} />
          {own ? (
            <RecordRow
              title="Remove the photo"
              onPress={async () => {
                setOpen(null);
                try {
                  await removeRoomPhoto(own);
                  showToast('Photo removed');
                } catch (err) {
                  showAlert("Couldn't remove that", err instanceof Error ? err.message : 'Please try again.');
                }
                await reload();
              }}
            />
          ) : null}
          {location ? (
            <>
              <RecordRow
                title="Rename this room"
                onPress={() => {
                  setNewName(location.name);
                  setProblem(null);
                  setOpen('rename');
                }}
              />
              <RecordRow title="Remove this room" onPress={() => setOpen('remove')} />
            </>
          ) : null}
        </View>
      </Sheet>

      <Sheet
        visible={open === 'rename'}
        title="Rename this room"
        subtitle="Its jobs and items move with it."
        closeLabel="Done"
        onClose={() => { void rename(); }}
      >
        <TextInput
          value={newName}
          onChangeText={(text) => { setNewName(text); setProblem(null); }}
          onSubmitEditing={() => { void rename(); }}
          autoFocus
          maxLength={40}
          returnKeyType="done"
          style={styles.box}
          accessibilityLabel="The room's name"
        />
        {problem ? <Text style={styles.problem} accessibilityRole="alert">{problem}</Text> : null}
      </Sheet>

      <ConfirmDialog
        visible={open === 'remove'}
        title={`Remove ${room}?`}
        message={items.length > 0
          ? `It won't be offered in any Snag app. The ${items.length === 1 ? 'item' : `${items.length} items`} here, and any job filed in ${room}, keep the name, so this page stays while they are here.${papers.length > 0 ? ' Its documents stay under Documents.' : ''}`
          : `It won't be offered in any Snag app. Any job filed in ${room} keeps the name.${papers.length > 0 ? ' Its documents stay under Documents.' : ''}`}
        confirmLabel="Remove"
        destructive
        onCancel={() => setOpen(null)}
        onConfirm={() => { void remove(); }}
      />
      <PhotoViewer visible={open === 'view'} photos={link ? [link] : []} startIndex={0} onClose={() => setOpen(null)} />
      <AddFinishSheet
        visible={open === 'finish'}
        finishes={finishesOf(all)}
        room={room}
        locations={locations}
        onNew={(finish) => {
          setOpen(null);
          adding.open({ room, finish });
        }}
        onAdd={adding.addFinish}
        onClose={() => setOpen(null)}
      />
      <AddThingSheet {...adding.sheet} recorded={all} />
      {place ? (
        <AddDocumentSheet
          visible={open === 'document'}
          householdId={place.householdId}
          propertyId={place.id}
          things={subjectsOf(things ?? [])}
          locations={locations}
          room={location}
          onClose={() => setOpen(null)}
          onAdded={(documentId) => {
            setOpen(null);
            void reload();
            showToast('Saved', {
              label: 'Open', onPress: () => navigation.navigate('DocumentDetail', { documentId }),
            });
          }}
        />
      ) : null}
    </>
  );
}

/** The facts and papers that belong to no one room, and any item filed in none. */
function WholeHouse() {
  const navigation = useNavigation<Nav>();
  const { locations } = useHousehold();
  const { showToast } = useToast();
  const { place, things, documents, urls, failed, reload } = usePlace(navigation, {
    cover: (t) => t.room === null, papers: true,
  });
  const [open, setOpen] = useState<'add' | 'fact' | 'document' | null>(null);
  const [fact, setFact] = useState<Thing | null>(null);
  const adding = useAddThing(reload, null);
  const facts = factsOf(things ?? []);
  const items = thingsInArea(itemsOf(things ?? []), null);
  const papers = papersNotUnder(items, documents.filter((d) => d.wholeHouse));

  const openFact = (one: Thing | null) => {
    setFact(one);
    setOpen('fact');
  };

  return (
    <>
      <PicturePage
        picture={HOUSE_PICTURE}
        title={WHOLE_HOUSE}
        footer={(
          <Foot hint="Insurance, council or reports">
            <SolidButton label="Add" onPress={() => setOpen('add')} accessibilityLabel="Add to whole house" />
          </Foot>
        )}
      >
        {things === null ? (
          failed ? <Failed onPress={reload} /> : <ActivityIndicator color={Colors.primary} style={styles.waiting} />
        ) : (
          <>
            <Section title="Facts">
              {facts.map((one) => (
                <Pressable
                  key={one.id}
                  onPress={() => openFact(one)}
                  style={styles.fact}
                  accessibilityRole="button"
                  accessibilityLabel={`${one.name}, ${one.notes}. Edit`}
                >
                  <Text style={styles.factLabel}>{one.name}</Text>
                  <Text style={styles.factValue}>{one.notes}</Text>
                </Pressable>
              ))}
              {facts.length === 0 ? (
                <Text style={styles.words}>Such as the year it was built, or the roof colour.</Text>
              ) : null}
              <LinkButton label="Add a fact" onPress={() => openFact(null)} />
            </Section>
            <RoomRecords items={items} all={itemsOf(things)} documents={documents} urls={urls} />
            <Section title="Documents">
              {papers.map((document) => (
                <DocumentRecordRow
                  key={document.id}
                  document={document}
                  hideFor
                  onPress={() => navigation.navigate('DocumentDetail', { documentId: document.id })}
                />
              ))}
              {papers.length === 0 ? (
                <Text style={styles.words}>Such as your insurance policy or a building report.</Text>
              ) : null}
            </Section>
          </>
        )}
      </PicturePage>

      <Sheet visible={open === 'add'} title="Add to whole house" onClose={() => setOpen(null)}>
        <View>
          <RecordRow
            picture={iconPicture('document')}
            title="A document"
            detail="Take a photo, choose a file or write a note"
            onPress={() => setOpen('document')}
          />
          <RecordRow
            picture={iconPicture('house')}
            title="A fact"
            detail="Such as the year it was built"
            onPress={() => openFact(null)}
          />
          <RecordRow
            picture={iconPicture('camera')}
            title="An item"
            detail="Such as a smoke alarm or a ladder"
            onPress={() => {
              setOpen(null);
              // `null` is a choice, not an absence: the walkthrough does not ask the room.
              adding.open({ room: null });
            }}
          />
        </View>
      </Sheet>
      <AddThingSheet {...adding.sheet} recorded={itemsOf(things ?? [])} />
      {place ? (
        <>
          <FactSheet
            visible={open === 'fact'}
            propertyId={place.id}
            fact={fact}
            onClose={() => setOpen(null)}
            onSaved={(words) => {
              setOpen(null);
              showToast(words);
              void reload();
            }}
          />
          <AddDocumentSheet
            visible={open === 'document'}
            householdId={place.householdId}
            propertyId={place.id}
            things={itemsOf(things ?? [])}
            locations={locations}
            wholeHouse
            onClose={() => setOpen(null)}
            onAdded={() => {
              setOpen(null);
              showToast('Saved');
              void reload();
            }}
          />
        </>
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  waiting: { marginTop: 48 },
  fact: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 16, minHeight: 50, paddingVertical: 8,
  },
  factLabel: { flexShrink: 0, maxWidth: '50%', fontSize: 16, lineHeight: 22, color: Colors.textMuted },
  factValue: {
    flex: 1, minWidth: 0, textAlign: 'right', fontSize: 16, lineHeight: 22, fontWeight: Typography.semibold,
    color: Colors.textPrimary,
  },
  words: { fontSize: 16, lineHeight: 22, color: Colors.textPrimary },
  box: {
    minHeight: 52, borderRadius: Radius.input, backgroundColor: Colors.sunken, paddingHorizontal: Spacing.md,
    fontSize: Typography.body, color: Colors.textPrimary,
  },
  problem: { fontSize: Typography.subhead, lineHeight: 20, color: Colors.danger },
});
