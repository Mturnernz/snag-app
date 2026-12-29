import { addPhotos, type PhotoSource } from '@snag/app-core/lib/addPhotos';
import { createThing, deleteStoredFiles, deleteThing, updateThing } from '@snag/app-core/lib/supabase';

import type { Thing } from '../types';

/**
 * A photo of a room, kept as the room's own row (`lib/record.ts`). A new one
 * takes the old one's place: a room has one picture, and its file goes with it.
 */
export async function setRoomPhoto(
  place: { id: string; householdId: string }, room: string, now: Thing | null, source: PhotoSource,
): Promise<void> {
  await addPhotos(place.householdId, async (paths) => {
    const [first, ...rest] = paths;
    if (rest.length > 0) void deleteStoredFiles(rest);
    if (now) {
      await updateThing(now.id, { photoPaths: [first] });
      void deleteStoredFiles(now.photoPaths);
    } else {
      await createThing({
        propertyId: place.id, kind: 'fabric', name: `Photo of ${room}`, room, photoPaths: [first],
        spec: { role: 'room' },
      });
    }
  }, source);
}

export async function removeRoomPhoto(now: Thing): Promise<void> {
  await deleteThing(now.id);
  void deleteStoredFiles(now.photoPaths);
}
