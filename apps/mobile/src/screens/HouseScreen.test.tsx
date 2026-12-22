import React from 'react';
import { StyleSheet } from 'react-native';
import TestRenderer from 'react-test-renderer';
import { render } from '@snag/app-core/test/render';
import { Colors } from '@snag/app-core/constants/theme';
import HouseScreen from './HouseScreen';
import { FirstCaptureProvider } from '@snag/app-core/hooks/useFirstCapture';
import { COMMON_ROOMS } from '../types';
import AsyncStorage from '@react-native-async-storage/async-storage';

// Label reading is off for v1 (lib/labelReading.ts). These specs pin how it
// behaves when it is on, so it comes back as it went; the off state has its own.
const LABEL_FLAG = process.env.EXPO_PUBLIC_LABEL_READING;
beforeAll(() => { process.env.EXPO_PUBLIC_LABEL_READING = 'on'; });
afterAll(() => {
  if (LABEL_FLAG === undefined) delete process.env.EXPO_PUBLIC_LABEL_READING;
  else process.env.EXPO_PUBLIC_LABEL_READING = LABEL_FLAG;
});

// The House tab is a grid of rooms, each opening a page of its own. It still
// arrives furnished, and the rule the whole design rests on is still that a
// ghost is never a row. These pin the places that distinction can silently
// blur — the counts, the tile's list and the search — plus the order the grid
// is read in, the wall colour a tile is painted in and the words measured
// against it, the door into each room, and the controls that were taken away:
// the by-kind rail and the fold.

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
const mock_navigate = jest.fn();
jest.mock('@react-navigation/native', () => ({
  useNavigation: () => ({ navigate: mock_navigate, addListener: () => () => {} }),
}));
jest.mock('../components/AddThingSheet', () => {
  const React = require('react');
  const { Text } = require('react-native');
  return {
    __esModule: true,
    default: (props: any) => {
      (global as any).__addSheet = props;
      return React.createElement(Text, null, 'add sheet');
    },
  };
});

const mock_writeExport = jest.fn().mockResolvedValue({ fileName: 'house.csv', path: null });
jest.mock('@snag/app-core/lib/exportFile', () => ({
  writeExport: (...a: unknown[]) => mock_writeExport(...a),
  // Photographs ride in the PDF only. Fetching them is `exportFile`'s own
  // business and is pinned in `exportFile.test.ts` against the real library;
  // what this file cares about is which rows reached the extract.
  loadExportImages: async () => [],
}));

const mock_createLocation = jest.fn();
const mock_getThings = jest.fn();
const mock_getAbsentThings = jest.fn();
const mock_markThingAbsent = jest.fn();
const mock_getLabelReadingsToCheck = jest.fn();
const mock_createThing = jest.fn();
jest.mock('@snag/app-core/lib/supabase', () => ({
  getLabelReadingsToCheck: (...a: unknown[]) => mock_getLabelReadingsToCheck(...a),
  getThings: (...a: unknown[]) => mock_getThings(...a),
  getAbsentThings: (...a: unknown[]) => mock_getAbsentThings(...a),
  markThingAbsent: (...a: unknown[]) => mock_markThingAbsent(...a),
  getFileUrls: jest.fn().mockResolvedValue({}),
  createThing: (...a: unknown[]) => mock_createThing(...a),
  createLocation: (...a: unknown[]) => mock_createLocation(...a),
}));
jest.mock('../lib/serviceJob', () => ({ fileServiceJob: jest.fn() }));
const mock_showToast = jest.fn();
jest.mock('@snag/app-core/hooks/useToast', () => ({ useToast: () => ({ showToast: mock_showToast }) }));
jest.mock('@snag/app-core/lib/alert', () => ({ showAlert: jest.fn() }));
jest.mock('@snag/app-core/hooks/useHousehold', () => ({ useHousehold: () => (global as any).__household }));

const thing = (over: Partial<any>): any => ({
  id: 'x', householdId: 'h', propertyId: 'p', kind: 'appliance',
  name: 'A thing', room: null, photoPaths: [],
  make: null, model: null, serial: null, consumables: [], documentPaths: [],
  installedAt: null, warrantyUntil: null, serviceDays: null, spec: {}, notes: null,
  createdBy: 'me', createdAt: '2026-09-01T00:00:00Z', updatedAt: '2026-09-01T00:00:00Z',
  propertyName: 'Home', snagCount: 0, openSnagCount: 0,
  ...over,
});

/** Laundry and Deck keep the catalogue small enough to assert on exactly. */
function arrange(locations = ['Laundry', 'Deck', 'Elsewhere']) {
  (global as any).__household = {
    household: { id: 'h', name: 'Home', createdAt: '2026-01-01T00:00:00Z' },
    profile: { id: 'me', displayName: 'Me' },
    members: [],
    properties: [{ id: 'p', householdId: 'h', name: 'Home' }],
    activeProperty: { id: 'p', householdId: 'h', name: 'Home' },
    setActiveProperty: jest.fn(),
    locations: locations.map((name, i) => ({ id: `l${i}`, propertyId: 'p', name, sortOrder: i + 1 })),
    reloadLocations: mock_reloadLocations,
    refresh: jest.fn(),
    reloadAccount: jest.fn(),
  };
}

const mock_reloadLocations = jest.fn().mockResolvedValue(undefined);

const settle = () => TestRenderer.act(async () => {});

const walk = (node: any): string =>
  (node.children ?? []).map((c: any) => (typeof c === 'string' ? c : walk(c))).join('');

const texts = (r: ReturnType<typeof render>) => r.getAllByType('Text').map(walk);

async function search(r: ReturnType<typeof render>, query: string) {
  const field = r.root.findAll(
    (n: any) => typeof n.type === 'string' && n.props?.accessibilityLabel === 'Search the house record',
    { deep: true }
  )[0];
  await TestRenderer.act(async () => field.props.onChangeText(query));
}

/** The tile for a room. */
const tile = (r: ReturnType<typeof render>, room: string) =>
  r.root.findAll(
    (n: any) => typeof n.type !== 'string' && !!n.props?.onPress
      && n.props?.accessibilityLabel === `Open ${room}`,
    { deep: true },
  )[0];

const tileBackground = (r: ReturnType<typeof render>, room: string) =>
  StyleSheet.flatten(tile(r, room).props.style).backgroundColor;

/** The colour a host Text reading exactly `text` is drawn in. */
const colourOf = (r: ReturnType<typeof render>, text: string) =>
  StyleSheet.flatten(r.getByText(text).props.style).color;

/** The opacity of the bullet row holding `line`, or undefined when it has none. */
const rowOpacity = (r: ReturnType<typeof render>, line: string) => {
  const rows = r.getAllByType('View').filter((n: any) => walk(n) === line
    && StyleSheet.flatten(n.props.style)?.flexDirection === 'row');
  return StyleSheet.flatten(rows[0].props.style).opacity;
};

const paint = (id: string, room: string, name: string, notes: string, hex: string) =>
  thing({ id, name, room, kind: 'finish', notes, spec: { hex } });

const pressable = (r: ReturnType<typeof render>, label: string) =>
  r.root.findAll(
    (n: any) => typeof n.type !== 'string' && n.props?.accessibilityLabel === label && !!n.props?.onPress,
    { deep: true }
  )[0];

/** Every room tile, in the order drawn, by name. */
const tiles = (r: ReturnType<typeof render>) => {
  const labels = r.root.findAll(
    (n: any) => typeof n.type !== 'string' && !!n.props?.onPress
      && /^Open .+$/.test(n.props?.accessibilityLabel ?? ''),
    { deep: true },
  ).map((n: any) => (n.props.accessibilityLabel as string).slice('Open '.length));
  // A Pressable renders through more than one composite; keep each label once.
  return labels.filter((label, i) => labels.indexOf(label) === i);
};

const showAllRooms = async (r: ReturnType<typeof render>) => {
  await TestRenderer.act(async () => pressable(r, 'All rooms').props.onPress());
};

beforeEach(() => {
  jest.clearAllMocks();
  (AsyncStorage as any).__reset();
  arrange();
  mock_getThings.mockResolvedValue([]);
  mock_getAbsentThings.mockResolvedValue([]);
  mock_markThingAbsent.mockResolvedValue(undefined);
  mock_getLabelReadingsToCheck.mockResolvedValue([]);
  mock_createLocation.mockResolvedValue(undefined);
  mock_reloadLocations.mockResolvedValue(undefined);
});

describe('HouseScreen', () => {
  it('arrives furnished rather than empty, in the seeded room order', async () => {
    // Day one, before anybody has typed a model number. An empty state here is
    // the failure this whole design exists to avoid: a tab that answers nothing
    // on the day it ships never gets opened again.
    const result = render(<HouseScreen />);
    await settle();

    expect(texts(result)).not.toContain('Nothing recorded yet');
    // Elsewhere is the location seed's escape hatch — suggesting its contents
    // would be nonsense, so it gets no tile at all.
    expect(tiles(result)).toEqual(['Laundry', 'Deck']);
    // Nothing recorded, so there is nothing to choose between.
    expect(texts(result)).not.toContain('All rooms');
  });

  it('draws the rooms without waiting for the photos to be signed', async () => {
    // A colour-scheme reload once put this tab behind a signing call that took
    // twenty seconds: "30 recorded" over an empty page, read as the record gone.
    const { getFileUrls } = require('@snag/app-core/lib/supabase');
    getFileUrls.mockReturnValueOnce(new Promise(() => {}));
    mock_getThings.mockResolvedValue([
      thing({ id: 'w', name: 'Washing machine', room: 'Laundry', photoPaths: ['h/w.jpg'] }),
    ]);
    const result = render(<HouseScreen />);
    await settle();

    expect(tiles(result)).toEqual(['Laundry']);
    expect(texts(result)).toContain('Add a room');
    expect(texts(result).join(' ')).toContain('1 recorded');
  });

  it('never says "0 recorded" before the record has been read', async () => {
    mock_getThings.mockReturnValue(new Promise(() => {}));
    const result = render(<HouseScreen />);
    await settle();

    expect(texts(result).join(' ')).not.toContain('recorded');
    expect(tiles(result)).toEqual([]);
    expect(pressable(result, 'Try again')).toBeUndefined();
  });

  it('keeps waiting, rather than failing, while there is no place to read yet', async () => {
    (global as any).__household = { ...(global as any).__household, activeProperty: null };
    const result = render(<HouseScreen />);
    await settle();

    expect(mock_getThings).not.toHaveBeenCalled();
    expect(texts(result)).not.toContain("Couldn't load the house record");
    expect(tiles(result)).toEqual([]);
  });

  it('says the record could not be read, rather than drawing empty rooms', async () => {
    jest.spyOn(console, 'error').mockImplementation(() => {});
    mock_getThings.mockRejectedValueOnce(new Error('offline'));
    const result = render(<HouseScreen />);
    await settle();

    expect(texts(result)).toContain("Couldn't load the house record");
    expect(tiles(result)).toEqual([]);
    expect(texts(result)).not.toContain('Not recorded yet');

    mock_getThings.mockResolvedValueOnce([thing({ id: 'w', name: 'Dryer', room: 'Laundry' })]);
    await TestRenderer.act(async () => pressable(result, 'Try again').props.onPress());
    expect(tiles(result)).toEqual(['Laundry']);
    (console.error as jest.Mock).mockRestore();
  });

  it("names the place, not the household, for somebody on one place of two", async () => {
    const bay = { id: 'b', householdId: 'h', name: 'Martins Bay' };
    (global as any).__household = {
      ...(global as any).__household,
      household: { id: 'h', name: '32 Le Roy', createdAt: '2026-01-01T00:00:00Z' },
      properties: [bay],
      activeProperty: bay,
    };
    const result = render(<HouseScreen />);
    await settle();

    expect(texts(result)).toContain('Martins Bay');
    expect(texts(result)).not.toContain('32 Le Roy');
  });

  it('says a suggestion is not recorded before it names one', async () => {
    // A tile for a room with nothing recorded names what it probably has —
    // which is exactly where a suggestion could be read as a record, so the
    // words come first, and the tile is never painted: it has no paint.
    const result = render(<HouseScreen />);
    await settle();

    const all = texts(result);
    const note = all.indexOf('Not recorded yet');
    expect(note).toBeGreaterThan(-1);
    for (const name of ['Washing machine', 'Dryer', 'Water filter', 'Paint']) {
      expect(all.indexOf(name)).toBeGreaterThan(note);
    }
    expect(tileBackground(result, 'Laundry')).toBe(Colors.surface);
  });

  it('shows the recorded rooms, with no count on a tile, and all of them when asked', async () => {
    mock_getThings.mockResolvedValue([
      thing({ id: '1', name: 'Washing machine', room: 'Laundry' }),
      thing({ id: '2', name: 'Dryer', room: 'Laundry' }),
    ]);
    const result = render(<HouseScreen />);
    await settle();

    expect(tiles(result)).toEqual(['Laundry']);
    expect(texts(result).some((t) => /\d+ of \d+/.test(t))).toBe(false);
    const all = texts(result);
    // Once anything is recorded the tile names the records, and only those —
    // a bullet each, and not one of what the room still suggests.
    expect(all).toContain('Dryer');
    expect(all).toContain('Washing machine');
    expect(all).not.toContain('Water filter');
    // The header counts records, never ghosts — the first place the two would
    // blur is a number that includes both.
    expect(all).toContain('2 recorded');

    await showAllRooms(result);
    expect(tiles(result)).toEqual(['Laundry', 'Deck']);
    // Remembered on this device for the next visit.
    expect(await AsyncStorage.getItem('snag.house.view')).toBe('all');
    const again = render(<HouseScreen />);
    await settle();
    expect(tiles(again)).toEqual(['Laundry', 'Deck']);
  });

  it('leads with the room holding the most', async () => {
    // The grid is an index somebody reads to find where the record is, so the
    // busiest room is first — Deck's two things before Laundry's one, against
    // the seeded order.
    mock_getThings.mockResolvedValue([
      thing({ id: '1', name: 'Dryer', room: 'Laundry' }),
      thing({ id: '2', name: 'Deck stain', room: 'Deck', kind: 'finish' }),
      thing({ id: '3', name: 'Heater', room: 'Deck' }),
    ]);
    const result = render(<HouseScreen />);
    await settle();

    expect(tiles(result)).toEqual(['Deck', 'Laundry']);
  });

  it("paints a tile in its main wall's colour, and never a feature wall's", async () => {
    // A bedroom painted white with one forest green wall is a white room.
    arrange(['Hallway', 'Bedroom']);
    mock_getThings.mockResolvedValue([
      paint('1', 'Hallway', 'Wan White', 'Main wall', '#E4E2DC'),
      paint('2', 'Bedroom', 'Half Forest Green', 'Feature wall', '#405341'),
    ]);
    const result = render(<HouseScreen />);
    await settle();

    expect(tileBackground(result, 'Hallway')).toBe('#E4E2DC');
    expect(tileBackground(result, 'Bedroom')).toBe(Colors.surface);
  });

  it('writes in white on a dark wall and in ink on a pale one', async () => {
    arrange(['Hallway', 'Bedroom']);
    mock_getThings.mockResolvedValue([
      paint('1', 'Hallway', 'Wan White', 'Main wall', '#E4E2DC'),
      paint('2', 'Bedroom', 'Half Forest Green', 'Walls', '#405341'),
    ]);
    const result = render(<HouseScreen />);
    await settle();

    expect(tileBackground(result, 'Bedroom')).toBe('#405341');
    expect(colourOf(result, 'Bedroom')).toBe(Colors.white);
    expect(colourOf(result, 'Half Forest Green')).toBe(Colors.white);
    expect(colourOf(result, 'Hallway')).toBe(Colors.textPrimary);
  });

  it('lists four and fades them out when a room holds more', async () => {
    arrange(['Kitchen']);
    const names = ['Chest freezer', 'Cooktop', 'Dishwasher', 'Fridge', 'Microwave'];
    mock_getThings.mockResolvedValue(names.map((name, i) => thing({ id: `${i}`, name, room: 'Kitchen' })));
    const result = render(<HouseScreen />);
    await settle();

    const all = texts(result);
    for (const name of names.slice(0, 4)) expect(all).toContain(name);
    expect(all).not.toContain('Microwave');
    expect(rowOpacity(result, 'Chest freezer')).toBe(1);
    expect(rowOpacity(result, 'Fridge')).toBeLessThan(rowOpacity(result, 'Dishwasher'));
    expect(rowOpacity(result, 'Dishwasher')).toBeLessThan(rowOpacity(result, 'Cooktop'));
  });

  it('does not fade a list that is all there', async () => {
    // Fading the last of four would hide a line and claim there was more.
    arrange(['Kitchen']);
    const names = ['Chest freezer', 'Cooktop', 'Dishwasher', 'Fridge'];
    mock_getThings.mockResolvedValue(names.map((name, i) => thing({ id: `${i}`, name, room: 'Kitchen' })));
    const result = render(<HouseScreen />);
    await settle();

    for (const name of names) expect(rowOpacity(result, name)).toBeUndefined();
  });

  it('puts things with no room under Whole house, last and unfurnished', async () => {
    mock_getThings.mockResolvedValue([
      thing({ id: '1', name: 'Meter box', room: null }),
      thing({ id: '2', name: 'Dryer', room: 'Laundry' }),
    ]);
    const result = render(<HouseScreen />);
    await settle();

    const all = tiles(result);
    expect(all[all.length - 1]).toBe('Whole house');
  });

  it('opens a room on its own page', async () => {
    mock_getThings.mockResolvedValue([thing({ id: '1', name: 'Meter box', room: null })]);
    const result = render(<HouseScreen />);
    await settle();

    await showAllRooms(result);
    await TestRenderer.act(async () => pressable(result, 'Open Laundry').props.onPress());
    expect(mock_navigate).toHaveBeenCalledWith('HouseRoom', { room: 'Laundry' });

    // Whole house is the page for things with no room, so it goes as null
    // rather than as a room called "Whole house".
    await TestRenderer.act(async () => pressable(result, 'Open Whole house').props.onPress());
    expect(mock_navigate).toHaveBeenCalledWith('HouseRoom', { room: null });
  });

  it('answers a search flat, with no ghosts and no tiles in the result', async () => {
    // A ghost in a search result is the app offering something it does not
    // have, to somebody standing in a shop.
    mock_getThings.mockResolvedValue([
      thing({ id: '1', name: 'Washing machine', room: 'Laundry', make: 'Fisher & Paykel' }),
    ]);
    const result = render(<HouseScreen />);
    await settle();
    await search(result, 'wash');

    const all = texts(result);
    expect(all).toContain('1 found');
    expect(all).toContain('Washing machine');
    expect(all.some((t) => t.startsWith('Not recorded yet'))).toBe(false);
    expect(tiles(result)).toEqual([]);
    // The record's own count is about the record, not about the answer on
    // screen, so it stands down while a search is running.
    expect(all).not.toContain('1 recorded');
  });

  it('opens a search result on its spec sheet', async () => {
    mock_getThings.mockResolvedValue([thing({ id: 'w1', name: 'Washing machine', room: 'Laundry' })]);
    const result = render(<HouseScreen />);
    await settle();
    await search(result, 'wash');

    await TestRenderer.act(async () => pressable(result, 'Washing machine').props.onPress());
    expect(mock_navigate).toHaveBeenCalledWith('ThingDetail', { thingId: 'w1' });
  });

  // A label read after *Add it* waits on the thing's page. The pill is how
  // somebody finds out, so it is absent at nought and counts only what is
  // ready to check — never one still being read.
  it('says how many labels are waiting to be checked, and nothing at nought', async () => {
    mock_getThings.mockResolvedValue([
      thing({ id: '1', name: 'Washing machine', room: 'Laundry' }),
      thing({ id: '2', name: 'Dryer', room: 'Laundry' }),
    ]);
    const none = render(<HouseScreen />);
    await settle();
    expect(texts(none).some((t) => /label/.test(t))).toBe(false);

    mock_getLabelReadingsToCheck.mockResolvedValue([
      { id: 'r1', thingId: '1', status: 'read' },
      { id: 'r2', thingId: '2', status: 'pending' },
    ]);
    const some = render(<HouseScreen />);
    await settle();
    expect(texts(some)).toContain('1 label to check');
    expect(mock_getLabelReadingsToCheck).toHaveBeenCalledWith('p');

    await TestRenderer.act(async () => pressable(some, '1 label to check').props.onPress());
    expect(mock_navigate).toHaveBeenCalledWith('ThingDetail', { thingId: '1' });

    // And a search result carrying one says so on its row.
    await search(some, 'wash');
    expect(texts(some)).toContain('Label to check');
  });

  it('draws the record when the readings cannot be fetched', async () => {
    mock_getThings.mockResolvedValue([thing({ id: '1', name: 'Washing machine', room: 'Laundry' })]);
    mock_getLabelReadingsToCheck.mockRejectedValue(new Error('offline'));
    const result = render(<HouseScreen />);
    await settle();
    expect(texts(result)).toContain('1 recorded');
    expect(texts(result).some((t) => /label/.test(t))).toBe(false);
  });

  it('adds a room to the tags everything else uses, not just this tab', async () => {
    // A conservatory, a study, a movie room. `home.locations` is the same list
    // the List tab groups by and capture offers, so a room added here is a room
    // everywhere — two places keeping separate ideas of what rooms exist is how
    // the two tabs stop describing the same house.
    const result = render(<HouseScreen />);
    await settle();
    await TestRenderer.act(async () => pressable(result, 'Add a room').props.onPress());

    const field = result.root.findAll(
      (n: any) => typeof n.type === 'string' && n.props?.accessibilityLabel === 'Name the room',
      { deep: true }
    )[0];
    await TestRenderer.act(async () => field.props.onChangeText('Conservatory'));
    await TestRenderer.act(async () => pressable(result, 'Add the room').props.onPress());

    expect(mock_createLocation).toHaveBeenCalledWith('p', 'Conservatory');
    expect(mock_reloadLocations).toHaveBeenCalled();
  });

  it('opens a room the place already has, rather than refusing it', async () => {
    // The Garage was there all along — hidden under *Recorded* while it held
    // nothing, and the ninth tile of thirteen once it held a weed killer — so
    // somebody typed it here, and the server's refusal came up as a browser
    // alert calling it a tag. Now nothing is written and the room opens.
    arrange(['Laundry', 'Garage', 'Deck']);
    mock_getThings.mockResolvedValue([thing({ id: 'd', name: 'Dryer', room: 'Laundry' })]);
    const result = render(<HouseScreen />);
    await settle();
    expect(tile(result, 'Garage')).toBeUndefined();

    await TestRenderer.act(async () => pressable(result, 'Add a room').props.onPress());
    const field = result.root.findAll(
      (n: any) => typeof n.type === 'string' && n.props?.accessibilityLabel === 'Name the room',
      { deep: true }
    )[0];
    await TestRenderer.act(async () => field.props.onChangeText('garage'));
    expect(texts(result)).toContain('Garage is already a room here');

    await TestRenderer.act(async () => pressable(result, 'Open Garage').props.onPress());
    expect(mock_navigate).toHaveBeenCalledWith('HouseRoom', { room: 'Garage' });
    expect(mock_createLocation).not.toHaveBeenCalled();
  });

  it('says which room a new thing went into, with a way there', async () => {
    // From the grid there is no room on screen, so the toast always offers it.
    render(<HouseScreen />);
    await settle();
    const sheet = (global as any).__addSheet;
    mock_createThing.mockResolvedValue(thing({ id: 'new', name: 'Weed Killer', room: 'Garage' }));
    await TestRenderer.act(async () => {
      await sheet.onAdd({ kind: 'appliance', room: 'Garage', name: 'Weed Killer', photoPaths: [], documentPaths: [] });
    });

    const [said, action] = mock_showToast.mock.calls[0];
    expect(said).toBe('Added to Garage');
    expect(action.label).toBe('Open');
    action.onPress();
    expect(mock_navigate).toHaveBeenCalledWith('HouseRoom', { room: 'Garage' });
  });

  it('hands the walkthrough everything recorded at the place', async () => {
    const recorded = [thing({ id: 'wk', name: 'Weed Killer', room: 'Garage' })];
    mock_getThings.mockResolvedValue(recorded);
    render(<HouseScreen />);
    await settle();
    expect((global as any).__addSheet.recorded).toEqual(recorded);
  });

  it("offers the rooms this place hasn't got as cards, most common first", async () => {
    // The place has the Laundry and the Deck; the sheet leads with what nearly
    // every house has and this one hasn't, and a tap is the whole act.
    const result = render(<HouseScreen />);
    await settle();
    await TestRenderer.act(async () => pressable(result, 'Add a room').props.onPress());

    const rooms = new Set(COMMON_ROOMS.map((room) => `Add ${room.name}`));
    const offered = result.root.findAll(
      (n: any) => typeof n.type !== 'string' && !!n.props?.onPress
        && rooms.has(n.props?.accessibilityLabel),
      { deep: true },
    ).map((n: any) => n.props.accessibilityLabel as string);
    const names = offered.filter((label, i) => offered.indexOf(label) === i).map((l) => l.slice(4));
    expect(names.slice(0, 3)).toEqual(['Kitchen', 'Bathroom', 'Master bedroom']);
    expect(names).not.toContain('Laundry');
    expect(names).not.toContain('Deck');

    await TestRenderer.act(async () => pressable(result, 'Add Ensuite').props.onPress());
    expect(mock_createLocation).toHaveBeenCalledWith('p', 'Ensuite');
    expect(mock_reloadLocations).toHaveBeenCalled();
  });

  it('shows a brand-new room rather than swallowing it', async () => {
    // Nothing is catalogued for a conservatory, and a room with no things and
    // no ghosts gets no tile — so without the universal paint prompt somebody
    // would add a room and watch nothing happen.
    arrange(['Laundry', 'Conservatory']);
    const result = render(<HouseScreen />);
    await settle();

    expect(tiles(result)).toContain('Conservatory');
  });

  it('leaves out what this house has not got', async () => {
    mock_getAbsentThings.mockResolvedValue([{ propertyId: 'p', room: 'Laundry', name: 'Dryer' }]);
    const result = render(<HouseScreen />);
    await settle();

    expect(tiles(result)).toContain('Laundry');
    expect(texts(result)).toContain('Washing machine');
    expect(texts(result)).not.toContain('Dryer');
  });

  it('groups by room, and offers no other layout and nothing to fold', async () => {
    // The By room / By kind rail went because the search field above it
    // already answers "what appliances do we have". The fold went with the
    // long list it existed to manage: a room is a page now, and a grid of
    // tiles has nothing to collapse.
    mock_getThings.mockResolvedValue([
      thing({ id: '1', name: 'Dryer', room: 'Laundry' }),
      thing({ id: '2', name: 'Deck stain', room: 'Deck', kind: 'finish' }),
    ]);
    const result = render(<HouseScreen />);
    await settle();

    const all = texts(result);
    for (const gone of ['By room', 'By kind', 'Collapse all', 'Expand all']) {
      expect(all).not.toContain(gone);
    }
    expect(all).toContain('2 recorded');
  });
});

// The rule the whole tab rests on is that a ghost is not a row, and an extract
// is the third place it could blur — after the header count and the search. A
// file full of suggestions nobody has confirmed is exactly the record you check
// in a shop and find nothing behind.
describe('taking the house record out', () => {
  const openSheet = async (r: ReturnType<typeof render>) => {
    const control = r.root.findAll(
      (n: any) => typeof n.type !== 'string'
        && n.props?.accessibilityLabel === 'Export the house record'
        && !!n.props?.onPress,
      { deep: true },
    )[0];
    await TestRenderer.act(async () => control.props.onPress());
    return r.root.findAll(
      (n: any) => typeof n.type !== 'string' && typeof n.props?.onExport === 'function',
    )[0];
  };

  beforeEach(() => {
    mock_writeExport.mockClear();
    mock_writeExport.mockResolvedValue({ fileName: 'house.csv', path: null });
  });

  it('carries recorded things and not one ghost', async () => {
    arrange(['Laundry', 'Deck', 'Elsewhere']);
    mock_getThings.mockResolvedValue([
      thing({ id: 't1', name: 'Dryer', room: 'Laundry' }),
    ]);
    mock_getAbsentThings.mockResolvedValue([]);

    const r = render(<HouseScreen />);
    await settle();

    const sheet = await openSheet(r);
    await TestRenderer.act(async () => sheet.props.onExport('all', 'csv'));

    const [table] = mock_writeExport.mock.calls[0];
    // The Laundry's catalogue suggests several things; exactly one is recorded.
    expect(table.rows).toHaveLength(1);
    expect(table.rows[0]).toContain('Dryer');
    expect(table.name).toBe('Home house');
  });
});

/** Label reading as v1 ships it: off (lib/labelReading.ts). */
function withLabelReadingOff() {
  beforeEach(() => { process.env.EXPO_PUBLIC_LABEL_READING = 'off'; });
  afterEach(() => { process.env.EXPO_PUBLIC_LABEL_READING = 'on'; });
}

describe('with label reading off, as v1 ships', () => {
  withLabelReadingOff();

  it('counts no labels to check, even with readings waiting', async () => {
    mock_getThings.mockResolvedValue([thing({ id: '1', name: 'Washing machine', room: 'Laundry' })]);
    mock_getLabelReadingsToCheck.mockResolvedValue([{ id: 'r1', thingId: '1', status: 'read' }]);
    const result = render(<HouseScreen />);
    await settle();
    expect(texts(result).some((t) => /label/i.test(t))).toBe(false);
    expect(mock_getLabelReadingsToCheck).not.toHaveBeenCalled();
  });
});

// The tour's *Try it*, sent here by the list: the rooms sheet, or the
// walkthrough, opened once.
describe('what the tour asked for', () => {
  it('opens Add a room', async () => {
    const result = render(
      <FirstCaptureProvider uri={null} action="addRoom">
        <HouseScreen />
      </FirstCaptureProvider>
    );
    await settle();
    const without = render(<HouseScreen />);
    await settle();
    // The sheet's own title, beside the grid's *Add a room* row.
    const count = (r: ReturnType<typeof render>) => texts(r).filter((t) => t === 'Add a room').length;
    expect(count(result)).toBeGreaterThan(count(without));
  });

  it('opens the walkthrough for an appliance', async () => {
    render(
      <FirstCaptureProvider uri={null} action="addThing">
        <HouseScreen />
      </FirstCaptureProvider>
    );
    await settle();
    expect((global as any).__addSheet.visible).toBe(true);
  });
});
