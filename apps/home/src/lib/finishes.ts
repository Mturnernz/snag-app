import { joinPaintAreas, paintAreas, swatchColour } from '@snag/supabase-queries';

import { itemPicture, type Picture } from './record';
import { PAINT_AREA_SUGGESTIONS, THING_KIND_FIELD_LABELS, type Thing, type ThingKind } from '../types';

/**
 * Paint, tiles, flooring, benchtops, wallpaper and stain: what a surface is
 * covered in, as opposed to an appliance.
 *
 * Each is recorded once per room, because where it went and what is left over
 * differ by room. This file is what reads those records as one finish used in
 * several places. Nothing is stored about the match.
 *
 * Paint is kind `finish` and everything else is kind `tile`, told apart by
 * `spec.finish`, so there was no migration and a wallpaper is never read as the
 * paint a room's picture is coloured with (`wallColour`).
 */
export const FINISH_TYPES = ['Paint', 'Tile', 'Flooring', 'Benchtop', 'Wallpaper', 'Stain'] as const;
export type FinishType = (typeof FINISH_TYPES)[number];

/** The heading over several. */
export const FINISH_HEADINGS: Record<FinishType, string> = {
  Paint: 'Paint', Tile: 'Tiles', Flooring: 'Flooring', Benchtop: 'Benchtops', Wallpaper: 'Wallpaper', Stain: 'Stain',
};

export const isFinish = (thing: Pick<Thing, 'kind'>) => thing.kind === 'finish' || thing.kind === 'tile';

export function finishTypeOf(thing: Pick<Thing, 'kind' | 'spec'>): FinishType {
  if (thing.kind === 'finish') return 'Paint';
  return FINISH_TYPES.find((type) => type !== 'Paint' && type === thing.spec?.finish) ?? 'Tile';
}

export const kindOfFinish = (type: FinishType): ThingKind => (type === 'Paint' ? 'finish' : 'tile');
/** What goes in `spec` to say which one it is. Paint and tile are said by their kind. */
export const specOfFinish = (type: FinishType): Record<string, string> => (
  type === 'Paint' || type === 'Tile' ? {} : { finish: type }
);

/** The surfaces each is usually on, offered as one-tap answers. */
export const FINISH_AREAS: Record<FinishType, string[]> = {
  Paint: PAINT_AREA_SUGGESTIONS,
  Tile: ['Floor', 'Walls', 'Splashback', 'Shower', 'Hearth'],
  Flooring: ['Floor', 'Stairs'],
  Benchtop: ['Benchtop', 'Island', 'Vanity', 'Windowsill'],
  Wallpaper: ['Walls', 'Feature wall', 'Ceiling'],
  Stain: ['Floor', 'Deck', 'Fence', 'Cladding', 'Doors', 'Window frames'],
};

/** An item's own words for its brand and model. A tile's brand is a brand here, not a range. */
export const fieldWords = (kind: ThingKind) => (
  kind === 'tile' ? { ...THING_KIND_FIELD_LABELS.tile, make: 'Brand' } : THING_KIND_FIELD_LABELS[kind]
);

/** One finish, and every record of it in the home. */
export interface Finish {
  /** Its first record, which is also what its page is opened by. */
  id: string;
  type: FinishType;
  name: string;
  make: string | null;
  code: string | null;
  colour: string | null;
  records: Thing[];
}

const plain = (text: string | null | undefined) => (text ?? '').toLowerCase().replace(/\s+/g, ' ').trim();
/** A code read past its spaces and dashes: `N93-005-105` and `n93 005 105` are one colour. */
const plainCode = (text: string | null | undefined) => (text ?? '').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');

const GENERIC = /^((main|feature|wall|floor|shower|splashback|bathroom|kitchen|exterior|interior|house|ceiling) )*(paint|tiles?|flooring|floor|carpet|vinyl|benchtops?|bench|wallpaper|stain)$/;
/**
 * *Paint*, *Wall Tile*: what sort of thing it is, not which one. Two of them
 * are never the same finish because they are both called that.
 */
export const isGenericName = (name: string | null) => !plain(name) || GENERIC.test(plain(name));

/**
 * The records of a home as finishes, in the order of their names.
 *
 * Two records are one finish when they are the same sort of thing and
 * - carry the same code, from the same brand or with one brand left blank, or
 * - have the same brand and the same name, where at least one has no code.
 *
 * Two different codes are two finishes whatever they are called, and Resene's
 * Ceiling White is not Dulux's.
 */
export function finishesOf(items: Thing[]): Finish[] {
  const groups: Thing[][] = [];
  const type = (thing: Thing) => finishTypeOf(thing);
  const all = items.filter(isFinish);
  const coded = all.filter((thing) => plainCode(thing.model));
  const uncoded = all.filter((thing) => !plainCode(thing.model));
  const codeOf = (group: Thing[]) => plainCode(group.find((one) => plainCode(one.model))?.model);
  const makeOf = (group: Thing[]) => plain(group.find((one) => plain(one.make))?.make);

  // Those with a brand first, so one with none joins the brand it belongs to.
  for (const thing of [...coded].sort((a, b) => Number(!plain(a.make)) - Number(!plain(b.make)))) {
    const make = plain(thing.make);
    const home = groups.find((group) => type(group[0]) === type(thing) && codeOf(group) === plainCode(thing.model)
      && (!make || !makeOf(group) || makeOf(group) === make));
    if (home) home.push(thing);
    else groups.push([thing]);
  }
  for (const thing of uncoded) {
    const home = isGenericName(thing.name) ? undefined : groups.find((group) => type(group[0]) === type(thing)
      && makeOf(group) === plain(thing.make)
      && group.some((one) => plain(one.name) === plain(thing.name)));
    if (home) home.push(thing);
    else groups.push([thing]);
  }

  return groups.map((group): Finish => {
    const said = (read: (thing: Thing) => string | null | undefined) => group
      .map((one) => read(one)?.trim()).find(Boolean) ?? null;
    const code = said((one) => one.model);
    const name = said((one) => (isGenericName(one.name) ? null : one.name));
    return {
      id: group[0].id,
      type: type(group[0]),
      name: name ?? code ?? said((one) => one.name) ?? type(group[0]),
      make: said((one) => one.make),
      code,
      colour: group.map((one) => swatchColour(one.spec)).find(Boolean) ?? null,
      records: [...group].sort((a, b) => placeOf(a).localeCompare(placeOf(b))),
    };
  }).sort((a, b) => a.name.localeCompare(b.name));
}

export const finishOf = (finishes: Finish[], thingId: string) => finishes
  .find((finish) => finish.records.some((one) => one.id === thingId)) ?? null;

export const placeOf = (thing: Pick<Thing, 'room'>) => thing.room ?? 'Whole house';

/** *Wan White, Resene*. */
export const finishTitle = (finish: Finish) => [finish.name, finish.make].filter(Boolean).join(', ');

/** *Hallway, Kitchen, Living room*: each room once. */
export const finishRooms = (finish: Finish) => [...new Set(finish.records.map(placeOf))].join(', ');

/** Where one record of it went: its surfaces, or the name that says so (*Floor Tile*). */
export const surfacesOf = (thing: Thing) => paintAreas(thing.notes).join(', ')
  || (thing.name && isGenericName(thing.name) && plain(thing.name).includes(' ') ? thing.name : '');

/** Its colour if any record of it has one, else a photo or a drawing. */
export function finishPicture(finish: Finish): Picture {
  const withPhoto = finish.records.find((one) => one.photoPaths.length > 0) ?? finish.records[0];
  const picture = itemPicture(withPhoto);
  return finish.colour
    ? { ...picture, path: finish.type === 'Paint' ? null : picture.path, colour: finish.colour }
    : picture;
}

/** Surfaces added to what a record already says, none of them twice. */
export function withAreas(notes: string | null, more: string[]): string | null {
  const now = paintAreas(notes);
  return joinPaintAreas([...now, ...more.filter((area) => !now.some((one) => plain(one) === plain(area)))]);
}

/**
 * The same finish recorded in another room. Its name, brand, code and colour
 * are copied. The sheen, the tint and what is left are not: they are about the
 * tin that was used there, which nobody has said is the same one.
 */
export function finishInput(finish: Finish, room: string | null, areas: string[]) {
  return {
    kind: kindOfFinish(finish.type),
    room,
    // *Floor Tile* is not copied onto a wall.
    name: finish.records.map((one) => one.name).find((name) => !isGenericName(name)) ?? finish.type,
    make: finish.make,
    model: finish.code,
    notes: joinPaintAreas(areas),
    photoPaths: [],
    documentPaths: [],
    spec: { ...specOfFinish(finish.type), ...(finish.colour ? { hex: finish.colour } : {}) },
  };
}
