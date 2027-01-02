import React, { useState } from 'react';
import { View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';

import { useHousehold } from '@snag/app-core/hooks/useHousehold';
import { showAlert } from '@snag/app-core/lib/alert';
import { useToast } from '@snag/app-core/hooks/useToast';
import { getThings } from '@snag/app-core/lib/supabase';
import Sheet from '@snag/app-core/components/Sheet';
import { renovations } from '@snag/integrations';

import AddDocumentSheet from '../components/AddDocumentSheet';
import AddFinishSheet from '../components/AddFinishSheet';
import AddNoteSheet from '../components/AddNoteSheet';
import AddThingSheet from '../components/AddThingSheet';
import { iconPicture, RecordRow } from '../components/RecordParts';
import { documentEmailEnabled } from '../lib/documentEmail';
import { FOR_NOTHING, type DocumentFor } from '../lib/documentForm';
import type { Finish } from '../lib/finishes';
import { itemsOf, subjectsOf } from '../lib/record';
import type { PlaceKind, RootStackParamList, Thing } from '../types';
import { useAddThing } from './useAddThing';

interface Options {
  /** Everything at the place. Absent, it is read as the sheet opens. */
  things?: Thing[] | null;
  /** Where it is filed, when that may not be the home being shown. */
  place?: { id: string; householdId: string; kind?: PlaceKind } | null;
  /** The room whose page this is, `null` for the whole house. Absent anywhere else. */
  room?: string | null;
  /** The item, boat, car or caravan whose page this is. */
  item?: Thing | null;
  vehicle?: Thing | null;
  /** The renovation whose page this is. */
  renovation?: { id: string; name: string } | null;
  onAdded: () => void | Promise<void>;
  /** The item a note was added to, as it now is. */
  onNoted?: (thing: Thing) => void;
}

/**
 * The Add button, the same on every page (the owner's decision): an item, a
 * document or a note, and nothing else.
 *
 * The page only says where it is, so what is added starts out filed there.
 * Anything particular to one page (a fact, a part, work done, a photo of a
 * room) has its own link in the section it belongs to, never a fourth choice.
 */
export function useAdd({ things, place, room, item = null, vehicle = null, renovation = null, onAdded, onNoted }: Options) {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { activeProperty, locations } = useHousehold();
  const { showToast } = useToast();
  const [open, setOpen] = useState<'menu' | 'document' | 'note' | 'finish' | null>(null);
  const [finish, setFinish] = useState<{ finish: Finish; room: string | null } | null>(null);
  const [read, setRead] = useState<Thing[]>([]);
  const home = place ?? activeProperty;
  const walkthrough = useAddThing(onAdded, room, { place, vehicle, renovation });

  const all = things ?? read;
  const about = item ?? vehicle;
  // Its page may be up before the rest of the place has been read.
  const known = subjectsOf(all);
  const subjects = about && !known.some((one) => one.id === about.id) ? [about, ...known] : known;
  const location = room ? locations.find((one) => one.name === room) ?? null : null;
  const target: DocumentFor = about
    ? { ...FOR_NOTHING, thingIds: [about.id] }
    : location ? { ...FOR_NOTHING, locationIds: [location.id] }
      : renovation ? FOR_NOTHING : { ...FOR_NOTHING, wholeHouse: true };

  function menu() {
    setOpen('menu');
    if (things === undefined && home) getThings(home.id).then(setRead, () => {});
  }

  function saved(words: string, documentId: string) {
    setOpen(null);
    showToast(words, { label: 'Open', onPress: () => navigation.navigate('DocumentDetail', { documentId }) });
    void onAdded();
  }

  const sheets = (
    <>
      <Sheet visible={open === 'menu'} title="Add" onClose={() => setOpen(null)}>
        <View>
          <RecordRow
            picture={iconPicture('thing')}
            title="An item"
            detail="With its service date"
            onPress={() => {
              setOpen(null);
              walkthrough.open(room === undefined ? null : { room });
            }}
          />
          <RecordRow
            picture={iconPicture('document')}
            title="A document"
            detail={documentEmailEnabled() ? 'From a photo, a file or your email' : 'From a photo or a file'}
            onPress={() => setOpen('document')}
          />
          <RecordRow
            picture={iconPicture('pencil')}
            title="A note"
            detail="In your own words"
            onPress={() => setOpen('note')}
          />
        </View>
      </Sheet>
      <AddThingSheet
        {...walkthrough.sheet}
        recorded={itemsOf(all)}
        onUseFinish={(one, where) => {
          walkthrough.sheet.onCancel();
          setFinish({ finish: one, room: where });
          setOpen('finish');
        }}
      />
      <AddFinishSheet
        visible={open === 'finish'}
        finish={finish?.finish ?? null}
        room={finish?.room}
        locations={locations}
        onAdd={walkthrough.addFinish}
        onClose={() => setOpen(null)}
      />
      {home ? (
        <>
          <AddDocumentSheet
            visible={open === 'document'}
            householdId={home.householdId}
            propertyId={home.id}
            things={subjects}
            locations={locations}
            about={about}
            room={location}
            renovation={renovation}
            onEmail={vehicle || !documentEmailEnabled() ? undefined : () => {
              setOpen(null);
              navigation.navigate('FindPapers');
            }}
            onClose={() => setOpen(null)}
            onAdded={(documentId) => saved('Saved', documentId)}
          />
          <AddNoteSheet
            visible={open === 'note'}
            propertyId={home.id}
            things={subjects}
            locations={locations}
            target={target}
            onClose={() => setOpen(null)}
            onSaved={(kept) => {
              if ('documentId' in kept) {
                if (!renovation) return saved('Note saved', kept.documentId);
                // The note is kept whatever happens here, so a refusal is said and never thrown.
                return void renovations.setDocument(kept.documentId, renovation.id).catch(() => {
                  showAlert('Partly saved', `The note is saved. It is not on ${renovation.name}: open it to add it there.`);
                }).then(() => saved('Note saved', kept.documentId));
              }
              setOpen(null);
              showToast('Note saved', kept.thing.id === item?.id ? undefined : {
                label: 'Open', onPress: () => navigation.navigate('ThingDetail', { thingId: kept.thing.id }),
              });
              onNoted?.(kept.thing);
              return void onAdded();
            }}
          />
        </>
      ) : null}
    </>
  );

  return {
    menu,
    sheets,
    openItem: walkthrough.open,
    openDocument: () => setOpen('document'),
    addRoom: walkthrough.addRoom,
    addFinish: walkthrough.addFinish,
  };
}
