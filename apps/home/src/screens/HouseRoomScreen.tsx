import React, { useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp, NativeStackScreenProps } from '@react-navigation/native-stack';

import {
  paintAreas, swatchColour, thingHeadline, thingsInArea, thingDetailLine, WHOLE_HOUSE,
} from '@snag/supabase-queries';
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
import AddThingSheet from '../components/AddThingSheet';
import { DocumentRecordRow } from '../components/DocumentRow';
import FactSheet from '../components/FactSheet';
import PicturePage from '../components/PicturePage';
import { Foot, iconPicture, LinkButton, RecordRow, Section, SolidButton } from '../components/RecordParts';
import { useAddThing } from '../hooks/useAddThing';
import { usePlace } from '../hooks/usePlace';
import {
  countItems, factsOf, itemLine, itemPicture, itemsOf, roomPhotoOf, roomPicture, roomTone, subjectsOf,
  type Picture,
} from '../lib/record';
import { removeRoomPhoto, setRoomPhoto } from '../lib/thingPhotos';
import type { RootStackParamList, Thing } from '../types';

type Props = NativeStackScreenProps<RootStackParamList, 'HouseRoom'>;
type Nav = NativeStackNavigationProp<RootStackParamList>;

const HOUSE_PICTURE: Picture = { ...iconPicture('house'), drawing: { name: 'outside' } };

/** A room, or the whole house. */
export default function HouseRoomScreen({ route }: Props) {
  const { room } = route.params;
  return room === null ? <WholeHouse /> : <Room room={room} />;
}

function ItemRows({ items, urls }: { items: Thing[]; urls: Record<string, string> }) {
  const navigation = useNavigation<Nav>();
  return (
    <>
      {items.map((thing) => (
        <RecordRow
          key={thing.id}
          picture={itemPicture(thing)}
          url={urls[thing.photoPaths[0] ?? '']}
          title={thingHeadline(thing)}
          detail={thing.name ? itemLine(thing, true) : null}
          onPress={() => navigation.navigate('ThingDetail', { thingId: thing.id })}
        />
      ))}
    </>
  );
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
  const { place, things, urls, failed, reload } = usePlace(navigation, { cover: (t) => t.room === room });
  /** This room's tag, when the place still has one by this name. */
  const location = locations.find((one) => one.name === room) ?? null;

  const [open, setOpen] = useState<'add' | 'menu' | 'photo' | 'rename' | 'remove' | 'view' | 'document' | null>(null);
  const [newName, setNewName] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  const renameBusy = useRef(false);
  const adding = useAddThing(reload, room);

  const items = useMemo(() => thingsInArea(itemsOf(things ?? []), room), [things, room]);
  const paints = items.filter((t) => t.kind === 'finish');
  const others = items.filter((t) => t.kind !== 'finish');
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
        picture={picture}
        url={link}
        onPicture={link ? () => setOpen('view') : undefined}
        title={room}
        detail={things ? countItems(items.length) : null}
        onEdit={location || own ? () => setOpen('menu') : undefined}
        editLabel="Edit this room"
        footer={(
          <Foot hint="Appliances, paint or photos">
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
            {others.length > 0 ? (
              <Section title="In this room"><ItemRows items={others} urls={urls} /></Section>
            ) : null}
            {paints.length > 0 ? (
              <Section title="Paint">
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  style={styles.strip}
                  contentContainerStyle={styles.stripRow}
                >
                  {paints.map((paint) => {
                    const colour = swatchColour(paint.spec);
                    const where = [paintAreas(paint.notes).join(', '), thingDetailLine(paint)].filter(Boolean).join(', ');
                    return (
                      <Pressable
                        key={paint.id}
                        onPress={() => navigation.navigate('ThingDetail', { thingId: paint.id })}
                        style={styles.paint}
                        accessibilityRole="button"
                        accessibilityLabel={[thingHeadline(paint), where].filter(Boolean).join(', ')}
                      >
                        {/* No colour recorded is an outline, never a grey that could be one. */}
                        <View style={[styles.swatch, colour ? { backgroundColor: colour } : styles.noColour]} />
                        <Text style={styles.paintName} numberOfLines={2}>{thingHeadline(paint)}</Text>
                        {where ? <Text style={styles.paintWhere} numberOfLines={2}>{where}</Text> : null}
                      </Pressable>
                    );
                  })}
                </ScrollView>
              </Section>
            ) : null}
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
            title="Paint"
            detail="Its colour, its code and where it went"
            onPress={() => {
              setOpen(null);
              adding.open({ room, name: 'Paint', kind: 'finish' });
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
          ? `It won't be offered in any Snag app. The ${items.length === 1 ? 'item' : `${items.length} items`} here, and any job filed in ${room}, keep the name, so this page stays while they are here.`
          : `It won't be offered in any Snag app. Any job filed in ${room} keeps the name.`}
        confirmLabel="Remove"
        destructive
        onCancel={() => setOpen(null)}
        onConfirm={() => { void remove(); }}
      />
      <PhotoViewer visible={open === 'view'} photos={link ? [link] : []} startIndex={0} onClose={() => setOpen(null)} />
      <AddThingSheet {...adding.sheet} recorded={itemsOf(things ?? [])} />
      {place ? (
        <AddDocumentSheet
          visible={open === 'document'}
          householdId={place.householdId}
          propertyId={place.id}
          things={subjectsOf(things ?? [])}
          locations={locations}
          onClose={() => setOpen(null)}
          onAdded={(documentId) => {
            setOpen(null);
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
  const papers = documents.filter((d) => d.wholeHouse);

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
            {items.length > 0 ? <Section title="Items"><ItemRows items={items} urls={urls} /></Section> : null}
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
  strip: { marginHorizontal: -20 },
  stripRow: { gap: 12, paddingHorizontal: 20, paddingTop: 4 },
  paint: { width: 146 },
  swatch: { height: 92, borderRadius: 15, borderWidth: 1, borderColor: 'rgba(23, 25, 27, 0.14)', marginBottom: 8 },
  noColour: { borderStyle: 'dashed', borderColor: '#7C868A' },
  paintName: { fontSize: 16, lineHeight: 21, fontWeight: Typography.semibold, color: Colors.textPrimary },
  paintWhere: { fontSize: 14, lineHeight: 19, color: Colors.textMuted },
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
