import {
  dayKey, paintAreas, swatchColour, thingDetailLine, thingHeadline, thingsInArea, wallColour,
} from '@snag/supabase-queries';
import type { IconName } from '@snag/app-core/components/Icon';
import { roomIcon } from '@snag/app-core/lib/roomIcon';

import type { DrawingName } from '../drawings/art';
import { drawingFor } from './itemDrawing';
import type { HouseDocument, Snag, Thing } from '../types';
import { doneName } from './upkeep';

/**
 * What a home keeps that is not an item: where to turn something off, a fact
 * about the house, a photo of a room, and a boat, car or caravan.
 *
 * They are rows in `home.things` of kind `fabric` (the kind for the building
 * itself, which the walkthrough never offers), told apart by `spec.role`. So
 * they are read, renamed with their room, exported and deleted by the functions
 * that already exist. **Every list of items takes `itemsOf`**, or the water
 * shut-off would be offered as something a receipt is for.
 */
export type RecordRole = 'shutoff' | 'fact' | 'room' | 'vehicle';

export function roleOf(thing: Thing): RecordRole | null {
  if (thing.kind !== 'fabric') return null;
  const role = thing.spec?.role;
  return role === 'shutoff' || role === 'fact' || role === 'room' || role === 'vehicle' ? role : null;
}

/**
 * The boat, car or caravan a part or a fact belongs to (`spec.vehicle`), when it
 * is still recorded. One whose vehicle has gone is the home's again, never lost.
 */
export const ownerOf = (thing: Thing, things: Thing[]): Thing | null => (thing.spec?.vehicle
  ? things.find((one) => one.id === thing.spec.vehicle && roleOf(one) === 'vehicle') ?? null
  : null);

/** The home's own items: nothing with a role, and no part of a vehicle. */
export const itemsOf = (things: Thing[]) => things
  .filter((thing) => roleOf(thing) === null && !ownerOf(thing, things));

/** Everything a document can be for: the home's items, its vehicles and their parts. */
export const subjectsOf = (things: Thing[]) => things
  .filter((thing) => roleOf(thing) === null || roleOf(thing) === 'vehicle');

export const factsOf = (things: Thing[]) => things
  .filter((thing) => roleOf(thing) === 'fact' && !ownerOf(thing, things))
  .sort((a, b) => a.createdAt.localeCompare(b.createdAt));

/** Water, power and gas, then anything else in the order it was added. */
export const shutOffsOf = (things: Thing[]) => things
  .filter((thing) => roleOf(thing) === 'shutoff')
  .sort((a, b) => {
    const rank = (t: Thing) => (USUAL_SHUT_OFFS.indexOf(t.name ?? '') + 1) || 9;
    return rank(a) - rank(b) || a.createdAt.localeCompare(b.createdAt);
  });

/** The row holding a room's own photo. The newest, should two phones each add one. */
export const roomPhotoOf = (things: Thing[], room: string) => things
  .filter((thing) => roleOf(thing) === 'room' && thing.room === room && thing.photoPaths.length > 0)
  .sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0] ?? null;

// ------------------------------------------------------------------- pictures

/** What stands for a room or an item: a photo, a drawing, its own colour or an icon. */
export interface Picture {
  path: string | null;
  drawing: { name: DrawingName; wall?: string | null } | null;
  colour: string | null;
  /** The colour's name, written on it where there is room. */
  colourName: string | null;
  icon: IconName;
  /** A paint, a tile or any other finish: in a list it is a circle of its colour, never a picture. */
  finish?: boolean;
}

const ROOM_DRAWINGS: Partial<Record<IconName, DrawingName>> = {
  'room-kitchen': 'kitchen',
  'room-living': 'living',
  'room-laundry': 'laundry',
  'room-bathroom': 'bathroom',
  'room-bedroom': 'bedroom',
  'room-garage': 'garage',
  'room-outside': 'outside',
  'room-hallway': 'hallway',
  'room-study': 'study',
  'room-deck': 'deck',
  'room-roof': 'roof',
};

/** `things` is the whole place's: the room's photo and its wall colour are both read from it. */
export function roomPicture(room: string, things: Thing[]): Picture {
  const here = thingsInArea(itemsOf(things), room);
  const wall = wallColour(here);
  const icon = roomIcon(room);
  const name = ROOM_DRAWINGS[icon];
  return {
    path: roomPhotoOf(things, room)?.photoPaths[0] ?? null,
    drawing: name ? { name, wall } : null,
    colour: wall,
    colourName: wall
      ? here.map((t) => (swatchColour(t.spec) === wall ? thingHeadline(t) : null)).find(Boolean) ?? null
      : null,
    icon,
  };
}

/** The other sides of a room's picture, when it is drawn as a box: its colour, or one from its drawing. */
const DRAWING_SIDES: Partial<Record<DrawingName, string>> = {
  kitchen: '#4C7262', laundry: '#8D9A9B', bathroom: '#6B98A4', bedroom: '#8A7F9C', living: '#C08F34',
  garage: '#8C9290', outside: '#5F8A55',
};
export const roomSide = (picture: Picture | undefined) => (
  (picture?.drawing && DRAWING_SIDES[picture.drawing.name]) ?? picture?.colour ?? '#6F7B80');

const KIND_ICONS: Record<Thing['kind'], IconName> = {
  appliance: 'thing',
  finish: 'paint',
  tile: 'tile',
  fitting: 'bulb',
  fabric: 'house',
  contact: 'phone',
  consumable: 'basket',
};

const VEHICLE_DRAWINGS: Record<string, DrawingName> = { boat: 'boat', car: 'car', caravan: 'caravan' };

export function itemPicture(thing: Pick<Thing, 'kind' | 'name' | 'spec' | 'photoPaths'>): Picture {
  if (thing.spec?.role === 'vehicle') {
    const type = VEHICLE_DRAWINGS[thing.spec.type];
    return {
      path: thing.photoPaths[0] ?? null, drawing: type ? { name: type } : null,
      colour: null, colourName: null, icon: 'thing',
    };
  }
  const finish = thing.kind === 'finish' || thing.kind === 'tile';
  const colour = finish ? swatchColour(thing.spec) : null;
  // A tile is drawn; the other finishes of its kind (lib/finishes.ts) are not tiles.
  const other = thing.kind === 'tile' ? thing.spec?.finish : undefined;
  // Tablets are not a dishwasher, so a consumable is a pack whatever its name.
  const name: DrawingName | null = thing.kind === 'finish' || thing.kind === 'contact' || other ? null
    : thing.kind === 'tile' ? 'tile'
      : thing.kind === 'consumable' ? 'pack'
        : drawingFor(thing.name) ?? (thing.kind === 'appliance' ? 'appliance' : null);
  return {
    // A tin of paint is known by its colour before the photo of its lid.
    path: colour && thing.kind === 'finish' ? null : thing.photoPaths[0] ?? null,
    drawing: name ? { name } : null,
    colour,
    colourName: null,
    icon: other === 'Wallpaper' || other === 'Stain' ? 'paint' : thing.kind === 'fitting' ? 'wrench' : KIND_ICONS[thing.kind],
    ...(finish ? { finish } : null),
  };
}

/** What nearly every home has, and is asked for until it is recorded or said not to be there. */
export const USUAL_SHUT_OFFS = ['Water', 'Power', 'Gas'];

export const SHUT_OFFS: Record<string, { drawing: DrawingName; icon: IconName; colour: string }> = {
  Water: { drawing: 'water', icon: 'drop', colour: '#2F6F9D' },
  Power: { drawing: 'power', icon: 'bolt', colour: '#8A5C00' },
  Gas: { drawing: 'gas', icon: 'flame', colour: '#A83F2B' },
};
export const OTHER_SHUT_OFF = { drawing: null, icon: 'wrench' as IconName, colour: '#4B5B63' };

// ----------------------------------------------------------------------- tone

/** The panel a room's items show their model on. Buttons are one green everywhere. */
export interface Tone { panel: string }

const TONES = {
  green: { panel: '#C9E9DD' },
  blue: { panel: '#CBE5F5' },
  gold: { panel: '#FBE59B' },
  clay: { panel: '#FFDCCF' },
  grey: { panel: '#DBE6EB' },
} satisfies Record<string, Tone>;

const ROOM_TONES: Partial<Record<IconName, Tone>> = {
  'room-living': TONES.blue,
  'room-laundry': TONES.grey,
  'room-bathroom': TONES.grey,
  'room-bedroom': TONES.gold,
  'room-study': TONES.blue,
  'room-garage': TONES.clay,
  'room-shed': TONES.clay,
};

export const roomTone = (room: string | null): Tone => (
  room === null ? TONES.green : ROOM_TONES[roomIcon(room)] ?? TONES.green
);

export const SHUT_TONES: Record<string, Tone> = { Water: TONES.blue, Power: TONES.gold, Gas: TONES.clay };

// ---------------------------------------------------------------------- words

/** What a room holds, for a line under its name. Its documents are counted only when they are all it has. */
export const countRoom = (items: number, papers: number) => (items === 0 && papers > 0
  ? papers === 1 ? '1 document' : `${papers} documents` : countItems(items));

/** The documents tagged with a room. */
export const papersInRoom = (documents: HouseDocument[], room: string) =>
  documents.filter((d) => d.rooms.some((one) => one.name === room));

/** An item's own documents. Work somebody typed in is its history, not its paperwork. */
export const papersOf = (thing: Thing, documents: HouseDocument[]) =>
  documents.filter((d) => !isWorkDone(d) && d.things.some((one) => one.id === thing.id));

/** How many documents are under an item, a file with no details of its own yet being one. */
export const countPapers = (thing: Thing, documents: HouseDocument[]) =>
  papersOf(thing, documents).length + thing.documentPaths.length;

/** The documents not already drawn under one of these items. */
export const papersNotUnder = (items: Thing[], documents: HouseDocument[]) =>
  documents.filter((d) => !items.some((thing) => d.things.some((one) => one.id === thing.id)));

export const countItems = (n: number) => (n === 0 ? 'No items recorded' : n === 1 ? '1 item' : `${n} items`);

/** The line under an item's name: its make and model, where a paint went, or its room. */
export function itemLine(thing: Thing, inRoom = false): string {
  const areas = thing.kind === 'finish' || thing.kind === 'tile' ? paintAreas(thing.notes).join(', ') : '';
  const facts = [areas, thingDetailLine(thing)].filter(Boolean).join(', ');
  return facts || (inRoom || thing.spec?.vehicle || thing.spec?.role === 'vehicle' ? '' : thing.room ?? 'Whole house');
}

/** The same line said away from its room: the room first, so one paint in two rooms reads as two. */
export function itemLineAway(thing: Thing): string {
  return [thing.room ?? 'Whole house', itemLine(thing, true)].filter(Boolean).join(', ');
}

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September',
  'October', 'November', 'December'];

/** *12 December*, with the year only when it is another one. Takes an instant, answers in local days. */
export function dayWords(instant: string, now: Date = new Date()): string {
  const [y, m, d] = dayKey(instant).split('-').map(Number);
  return `${d} ${MONTHS[m - 1]}${y === now.getFullYear() ? '' : ` ${y}`}`;
}

/** The same for a day with no time in it, which is that day wherever the phone is. */
export function onDay(iso: string, now: Date = new Date()): string {
  const [y, m, d] = iso.split('-').map(Number);
  return `${d} ${MONTHS[m - 1]}${y === now.getFullYear() ? '' : ` ${y}`}`;
}

/** *November 2023*, or *12 November 2023* when a day was given. */
export function dateWords(iso: string | null): string {
  if (!iso) return '';
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number);
  if (!y || !m) return iso;
  return `${d && d !== 1 ? `${d} ` : ''}${MONTHS[m - 1]} ${y}`;
}

// -------------------------------------------------------------------- history

export interface HistoryEntry {
  key: string;
  title: string;
  /** For the order. Newest first. */
  when: string;
  by: string | null;
  amount: number | null;
  documentId: string | null;
}

/** Work done, as somebody typed it: a dated note about an item, with no pages. */
export const isWorkDone = (document: HouseDocument) => document.kind === 'note' && !!document.dated
  && document.things.length > 0 && document.photoPaths.length + document.documentPaths.length === 0;

/**
 * What has happened to an item: when it went in, the last service ticked off,
 * and the work somebody recorded. Nothing is guessed: each entry is a date the
 * record already holds. A service is left out when the work it was recorded
 * with says the same day.
 */
export function historyOf(thing: Thing, documents: HouseDocument[], service: Snag | null): HistoryEntry[] {
  const work = documents.filter((d) => isWorkDone(d) && d.things.some((t) => t.id === thing.id));
  const entries: HistoryEntry[] = work.map((d) => ({
    key: d.id, title: d.name, when: d.dated!, by: d.fromName, amount: d.amount, documentId: d.id,
  }));
  if (service?.lastDoneAt) {
    const when = dayKey(service.lastDoneAt);
    const said = work.some((d) => (/servic/i.test(d.name) || d.name === doneName(service))
      && Math.abs(new Date(d.dated!).getTime() - new Date(when).getTime()) < 45 * 86_400_000);
    if (!said) {
      entries.push({
        key: 'service', title: doneName(service), when, by: thing.spec.servicedBy ?? null, amount: null, documentId: null,
      });
    }
  }
  if (thing.installedAt) {
    entries.push({
      key: 'installed', title: 'Installed', when: thing.installedAt, by: null, amount: null, documentId: null,
    });
  }
  return entries.sort((a, b) => b.when.localeCompare(a.when));
}

/**
 * The room or item a document is for, short enough for a pill: the item first,
 * because it says more than its room does, and how many others there are. A
 * document about the whole house is linked to no one thing, so it has none.
 */
export function documentTag(
  document: Pick<HouseDocument, 'things' | 'rooms' | 'projectName'>, about?: string,
): { name: string; more: number } | null {
  const names = [
    ...document.things.filter((t) => t.id !== about)
      .map((t) => t.name || [t.make, t.model].filter(Boolean).join(' ') || 'Item'),
    ...document.rooms.map((r) => r.name),
    ...(document.projectName ? [document.projectName] : []),
  ];
  return names.length > 0 ? { name: names[0], more: names.length - 1 } : null;
}

/** Documents under the month on each one, in the order they come (newest first), with the undated last. */
export function documentsByMonth<T extends { dated: string | null }>(documents: T[]): { title: string; documents: T[] }[] {
  const months = new Map<string, T[]>();
  for (const one of documents) {
    // The date is a day with no time in it, so its month is read off the words.
    const key = one.dated?.slice(0, 7) ?? '';
    months.set(key, [...(months.get(key) ?? []), one]);
  }
  return [...months].sort(([a], [b]) => b.localeCompare(a)).map(([key, held]) => ({
    title: key ? `${MONTHS[Number(key.slice(5)) - 1]} ${key.slice(0, 4)}` : 'No date',
    documents: held,
  }));
}
