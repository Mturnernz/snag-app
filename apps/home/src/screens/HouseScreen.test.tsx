import React from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import TestRenderer from 'react-test-renderer';
import { cleanup, render, type RenderResult } from '@snag/app-core/test/render';
import HouseScreen from './HouseScreen';
import { FirstCaptureProvider } from '@snag/app-core/hooks/useFirstCapture';
import { COMMON_ROOMS } from '../types';
import { document } from '../test/documentFixture';
import { upkeep } from '../test/upkeepFixture';
import Drawing from '../drawings/Drawing';
import { FinishDot } from '../components/PictureView';

// Label reading is off for v1 (lib/labelReading.ts). These specs pin how it
// behaves when it is on, so it comes back as it went; the off state has its own.
const LABEL_FLAG = process.env.EXPO_PUBLIC_LABEL_READING;
beforeAll(() => { process.env.EXPO_PUBLIC_LABEL_READING = 'on'; });
afterAll(() => {
  if (LABEL_FLAG === undefined) delete process.env.EXPO_PUBLIC_LABEL_READING;
  else process.env.EXPO_PUBLIC_LABEL_READING = LABEL_FLAG;
});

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

const mock_createLocation = jest.fn();
/** What each person's account holds, as Auth merges it. */
let mock_account: Record<string, unknown> = {};
const mock_getThings = jest.fn();
const mock_getSnags = jest.fn();
const mock_getDocuments = jest.fn();
const mock_getFileUrls = jest.fn();
const mock_getLabelReadingsToCheck = jest.fn();
const mock_createThing = jest.fn();
jest.mock('@snag/app-core/lib/supabase', () => ({
  supabase: {
    auth: {
      getUser: async () => ({ data: { user: { user_metadata: mock_account } }, error: null }),
      updateUser: async ({ data }: any) => {
        mock_account = { ...mock_account, ...data };
        return { data: {}, error: null };
      },
    },
  },
  getLabelReadingsToCheck: (...a: unknown[]) => mock_getLabelReadingsToCheck(...a),
  getThings: (...a: unknown[]) => mock_getThings(...a),
  // As Postgres does: a service date and a job are two kinds of one row.
  getSnags: async (filter: any) => ((await mock_getSnags(filter)) ?? [])
    .filter((row: any) => (row.kind ?? (row.repeatDays ? 'upkeep' : 'issue')) === filter.kind),
  getDocuments: (...a: unknown[]) => mock_getDocuments(...a),
  getFileUrl: async () => null,
  getFileUrls: (...a: unknown[]) => mock_getFileUrls(...a),
  createSnag: jest.fn(),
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


const mock_reloadLocations = jest.fn().mockResolvedValue(undefined);
const HOME = { id: 'p', householdId: 'h', name: 'Home' };
const BACH = { id: 'b', householdId: 'h2', name: 'Bach' };

function arrange(locations = ['Laundry', 'Deck', 'Elsewhere'], properties = [HOME]) {
  (global as any).__household = {
    household: { id: 'h', name: 'Home', createdAt: '2026-01-01T00:00:00Z' },
    profile: { id: 'me', displayName: 'Me' },
    members: [],
    properties,
    activeProperty: HOME,
    setActiveProperty: jest.fn(),
    locations: locations.map((name, i) => ({ id: `l${i}`, propertyId: 'p', name, sortOrder: i + 1 })),
    reloadLocations: mock_reloadLocations,
    refresh: jest.fn(),
    reloadAccount: jest.fn(),
  };
}

const settle = () => TestRenderer.act(async () => {});
const walk = (node: any): string =>
  (node.children ?? []).map((c: any) => (typeof c === 'string' ? c : walk(c))).join('');
const texts = (r: ReturnType<typeof render>) => r.getAllByType('Text').map(walk);
const pressable = (r: ReturnType<typeof render>, label: string) =>
  r.root.findAll(
    (n: any) => typeof n.type !== 'string' && n.props?.accessibilityLabel === label && !!n.props?.onPress,
    { deep: true }
  )[0];
const press = (r: ReturnType<typeof render>, label: string) =>
  TestRenderer.act(async () => { pressable(r, label).props.onPress(); });
async function search(r: ReturnType<typeof render>, query: string) {
  const field = r.root.findAll(
    (n: any) => typeof n.type === 'string' && n.props?.accessibilityLabel === 'Search everything', { deep: true }
  )[0];
  await TestRenderer.act(async () => field.props.onChangeText(query));
  await settle();
}
/** Every room tile, in the order drawn. */
const tiles = (r: ReturnType<typeof render>) => {
  const labels = r.root.findAll((n: any) => typeof n.type !== 'string' && !!n.props?.onPress
    && /, (no items recorded|\d+ (item|document)s?)$/.test(n.props?.accessibilityLabel ?? ''), { deep: true })
    .map((n: any) => n.props.accessibilityLabel as string);
  return labels.filter((label, i) => labels.indexOf(label) === i);
};
async function open() {
  const r = render(<HouseScreen />);
  await settle();
  return r;
}
const inDays = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString();

afterEach(cleanup);
beforeEach(() => {
  jest.clearAllMocks();
  arrange();
  mock_getThings.mockResolvedValue([]);
  mock_getSnags.mockResolvedValue([]);
  mock_getDocuments.mockResolvedValue([]);
  mock_getFileUrls.mockResolvedValue({});
  mock_getLabelReadingsToCheck.mockResolvedValue([]);
  mock_createLocation.mockResolvedValue(undefined);
  mock_reloadLocations.mockResolvedValue(undefined);
});

describe('the rooms', () => {
  it('shows the rooms that hold something, in the usual order', async () => {
    mock_getThings.mockResolvedValue([
      thing({ id: 'a', room: 'Deck' }), thing({ id: 'b', room: 'Deck' }),
      // Not items: they are counted in no room.
      thing({ id: 'c', kind: 'fabric', name: 'Photo of Laundry', room: 'Laundry', spec: { role: 'room' } }),
      thing({ id: 'd', kind: 'fabric', name: 'Water', spec: { role: 'shutoff', where: 'By the gate' } }),
    ]);
    const r = await open();
    // The Laundry has its own photo, so it is shown with no items in it.
    expect(tiles(r)).toEqual(['Laundry, no items recorded', 'Deck, 2 items']);
    await press(r, 'Deck, 2 items');
    expect(mock_navigate).toHaveBeenCalledWith('HouseRoom', { room: 'Deck' });
  });

  it('leaves out a room with nothing recorded, and always ends with Add a room', async () => {
    mock_getThings.mockResolvedValue([thing({ id: 'a', room: 'Deck' })]);
    const r = await open();
    expect(tiles(r)).toEqual(['Deck, 1 item']);
    expect(pressable(r, 'Add a room')).toBeDefined();
    mock_getThings.mockResolvedValue([]);
    const empty = await open();
    expect(tiles(empty)).toEqual([]);
    expect(pressable(empty, 'Add a room')).toBeDefined();
  });

  it('offers a hidden room under Add a room, and shows it without making it twice', async () => {
    mock_getThings.mockResolvedValue([thing({ id: 'a', room: 'Deck' })]);
    const r = await open();
    await press(r, 'Add a room');
    expect(pressable(r, 'Add Deck')).toBeUndefined();
    await press(r, 'Add Laundry');
    expect(mock_createLocation).not.toHaveBeenCalled();
    expect(mock_showToast).toHaveBeenCalledWith('Laundry added');
    expect(tiles(r)).toEqual(['Laundry, no items recorded', 'Deck, 1 item']);
  });

  it('keeps the order somebody puts them in on their account, so another device has it and another person does not', async () => {
    const recorded = [thing({ id: 'a', room: 'Deck' }), thing({ id: 'b', room: 'Laundry' })];
    mock_getThings.mockResolvedValue(recorded);
    const r = await open();
    expect(tiles(r)).toEqual(['Laundry, 1 item', 'Deck, 1 item']);
    await TestRenderer.act(async () => {
      pressable(r, 'Deck, 1 item').props.onAccessibilityAction({ nativeEvent: { actionName: 'earlier' } });
    });
    expect(tiles(r)).toEqual(['Deck, 1 item', 'Laundry, 1 item']);
    await AsyncStorage.clear();
    expect(tiles(await open())).toEqual(['Deck, 1 item', 'Laundry, 1 item']);
    // Somebody else on the home, signed in on the same device.
    mock_account = {};
    (global as any).__household.profile = { id: 'her', displayName: 'Her' };
    expect(tiles(await open())).toEqual(['Laundry, 1 item', 'Deck, 1 item']);
    await AsyncStorage.clear();
  });

  it('never offers a room it is already drawing, even one only its items name', async () => {
    mock_getThings.mockResolvedValue([thing({ id: 'a', room: 'Hallway' })]);
    const r = await open();
    await press(r, 'Add a room');
    expect(pressable(r, 'Add Hallway')).toBeUndefined();
  });

  it('draws a room that holds only a document, as a card and in the list', async () => {
    mock_getThings.mockResolvedValue([]);
    mock_getDocuments.mockResolvedValue([document({ id: 'w', name: 'Waterproofing', kind: 'certificate', rooms: [{ id: 'x', name: 'Laundry' }] })]);
    const r = await open();
    expect(tiles(r)).toEqual(['Laundry, 1 document']);
    await press(r, 'Show as a list');
    expect(r.queryByText('Waterproofing')).toBeNull();
    await press(r, '1 document for Laundry');
    await press(r, 'Waterproofing, Certificate');
    expect(mock_navigate).toHaveBeenCalledWith('DocumentDetail', { documentId: 'w' });
    await AsyncStorage.clear();
  });

  it('lists an item’s documents under it, and never again under Documents', async () => {
    mock_getThings.mockResolvedValue([thing({ id: 'a', name: 'Dryer', room: 'Laundry' })]);
    mock_getDocuments.mockResolvedValue([document({
      id: 'r', name: 'Dryer receipt', rooms: [{ id: 'x', name: 'Laundry' }],
      things: [{ id: 'a', name: 'Dryer', make: null, model: null, room: 'Laundry', kind: 'appliance' }],
    })]);
    const r = await open();
    await press(r, 'Show as a list');
    expect(r.queryByText('Dryer receipt')).toBeNull();
    await press(r, '1 document for Dryer');
    expect(r.getAllByText('Dryer receipt')).toHaveLength(1);
    expect(r.queryByText('Documents')).toBeNull();
    await press(r, 'Dryer receipt, Receipt or invoice, 4 Aug 2026');
    expect(mock_navigate).toHaveBeenCalledWith('DocumentDetail', { documentId: 'r' });
    await AsyncStorage.clear();
  });

  it('opens and closes only the documents that were pressed, and counts them while closed', async () => {
    mock_getThings.mockResolvedValue([
      thing({ id: 'a', name: 'Dryer', room: 'Laundry', documentPaths: ['h/docs/11111111-1111-4111-8111-111111111111-loose.pdf'] }),
      thing({ id: 'b', name: 'Washer', room: 'Laundry' }), thing({ id: 'c', name: 'Iron', room: 'Laundry' }),
    ]);
    const about = (id: string, name: string) => ({
      things: [{ id, name, make: null, model: null, room: 'Laundry', kind: 'appliance' as const }],
    });
    mock_getDocuments.mockResolvedValue([
      document({ id: 'r', name: 'Dryer receipt', ...about('a', 'Dryer') }),
      document({ id: 'm', name: 'Washer manual', ...about('b', 'Washer') }),
    ]);
    const r = await open();
    await press(r, 'Show as a list');
    expect(pressable(r, '0 documents for Iron')).toBeUndefined();
    await press(r, '2 documents for Dryer');
    expect(r.queryByText('Dryer receipt')).not.toBeNull();
    expect(r.queryByText('Washer manual')).toBeNull();
    await press(r, '1 document for Washer');
    await press(r, '2 documents for Dryer');
    expect(r.queryByText('Dryer receipt')).toBeNull();
    expect(r.queryByText('Washer manual')).not.toBeNull();
    expect(mock_navigate).not.toHaveBeenCalled();
    await AsyncStorage.clear();
  });

  it('draws them before their photos are signed', async () => {
    mock_getThings.mockResolvedValue([thing({ id: 'a', name: 'Dryer', room: 'Laundry', photoPaths: ['h/a.jpg'] })]);
    mock_getFileUrls.mockReturnValue(new Promise(() => {}));
    expect(tiles(await open())).toContain('Laundry, 1 item');
  });

  it('counts nothing before the record has been read', async () => {
    mock_getThings.mockReturnValue(new Promise(() => {}));
    const r = await open();
    expect(tiles(r)).toEqual([]);
    expect(texts(r).join(' ')).not.toMatch(/No items/);
  });

  it('keeps waiting, rather than failing, while there is no place to read yet', async () => {
    (global as any).__household.activeProperty = null;
    const r = await open();
    expect(mock_getThings).not.toHaveBeenCalled();
    expect(texts(r)).not.toContain("Couldn't load your records");
  });

  it('says a read that failed, rather than drawing empty rooms, and tries again', async () => {
    const quiet = jest.spyOn(console, 'error').mockImplementation(() => {});
    mock_getThings.mockRejectedValue(new Error('offline'));
    const r = await open();
    expect(texts(r)).toContain("Couldn't load your records");
    expect(tiles(r)).toEqual([]);
    mock_getThings.mockResolvedValue([thing({ room: 'Deck' })]);
    await press(r, 'Try again');
    await settle();
    expect(tiles(r)).toHaveLength(1);
    quiet.mockRestore();
  });

  it('has the house itself under them, and the account at the top', async () => {
    mock_getThings.mockResolvedValue([thing({ room: 'Deck', kind: 'tile' })]);
    const r = await open();
    for (const [label, to] of [['Whole house', ['HouseRoom', { room: null }]], ['Finishes', ['Finishes']],
      ['Service dates', ['Upkeep']], ['Account', ['Profile']]] as const) {
      await press(r, label);
      expect(mock_navigate).toHaveBeenLastCalledWith(...to);
    }
    const all = texts(r);
    expect(all.indexOf('Add a room')).toBeLessThan(all.indexOf('The house'));
  });

  it('offers Finishes only once there is one', async () => {
    mock_getThings.mockResolvedValue([thing({ room: 'Deck' })]);
    const r = await open();
    expect(pressable(r, 'Finishes')).toBeUndefined();
    expect(pressable(r, 'Service dates')).toBeDefined();
  });

  it('has a plus on the top row, with one home as with several, and nowhere else', async () => {
    const r = await open();
    await press(r, 'Add a house, boat, car or caravan');
    expect(texts(r)).toEqual(expect.arrayContaining(['House', 'Boat', 'Car', 'Caravan']));
    await press(r, 'House');
    // A home of its own on the account, named here, and never asked what it is twice.
    expect(texts(r)).toContain('Add to your account');
    expect(texts(r)).not.toContain('Vehicle');
    expect(pressable(r, 'Add another record')).toBeUndefined();
  });

  it('chooses between homes along the top', async () => {
    arrange(['Laundry'], [HOME, BACH]);
    const r = await open();
    expect(texts(r)).toEqual(expect.arrayContaining(['Home', 'Bach']));
  });
});

describe('the line about something due', () => {
  it('is absent while nothing is due this week', async () => {
    mock_getSnags.mockResolvedValue([upkeep({ dueAt: inDays(30) })]);
    expect(texts(await open()).join(' ')).not.toMatch(/gutters|overdue|are due/i);
  });

  it('names the one, or counts several, and goes to Jobs, where they are listed', async () => {
    mock_getSnags.mockResolvedValue([upkeep({ dueAt: inDays(-3) })]);
    await press(await open(), 'Clear the gutters, 3 days overdue');
    expect(mock_navigate).toHaveBeenLastCalledWith('Main', { screen: 'Jobs' });
    cleanup();
    mock_getSnags.mockResolvedValue([
      upkeep({ id: 'b', description: 'Service the car', dueAt: inDays(2) }), upkeep({ id: 'a', dueAt: inDays(-3) }),
    ]);
    const r = await open();
    await press(r, '2 things are due, 1 overdue');
    expect(mock_navigate).toHaveBeenLastCalledWith('Main', { screen: 'Jobs' });
  });

  it('says whose they are once there is more than one home, and is red only when one is overdue', async () => {
    const { Colors } = require('@snag/app-core/constants/theme');
    const dot = (r: RenderResult) => r.root.findAll((n) => typeof n.type === 'string'
      && require('react-native').StyleSheet.flatten(n.props.style)?.width === 9)
      .map((n) => require('react-native').StyleSheet.flatten(n.props.style).backgroundColor);
    arrange(['Laundry'], [HOME, BACH]);
    mock_getSnags.mockResolvedValue([upkeep({ id: 'a', propertyId: HOME.id, dueAt: inDays(2) }), upkeep({ id: 'b', propertyId: HOME.id, dueAt: inDays(3) })]);
    const soon = await open();
    expect(texts(soon)).toContain('2 due at Home');
    expect(dot(soon)).toEqual([Colors.due.soonFg]);
    cleanup();
    mock_getSnags.mockResolvedValue([upkeep({ id: 'a', propertyId: BACH.id, dueAt: inDays(-3) })]);
    const late = await open();
    expect(texts(late)).toContain('Clear the gutters at Bach, 3 days overdue');
    expect(dot(late)).toEqual([Colors.danger]);
  });

  it('never takes the page down', async () => {
    mock_getSnags.mockRejectedValue(new Error('offline'));
    mock_getThings.mockResolvedValue([thing({ room: 'Deck' })]);
    expect(tiles(await open())).toHaveLength(1);
  });
});

describe('jobs, on the records', () => {
  const todo = (over: object = {}) => upkeep({
    id: 'j1', kind: 'issue', description: 'Tap drips', room: 'Laundry', dueAt: null, repeatDays: null, ...over,
  });

  it('says how many a room has, in the cards and in the list, and nothing where there are none', async () => {
    mock_getThings.mockResolvedValue([thing({ room: 'Laundry' }), thing({ id: 't2', room: 'Kitchen' })]);
    mock_getSnags.mockResolvedValue([todo(), todo({ id: 'j2' })]);
    const r = await open();
    const labels = r.root.findAll((n) => typeof n.type !== 'string' && typeof n.props?.accessibilityLabel === 'string')
      .map((n) => n.props.accessibilityLabel);
    expect(labels).toContain('Laundry, 1 item, 2 jobs');
    expect(labels).toContain('Kitchen, 1 item');
  });

  it('finds one by its words', async () => {
    mock_getSnags.mockResolvedValue([todo()]);
    const r = await open();
    await search(r, 'drips');
    await press(r, 'Tap drips, Laundry');
    expect(mock_navigate).toHaveBeenCalledWith('Job', { snagId: 'j1' });
  });
});

describe('labels waiting to be checked', () => {
  const waiting = [{ id: 'r1', thingId: 't1', status: 'read' }];

  it('says how many, opens the first, and says nothing at nought', async () => {
    expect(texts(await open()).join(' ')).not.toMatch(/label/);
    mock_getLabelReadingsToCheck.mockResolvedValue(waiting);
    await press(await open(), '1 label to check');
    expect(mock_navigate).toHaveBeenCalledWith('ThingDetail', { thingId: 't1' });
  });

  it('draws the record when the readings cannot be fetched', async () => {
    mock_getLabelReadingsToCheck.mockRejectedValue(new Error('offline'));
    mock_getThings.mockResolvedValue([thing({ room: 'Deck' })]);
    expect(tiles(await open())).toHaveLength(1);
  });

  it('counts none with label reading off', async () => {
    delete process.env.EXPO_PUBLIC_LABEL_READING;
    mock_getLabelReadingsToCheck.mockResolvedValue(waiting);
    expect(texts(await open()).join(' ')).not.toMatch(/label to check/);
    process.env.EXPO_PUBLIC_LABEL_READING = 'on';
  });
});

describe('searching', () => {
  it('finds items, facts, shut-offs and documents, and draws no rooms', async () => {
    mock_getThings.mockResolvedValue([
      thing({ id: 'a', name: 'Water filter', room: 'Laundry', make: 'Aqua' }),
      thing({ id: 's', kind: 'fabric', name: 'Water', spec: { role: 'shutoff', where: 'By the gate' } }),
      thing({ id: 'c', kind: 'fabric', name: 'Photo of water', room: 'Deck', spec: { role: 'room' } }),
    ]);
    mock_getDocuments.mockResolvedValue([document({ id: 'd', name: 'Water report' })]);
    const r = await open();
    await search(r, 'water');
    expect(tiles(r)).toEqual([]);
    expect(texts(r)).not.toContain('Photo of water');
    await press(r, 'Water filter');
    expect(mock_navigate).toHaveBeenLastCalledWith('ThingDetail', { thingId: 'a' });
    await press(r, 'Turn off the water');
    expect(mock_navigate).toHaveBeenLastCalledWith('ShutOff', { thingId: 's' });
    await press(r, 'Water report');
    expect(mock_navigate).toHaveBeenLastCalledWith('DocumentDetail', { documentId: 'd' });
    await search(r, 'boat');
    r.getByText('Nothing found for “boat”');
  });

  it('finds an item by its note, and shows the note', async () => {
    mock_getThings.mockResolvedValue([
      thing({ id: 'k', name: 'Gas water heater', room: 'Kitchen', notes: 'Supplies the sink' }),
      thing({ id: 'o', name: 'Gas water heater', room: 'Outside', notes: 'Supplies the showers' }),
    ]);
    const r = await open();
    await search(r, 'showers');
    expect(texts(r)).toContain('Supplies the showers');
    expect(texts(r)).not.toContain('Supplies the sink');
    await press(r, 'Gas water heater');
    expect(mock_navigate).toHaveBeenLastCalledWith('ThingDetail', { thingId: 'o' });
  });

  it('covers every home, each under its own name', async () => {
    arrange(['Laundry'], [HOME, BACH]);
    mock_getThings.mockImplementation(async (id: string) => (id === 'b' ? [thing({ id: 'z', name: 'Rangehood' })] : []));
    const r = await open();
    expect(mock_getThings).toHaveBeenCalledTimes(1);
    await search(r, 'range');
    await settle();
    expect(texts(r)).toEqual(expect.arrayContaining(['Bach', 'Rangehood']));
  });
});

describe('adding', () => {
  it('asks what, and opens the walkthrough for an item with every item to check against', async () => {
    mock_getThings.mockResolvedValue([
      thing({ id: 'a', room: 'Deck' }), thing({ id: 'f', kind: 'fabric', name: 'Year built', spec: { role: 'fact' } }),
    ]);
    const r = await open();
    await press(r, 'Add');
    await press(r, 'An item');
    const sheet = (global as any).__addSheet;
    expect(sheet.visible).toBe(true);
    expect(sheet.recorded.map((t: any) => t.id)).toEqual(['a']);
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
    // Typing a room that is already here writes nothing and opens it.
    arrange(['Laundry', 'Garage', 'Deck']);
    mock_getThings.mockResolvedValue([thing({ id: 'd', name: 'Mower', room: 'Garage' })]);
    const result = render(<HouseScreen />);
    await settle();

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
    // From the home screen there is no room on screen, so the toast always offers it.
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
    mock_getThings.mockResolvedValue([thing({ id: 'a', room: 'Deck' }), thing({ id: 'b', room: 'Laundry' })]);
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

  it('shows a room that was just added', async () => {
    arrange(['Laundry', 'Conservatory']);
    const result = render(<HouseScreen />);
    await settle();
    expect(tiles(result)).toEqual([]);

    await press(result, 'Add a room');
    const field = result.root.findAll(
      (n: any) => typeof n.type === 'string' && n.props?.accessibilityLabel === 'Name the room', { deep: true },
    )[0];
    await TestRenderer.act(async () => field.props.onChangeText('Laundry'));
    await press(result, 'Add the room');
    expect(tiles(result)).toEqual(['Laundry, no items recorded']);
    await TestRenderer.act(async () => field.props.onChangeText('Conservatory'));
    await press(result, 'Add the room');
    expect(tiles(result)).toContain('Conservatory, no items recorded');
  });

});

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
    // The sheet's own title, beside the grid's *Add a room* tile.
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

describe('the list in place of the cards', () => {
  const rows = [
    thing({ id: 'w', name: 'Washing machine', make: 'LG', room: 'Laundry' }),
    thing({ id: 't', kind: 'tile', name: 'Floor tile', make: 'Tile Depot', room: 'Laundry' }),
    thing({ id: 'm', kind: 'fitting', name: 'Mixer', room: 'Laundry' }),
    thing({ id: 'b', kind: 'consumable', name: 'Washing powder', room: 'Laundry' }),
    thing({ id: 'd', name: 'Barbecue', room: 'Deck' }),
  ];
  beforeEach(async () => {
    await AsyncStorage.clear();
    mock_getThings.mockResolvedValue(rows);
  });
  /** Both views are measured before one goes, and nothing here answers a measurement. */
  const turned = () => TestRenderer.act(async () => { await new Promise((done) => { setTimeout(done, 400); }); });
  /** Each word looked for after the one before it: the sheets name the rooms too. */
  const after = (all: string[], ...words: string[]) => words.reduce<number[]>(
    (found, word) => [...found, all.indexOf(word, (found[found.length - 1] ?? -1) + 1)], [],
  );

  it('names each room, then its appliances, its finishes and its fittings, each apart', async () => {
    const r = await open();
    expect(texts(r)).not.toContain('Fittings');
    await press(r, 'Show as a list');
    await turned();
    const at = after(texts(r), 'Laundry', 'Appliances', 'Washing machine', 'Finishes', 'Floor tile', 'Fittings', 'Mixer',
      'Other items', 'Washing powder', 'Deck', 'Barbecue');
    expect(at).not.toContain(-1);
    // The cards have gone, and the way back is where the way here was.
    expect(texts(r)).not.toContain('4 items');
    await press(r, 'Show as cards');
    await turned();
    expect(texts(r)).toContain('4 items');
  });

  it('draws every item beside its name, never its photo, and a finish as a circle', async () => {
    mock_getThings.mockResolvedValue([
      thing({ id: 'mw', name: 'Microwave oven', room: 'Kitchen', photoPaths: ['h/label.jpg'] }),
      thing({ id: 'p', kind: 'finish', name: 'Wan White', room: 'Kitchen', spec: { hex: '#eae8df' } }),
      thing({ id: 't', kind: 'tile', name: 'Floor tile', room: 'Kitchen', photoPaths: ['h/tile.jpg'] }),
    ]);
    const r = await open();
    await press(r, 'Show as a list');
    await turned();
    const inside = (label: string) => pressable(r, label)!;
    expect(inside('Microwave oven').findByType(Drawing).props).toMatchObject({ name: 'microwave', close: true });
    expect(inside('Wan White').findByType(FinishDot).props.colour).toBe('#EAE8DF');
    // No colour recorded is a dashed circle, not a drawing of tiles and not its photo.
    expect(inside('Floor tile').findByType(FinishDot).props.colour).toBeNull();
    expect(inside('Floor tile').findAllByType(Drawing)).toHaveLength(0);
  });

  it('opens a room and an item, and still adds a room', async () => {
    const r = await open();
    await press(r, 'Show as a list');
    await turned();
    await press(r, 'Laundry, 4 items');
    expect(mock_navigate).toHaveBeenCalledWith('HouseRoom', { room: 'Laundry' });
    await press(r, 'Washing machine, LG');
    expect(mock_navigate).toHaveBeenCalledWith('ThingDetail', { thingId: 'w' });
    expect(pressable(r, 'Add a room')).toBeDefined();
  });

  it('is remembered on this device', async () => {
    const r = await open();
    await press(r, 'Show as a list');
    await turned();
    const again = await open();
    expect(pressable(again, 'Show as cards')).toBeDefined();
    expect(texts(again)).toContain('Fittings');
  });

  it('is not offered over a search, or with no room to list', async () => {
    const r = await open();
    await search(r, 'washing');
    expect(pressable(r, 'Show as a list')).toBeUndefined();
    mock_getThings.mockResolvedValue([]);
    expect(pressable(await open(), 'Show as a list')).toBeUndefined();
  });
});

describe('the search bar', () => {
  const box = (r: ReturnType<typeof render>) => r.root.findAll(
    (n: any) => typeof n.type === 'string' && n.props?.accessibilityLabel === 'Search everything', { deep: true })[0];

  it('suggests what is recorded here, and stops for somebody typing', async () => {
    jest.useFakeTimers();
    try {
      mock_getThings.mockResolvedValue([
        thing({ id: 'k', room: 'Kitchen', name: 'Dishwasher' }), thing({ id: 'o', room: 'Laundry', name: 'Dryer' }),
      ]);
      const r = await open();
      expect(texts(r).filter((t) => t === 'Kitchen').length).toBeGreaterThan(0);
      const hint = () => texts(r)[0];
      expect(hint()).toBe('Kitchen');
      await TestRenderer.act(async () => { jest.advanceTimersByTime(3300); });
      expect(hint()).toBe('Dishwasher');
      expect(pressable(r, 'Add')).toBeTruthy();

      await TestRenderer.act(async () => { box(r).props.onFocus({}); });
      expect(hint()).not.toBe('Dishwasher');
      expect(box(r).props.placeholder).toBe('Search');
      // Add gives its room to the words, and there is a way back with none typed.
      expect(pressable(r, 'Add')).toBeUndefined();
      expect(pressable(r, 'Close the search')).toBeTruthy();
      await TestRenderer.act(async () => { box(r).props.onBlur({}); });
      expect(pressable(r, 'Add')).toBeTruthy();
      r.unmount();
    } finally {
      jest.useRealTimers();
    }
  });

  it('says Search where nothing is recorded', async () => {
    mock_getThings.mockResolvedValue([]);
    const r = await open();
    expect(texts(r)[0]).toBe('Search');
  });
});
