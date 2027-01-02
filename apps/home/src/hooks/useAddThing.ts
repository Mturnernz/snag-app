import { useCallback, useState } from 'react';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';

import { areaWord, wholePlace, type ThingInput } from '@snag/supabase-queries';
import { useHousehold } from '@snag/app-core/hooks/useHousehold';
import { useToast } from '@snag/app-core/hooks/useToast';
import { createLocation, createThing, updateThing } from '@snag/app-core/lib/supabase';
import { showAlert } from '@snag/app-core/lib/alert';
import { finishInput, placeOf, withAreas, type Finish, type FinishType } from '../lib/finishes';
import { fileServiceJob } from '../lib/serviceJob';
import { typeOf } from '../lib/vehicles';
import type { PlaceKind, RootStackParamList, Thing, ThingKind } from '../types';

/** Where the walkthrough opens: a room already chosen, or a ghost already named. */
export type AddThingStart = {
  room?: string | null; name?: string | null; kind?: ThingKind;
  /** A new paint, tile or flooring: its name is asked with its code, on the last step. */
  finish?: FinishType;
} | null;

/**
 * Recording a thing, from whichever screen the + was pressed on.
 *
 * The House tab's grid and a room's own page both open the same
 * walkthrough, and both have to write the same way: `create_thing`, then the
 * service job its cycle asks for, then one toast. Two copies of that is two
 * places for "added to the house" to mean different things.
 *
 * `onAdded` re-reads whatever the calling screen shows. The sheet stays open on
 * a failure: everything typed is still in it, and the retry is the same button.
 *
 * **It says where the thing went, with a way there.** `showingRoom` is the room
 * whose page is on screen (null for Whole house), or undefined on the grid. A
 * weed killer recorded in the Garage from the grid used to say only *Added to
 * the house* — and the Garage, holding one thing, was the ninth tile of
 * thirteen, below the fold, so it read as lost and was recorded again. Now the
 * toast names the room and offers *Open*, unless that room is the page already
 * showing it.
 */
export function useAddThing(
  onAdded: () => void | Promise<void>,
  showingRoom?: string | null,
  { place, vehicle = null, renovation = null }: {
    /** Where it is filed, when that may not be the home being shown. */
    place?: { id: string; householdId: string; kind?: PlaceKind } | null;
    /** The boat, car or caravan it is a part of. It has no rooms, so none is asked. */
    vehicle?: Thing | null;
    /** The renovation it is part of. */
    renovation?: { id: string; name: string } | null;
  } = {},
) {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { household, activeProperty, locations, reloadLocations } = useHousehold();
  const { showToast } = useToast();
  const home = place ?? activeProperty;
  // One kept inside a home still has a boat's or a car's parts, not a kitchen's.
  const placeKind: PlaceKind = vehicle ? (typeOf(vehicle) === 'boat' ? 'boat' : 'vehicle') : home?.kind ?? 'home';
  const [visible, setVisible] = useState(false);
  const [start, setStart] = useState<AddThingStart>(null);

  const open = useCallback((next: AddThingStart = null) => {
    setStart(vehicle ? { room: null, ...next } : next);
    setVisible(true);
  }, [vehicle]);

  /**
   * A room added from here is a room everywhere. It writes to
   * `home.locations`, which is the same list the List tab groups by and capture
   * offers — rooms are a property's vocabulary, not one tab's.
   */
  async function addRoom(name: string): Promise<boolean> {
    if (!activeProperty) return false;
    try {
      await createLocation(activeProperty.id, name);
      await reloadLocations();
      showToast(`${name} added`);
      return true;
    } catch (err: any) {
      // The RPC refuses a blank name and a duplicate in words, so this is worth
      // showing rather than swallowing.
      showAlert(`Couldn't add that ${areaWord(placeKind)}`, err?.message ?? 'Please try again.');
      return false;
    }
  }

  /** Resolves false when the write was refused, so the sheet knows it is still open for a reason. */
  async function add(input: Omit<ThingInput, 'propertyId'>, firstService?: string | null): Promise<boolean> {
    if (!home) {
      showAlert('No place yet', 'Add a place before adding to the house record.');
      return false;
    }
    try {
      const created = await createThing({
        ...input, propertyId: home.id, ...(renovation ? { projectId: renovation.id } : {}), ...(vehicle ? { spec: { ...input.spec, vehicle: vehicle.id } } : {}),
      });
      setVisible(false);
      const room = created.room ?? null;
      // A service job filed with it is the bigger news, so its words win; the
      // way to the room is offered either way.
      const said = (await fileServiceJob(created, firstService)) ?? `Added to ${vehicle?.name ?? room ?? wholePlace(placeKind)}`;
      showToast(
        said,
        vehicle || room === showingRoom
          ? undefined
          : { label: 'Open', onPress: () => navigation.navigate('HouseRoom', { room }) },
      );
      await onAdded();
      return true;
    } catch (err: any) {
      showAlert("Couldn't add that", err?.message ?? 'Please try again.');
      return false;
    }
  }

  /**
   * A finish already recorded, used in another room: a record there with the
   * same name and code. In a room that has it already, the surfaces are added
   * to that record, because a second one would be the same paint listed twice.
   */
  async function addFinish(finish: Finish, room: string | null, areas: string[]): Promise<boolean> {
    const here = finish.records.find((one) => (one.room ?? null) === room);
    if (!here) return add(finishInput(finish, room, areas));
    const notes = withAreas(here.notes, areas);
    const joins = !!renovation && here.projectId !== renovation.id;
    try {
      if (notes !== here.notes || joins) {
        await updateThing(here.id, { notes, ...(joins ? { projectId: renovation.id } : {}) });
      }
      showToast(joins ? `Added to ${renovation.name}` : notes !== here.notes ? `Added to ${placeOf(here)}` : `Already recorded in ${placeOf(here)}`);
      await onAdded();
      return true;
    } catch (err: any) {
      showAlert("Couldn't add that", err?.message ?? 'Please try again.');
      return false;
    }
  }

  /**
   * A reading that landed after *Add it* is waiting on the thing's page. Said
   * once while the app is open, and the screen re-read so its *Label to check*
   * marker appears. Still no notifications: nothing is said once it is closed.
   */
  function lateReading(name: string, readable: boolean) {
    showToast(readable ? `Read the label for ${name} — check it` : `Couldn't read the label for ${name}`);
    onAdded();
  }

  /**
   * The walkthrough's *Open that one*: somebody about to record a second weed
   * killer in the Garage would rather see the first. Nothing is written.
   */
  function openThing(thingId: string) {
    setVisible(false);
    navigation.navigate('ThingDetail', { thingId });
  }

  return {
    open,
    addRoom,
    addFinish,
    /** Spread onto `<AddThingSheet>`. */
    sheet: {
      visible,
      locations,
      placeKind,
      pathPrefix: home?.householdId ?? household.id,
      start,
      onAddRoom: addRoom,
      onCancel: () => setVisible(false),
      onAdd: add,
      onLateReading: lateReading,
      onOpenThing: openThing,
      placeName: vehicle?.name ?? null,
    },
  };
}
