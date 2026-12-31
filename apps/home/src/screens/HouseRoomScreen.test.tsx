import React from 'react';
import TestRenderer from 'react-test-renderer';
import { render } from '@snag/app-core/test/render';
import { document } from '../test/documentFixture';
import HouseRoomScreen from './HouseRoomScreen';

// Label reading is off for v1 (lib/labelReading.ts). These specs pin how it
// behaves when it is on, so it comes back as it went; the off state has its own.
const LABEL_FLAG = process.env.EXPO_PUBLIC_LABEL_READING;
beforeAll(() => { process.env.EXPO_PUBLIC_LABEL_READING = 'on'; });
afterAll(() => {
  if (LABEL_FLAG === undefined) delete process.env.EXPO_PUBLIC_LABEL_READING;
  else process.env.EXPO_PUBLIC_LABEL_READING = LABEL_FLAG;
});

// One room of the record, and the whole house. What these pin is the reading of
// a room, its own photo, and that a fact or a photo of a room is never an item.

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
const mock_navigate = jest.fn();
const mock_goBack = jest.fn();
const mock_setParams = jest.fn();
jest.mock('@react-navigation/native', () => ({
  useNavigation: () => ({
    navigate: mock_navigate, goBack: mock_goBack, setParams: mock_setParams, addListener: () => () => {},
  }),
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

const mock_getThings = jest.fn();
const mock_getDocuments = jest.fn();
const mock_updateThing = jest.fn();
const mock_deleteThing = jest.fn();
const mock_takePhoto = jest.fn();
const mock_getFileUrls = jest.fn();
const mock_getLabelReadingsToCheck = jest.fn();
const mock_createThing = jest.fn();
const mock_renameLocation = jest.fn().mockResolvedValue(undefined);
const mock_deleteLocation = jest.fn().mockResolvedValue(undefined);
jest.mock('@snag/app-core/lib/supabase', () => ({
  getLabelReadingsToCheck: (...a: unknown[]) => mock_getLabelReadingsToCheck(...a),
  getThings: (...a: unknown[]) => mock_getThings(...a),
  getDocuments: (...a: unknown[]) => mock_getDocuments(...a),
  updateThing: (...a: unknown[]) => mock_updateThing(...a),
  deleteThing: (...a: unknown[]) => mock_deleteThing(...a),
  deleteStoredFiles: jest.fn(),
  getFileUrl: async () => null,
  getFileUrls: (...a: unknown[]) => mock_getFileUrls(...a),
  createThing: (...a: unknown[]) => mock_createThing(...a),
  renameLocation: (...a: unknown[]) => mock_renameLocation(...a),
  deleteLocation: (...a: unknown[]) => mock_deleteLocation(...a),
  createLocation: jest.fn(),
}));
jest.mock('expo-document-picker', () => ({ getDocumentAsync: jest.fn() }));
jest.mock('@snag/app-core/lib/photoUpload', () => ({
  PHOTO_PICK_LIMIT: 5,
  takePhoto: () => mock_takePhoto(),
  pickPhotos: jest.fn(),
  photoFileName: () => 'h/new.jpg',
  compressAndUpload: jest.fn(async () => ({ path: 'h/new.jpg', error: null })),
}));
jest.mock('../lib/serviceJob', () => ({ fileServiceJob: jest.fn() }));
const mock_showToast = jest.fn();
jest.mock('@snag/app-core/hooks/useToast', () => ({ useToast: () => ({ showToast: mock_showToast }) }));
const mock_showAlert = jest.fn();
jest.mock('@snag/app-core/lib/alert', () => ({ showAlert: (...a: unknown[]) => mock_showAlert(...a) }));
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

const settle = () => TestRenderer.act(async () => {});

const walk = (node: any): string =>
  (node.children ?? []).map((c: any) => (typeof c === 'string' ? c : walk(c))).join('');

const texts = (r: ReturnType<typeof render>) => r.getAllByType('Text').map(walk);

const pressable = (r: ReturnType<typeof render>, label: string) =>
  r.root.findAll(
    (n: any) => typeof n.type !== 'string' && n.props?.accessibilityLabel === label && !!n.props?.onPress,
    { deep: true }
  )[0];

async function open(room: string | null) {
  const r = render(<HouseRoomScreen route={{ key: 'k', name: 'HouseRoom', params: { room } } as any} navigation={{} as any} />);
  await settle();
  return r;
}

const sheet = () => (global as any).__addSheet;

beforeEach(() => {
  jest.clearAllMocks();
  (global as any).__household = {
    household: { id: 'h', name: 'Home', createdAt: '2026-01-01T00:00:00Z' },
    profile: { id: 'me', displayName: 'Me' },
    members: [],
    properties: [{ id: 'p', householdId: 'h', name: 'Home' }],
    activeProperty: { id: 'p', householdId: 'h', name: 'Home' },
    setActiveProperty: jest.fn(),
    locations: ['Kitchen', 'Laundry', 'Hallway'].map((name, i) => ({ id: `l${i}`, propertyId: 'p', name, sortOrder: i + 1 })),
    reloadLocations: jest.fn().mockResolvedValue(undefined),
    refresh: jest.fn(),
    reloadAccount: jest.fn(),
  };
  mock_getThings.mockResolvedValue([]);
  mock_getDocuments.mockResolvedValue([]);
  mock_createThing.mockResolvedValue(undefined);
  mock_getFileUrls.mockResolvedValue({});
  mock_getLabelReadingsToCheck.mockResolvedValue([]);
});

describe('its documents', () => {
  const paper = (over: object) => document({ rooms: [{ id: 'l1', name: 'Laundry' }], ...over });

  it('lists the ones tagged with it, wherever else they are tagged, and each opens', async () => {
    mock_getDocuments.mockResolvedValue([
      paper({ id: 'w', name: 'Waterproofing', kind: 'certificate', rooms: [{ id: 'l0', name: 'Kitchen' }, { id: 'l1', name: 'Laundry' }] }),
      paper({ id: 'o', name: 'Policy', rooms: [], wholeHouse: true }),
    ]);
    const r = await open('Laundry');
    const all = texts(r);
    expect(all).toEqual(expect.arrayContaining(['1 document', 'Documents', 'Waterproofing']));
    expect(all).not.toContain('Policy');
    expect(all).not.toContain('No items recorded');
    await TestRenderer.act(async () => { pressable(r, 'Waterproofing').props.onPress(); });
    expect(mock_navigate).toHaveBeenCalledWith('DocumentDetail', { documentId: 'w' });
    expect(texts(await open('Kitchen'))).toContain('Waterproofing');
    expect(texts(await open('Hallway'))).not.toContain('Documents');
  });

  it('puts one about an item under that item, once, with the files that have no details', async () => {
    const dryer = { id: 'dry', name: 'Dryer', make: null, model: null, room: 'Laundry', kind: 'appliance' };
    mock_getThings.mockResolvedValue([
      thing({ id: 'dry', name: 'Dryer', room: 'Laundry', documentPaths: ['h/docs/1757800000000-12-Dryer manual.pdf'] }),
      thing({ id: 'tile', name: 'Floor Tile', kind: 'tile', room: 'Laundry' }),
    ]);
    mock_getDocuments.mockResolvedValue([
      paper({ id: 'r', name: 'Dryer receipt', things: [dryer] }),
      paper({ id: 't', name: 'Tile warranty', kind: 'warranty', dated: null, rooms: [], things: [{ ...dryer, id: 'tile' }] }),
      paper({ id: 'n', name: 'Belt replaced', kind: 'note', photoPaths: [], rooms: [], things: [dryer] }),
    ]);
    const r = await open('Laundry');
    const all = texts(r);
    expect(all.filter((one) => one === 'Dryer receipt')).toHaveLength(1);
    expect(all.indexOf('Dryer receipt')).toBeGreaterThan(all.indexOf('Dryer'));
    expect(all).toContain('Dryer manual.pdf');
    // Work done is the item's history, and nothing is left for a heading of its own.
    expect(all).not.toContain('Belt replaced');
    expect(all).not.toContain('Documents');
    await TestRenderer.act(async () => { pressable(r, 'Dryer receipt, Receipt or invoice, 4 Aug 2026').props.onPress(); });
    expect(mock_navigate).toHaveBeenCalledWith('DocumentDetail', { documentId: 'r' });
    await TestRenderer.act(async () => { pressable(r, 'Tile warranty, Warranty').props.onPress(); });
    expect(mock_navigate).toHaveBeenLastCalledWith('DocumentDetail', { documentId: 't' });
  });
});

describe('reading a room', () => {
  it('keeps appliances, finishes and fittings apart, in that order', async () => {
    mock_getThings.mockResolvedValue([
      thing({ id: '3', name: 'Sink Tap', room: 'Kitchen', kind: 'fitting' }),
      thing({ id: '4', name: 'Splashback tile', room: 'Kitchen', kind: 'tile', model: 'MT1' }),
      thing({ id: '2', name: 'Wan White', room: 'Kitchen', kind: 'finish', notes: 'Walls', spec: { hex: '#eae8df' } }),
      thing({ id: '1', name: 'Oven', room: 'Kitchen', make: 'Smeg', model: 'SF6400' }),
    ]);
    const all = texts(await open('Kitchen'));
    const order = ['4 items', 'Appliances', 'Oven', 'Finishes', 'Splashback tile', 'Wan White', 'Fittings', 'Sink Tap'];
    const at = order.map((words) => all.indexOf(words));
    expect(at).not.toContain(-1);
    expect(at).toEqual([...at].sort((a, b) => a - b));
  });

  it('draws only the headings it has something for', async () => {
    mock_getThings.mockResolvedValue([thing({ id: '1', name: 'Oven', room: 'Kitchen' })]);
    const all = texts(await open('Kitchen'));
    expect(all).toContain('Appliances');
    expect(all).not.toContain('Finishes');
    expect(all).not.toContain('Fittings');
  });

  it('draws no heading over nothing, and suggests nothing as if it were recorded', async () => {
    const all = texts(await open('Hallway'));
    expect(all).toContain('No items recorded');
    expect(all).not.toContain('Appliances');
    expect(all).not.toContain('Finishes');
  });

  it('says a read that failed, rather than an empty room', async () => {
    const quiet = jest.spyOn(console, 'error').mockImplementation(() => {});
    mock_getThings.mockRejectedValue(new Error('offline'));
    const all = texts(await open('Kitchen'));
    expect(all).toContain("Couldn't load this page");
    expect(all).not.toContain('No items recorded');
    quiet.mockRestore();
  });

  it('shows this room only', async () => {
    mock_getThings.mockResolvedValue([
      thing({ id: '1', name: 'Dryer', room: 'Laundry' }),
      thing({ id: '2', name: 'Oven', room: 'Kitchen' }),
    ]);
    const all = texts(await open('Laundry'));

    expect(all).toContain('Dryer');
    expect(all).not.toContain('Oven');
  });

  it('signs only this room’s covers', async () => {
    mock_getThings.mockResolvedValue([
      thing({ id: '1', name: 'Dryer', room: 'Laundry', photoPaths: ['h/dryer.jpg'] }),
      thing({ id: '2', name: 'Oven', room: 'Kitchen', photoPaths: ['h/oven.jpg'] }),
    ]);
    await open('Laundry');

    expect(mock_getFileUrls).toHaveBeenCalledWith(['h/dryer.jpg']);
  });

  it('opens a thing on its spec sheet', async () => {
    mock_getThings.mockResolvedValue([thing({ id: 'd1', name: 'Dryer', room: 'Laundry' })]);
    const r = await open('Laundry');

    await TestRenderer.act(async () => pressable(r, 'Dryer').props.onPress());
    expect(mock_navigate).toHaveBeenCalledWith('ThingDetail', { thingId: 'd1' });
  });
});

describe('adding to a room', () => {
  it('opens the walkthrough with the room already chosen', async () => {
    const r = await open('Laundry');
    expect(sheet().visible).toBe(false);

    await TestRenderer.act(async () => pressable(r, 'Add').props.onPress());
    await TestRenderer.act(async () => pressable(r, 'An item').props.onPress());
    expect(sheet().visible).toBe(true);
    expect(sheet().start).toEqual({ room: 'Laundry' });
  });
});

describe('adding a finish', () => {
  const wan = (over = {}) => thing({
    id: 'w', kind: 'finish', name: 'Wan White', make: 'Resene', model: 'N93', room: 'Kitchen', notes: 'Walls',
    spec: { hex: '#E8E6E1', leftOver: '2L' }, ...over,
  });
  /** The walkthrough hands back one already recorded, and then only where it went is asked. */
  const use = async (r: ReturnType<typeof render>, room: string, ...labels: string[]) => {
    const { finishesOf } = require('../lib/finishes');
    await TestRenderer.act(async () => { sheet().onUseFinish(finishesOf(sheet().recorded)[0], room); });
    for (const label of labels) await TestRenderer.act(async () => { pressable(r, label).props.onPress(); });
  };
  /** The sheet's own Add, not the page's. */
  const keep = async (r: ReturnType<typeof render>) => TestRenderer.act(async () => {
    r.root.findAll((n: any) => n.props?.label === 'Add' && 'busy' in n.props, { deep: true })[0].props.onPress();
  });

  it('uses one already recorded, asking only where it went', async () => {
    mock_getThings.mockResolvedValue([wan()]);
    mock_createThing.mockResolvedValue(wan({ id: 'new', room: 'Laundry' }));
    const r = await open('Laundry');
    await use(r, 'Laundry', 'Ceiling', 'Doors');
    await keep(r);
    expect(mock_createThing).toHaveBeenCalledWith({
      propertyId: 'p', kind: 'finish', room: 'Laundry', name: 'Wan White', make: 'Resene', model: 'N93',
      notes: 'Ceiling · Doors', photoPaths: [], documentPaths: [], spec: { hex: '#E8E6E1' },
    });
    expect(mock_showToast).toHaveBeenCalledWith('Added to Laundry', undefined);
  });

  it('adds the surface to the record the room already has, never a second one', async () => {
    mock_getThings.mockResolvedValue([wan()]);
    const r = await open('Kitchen');
    await use(r, 'Kitchen', 'Ceiling');
    await keep(r);
    expect(mock_createThing).not.toHaveBeenCalled();
    expect(mock_updateThing).toHaveBeenCalledWith('w', { notes: 'Walls · Ceiling' });
  });
});

describe('saying where a new thing went', () => {
  // Recorded from the grid, a weed killer in the Garage said only "Added to the
  // house" and looked lost. The toast names the room, and offers the way there
  // unless that room is the page already showing it.

  const add = async (room: string | null) => {
    mock_createThing.mockResolvedValue(thing({ id: 'new', name: 'Weed Killer', room }));
    await TestRenderer.act(async () => {
      await sheet().onAdd({ kind: 'appliance', room, name: 'Weed Killer', photoPaths: [], documentPaths: [] });
    });
  };

  it('names the room and offers nothing more when it is the room on screen', async () => {
    await open('Laundry');
    await add('Laundry');
    expect(mock_showToast).toHaveBeenCalledWith('Added to Laundry', undefined);
  });

  it('offers Open when the walkthrough filed it in another room', async () => {
    await open('Laundry');
    await add('Garage');
    const [said, action] = mock_showToast.mock.calls[0];
    expect(said).toBe('Added to Garage');
    expect(action.label).toBe('Open');
    action.onPress();
    expect(mock_navigate).toHaveBeenCalledWith('HouseRoom', { room: 'Garage' });
  });

  it('reads Whole house as the room it is', async () => {
    await open(null);
    await add(null);
    expect(mock_showToast).toHaveBeenCalledWith('Added to Whole house', undefined);
  });

  it('hands the walkthrough everything recorded here, and a way to open one', async () => {
    const recorded = [thing({ id: 'wk', name: 'Weed Killer', room: 'Laundry' })];
    mock_getThings.mockResolvedValue(recorded);
    await open('Laundry');
    expect(sheet().recorded).toEqual(recorded);

    TestRenderer.act(() => sheet().onOpenThing('wk'));
    expect(mock_navigate).toHaveBeenCalledWith('ThingDetail', { thingId: 'wk' });
    expect(mock_createThing).not.toHaveBeenCalled();
  });
});

describe('Whole house', () => {
  it('holds the things with no room, and nothing filed in one', async () => {
    mock_getThings.mockResolvedValue([
      thing({ id: '1', name: 'Meter box', room: null }),
      thing({ id: '2', name: 'Dryer', room: 'Laundry' }),
    ]);
    const r = await open(null);
    const all = texts(r);

    expect(all).toContain('Whole house');
    expect(all).toContain('Meter box');
    expect(all).not.toContain('Dryer');

    // Null is a choice here: the walkthrough opens on "what is it".
    await TestRenderer.act(async () => pressable(r, 'Add').props.onPress());
    await TestRenderer.act(async () => pressable(r, 'An item').props.onPress());
    expect(sheet().start).toEqual({ room: null });
  });
});

// A room can be renamed or taken away from its own page (October 2026). The
// Location tags screen that used to do it went in d1b398d, and one place was
// found with 27 rooms and no way to remove one.
describe('the room itself', () => {
  // Both are behind the pencil on the room's picture.
  const tap = async (r: ReturnType<typeof render>, label: string) => {
    const more = r.root.findAll((n: any) => n.props?.accessibilityLabel === 'Edit this room' && n.props?.onPress)[0];
    await TestRenderer.act(async () => { await more.props.onPress(); });
    const node = r.root.findAll((n: any) => n.props?.accessibilityLabel === label && n.props?.onPress)[0];
    await TestRenderer.act(async () => { await node.props.onPress(); });
  };
  const box = (r: ReturnType<typeof render>) =>
    r.root.findAll((n: any) => n.props?.accessibilityLabel === "The room's name" && n.props?.onChangeText)[0];

  it('renames, in one call, and follows the room to its new name', async () => {
    const r = await open('Laundry');
    await tap(r, 'Rename this room');
    await TestRenderer.act(async () => { box(r).props.onChangeText('Utility room'); });
    await TestRenderer.act(async () => { box(r).props.onSubmitEditing(); });

    expect(mock_renameLocation).toHaveBeenCalledWith('l1', 'Utility room');
    expect((global as any).__household.reloadLocations).toHaveBeenCalled();
    expect(mock_setParams).toHaveBeenCalledWith({ room: 'Utility room' });
  });

  it('writes nothing when the name did not change', async () => {
    const r = await open('Laundry');
    await tap(r, 'Rename this room');
    await TestRenderer.act(async () => { box(r).props.onSubmitEditing(); });
    expect(mock_renameLocation).not.toHaveBeenCalled();
  });

  it('holds the box open with the reason when the name is taken', async () => {
    mock_renameLocation.mockRejectedValueOnce(new Error('Kitchen is already a room here'));
    const r = await open('Laundry');
    await tap(r, 'Rename this room');
    await TestRenderer.act(async () => { box(r).props.onChangeText('Kitchen'); });
    await TestRenderer.act(async () => { box(r).props.onSubmitEditing(); });
    expect(r.queryByText('Kitchen is already a room here')).not.toBeNull();
    expect(box(r)).toBeDefined();
  });

  it('removes a room after asking, and goes back when nothing was in it', async () => {
    const r = await open('Hallway');
    await tap(r, 'Remove this room');
    const confirm = r.root.findAll((n: any) => typeof n.type !== 'string' && n.props?.title === 'Remove Hallway?')[0];
    await TestRenderer.act(async () => { await confirm.props.onConfirm(); });
    expect(mock_deleteLocation).toHaveBeenCalledWith('l2');
    expect(mock_goBack).toHaveBeenCalled();
  });

  it('offers neither for Whole house, which is not a room', async () => {
    const r = await open(null);
    expect(r.root.findAll((n: any) => /^(Rename|Edit) this room/.test(n.props?.accessibilityLabel ?? '')).length).toBe(0);
  });
});

describe('the photo of a room', () => {
  const press = async (r: ReturnType<typeof render>, label: string) => {
    await TestRenderer.act(async () => { await pressable(r, label).props.onPress(); });
    await settle();
  };
  const own = thing({
    id: 'rp', kind: 'fabric', name: 'Photo of Laundry', room: 'Laundry', photoPaths: ['h/old.jpg'], spec: { role: 'room' },
  });

  it('is kept for the room, and is never counted as an item', async () => {
    mock_takePhoto.mockResolvedValue('file:///a.jpg');
    const r = await open('Laundry');
    await press(r, 'Add a photo of this room');
    await press(r, 'Take a photo');
    expect(mock_createThing).toHaveBeenCalledWith(expect.objectContaining({
      propertyId: 'p', kind: 'fabric', room: 'Laundry', photoPaths: ['h/new.jpg'], spec: { role: 'room' },
    }));

    mock_getThings.mockResolvedValue([own]);
    const again = await open('Laundry');
    expect(texts(again)).toContain('No items recorded');
    expect(pressable(again, 'Add a photo of this room')).toBeUndefined();
  });

  it('is replaced on the row it already has', async () => {
    mock_takePhoto.mockResolvedValue('file:///a.jpg');
    mock_getThings.mockResolvedValue([own]);
    const r = await open('Laundry');
    await press(r, 'Edit this room');
    await press(r, 'Change the photo');
    await press(r, 'Take a photo');
    expect(mock_updateThing).toHaveBeenCalledWith('rp', { photoPaths: ['h/new.jpg'] });
    expect(mock_createThing).not.toHaveBeenCalled();
  });

  it('can be removed', async () => {
    mock_getThings.mockResolvedValue([own]);
    const r = await open('Laundry');
    await press(r, 'Edit this room');
    await press(r, 'Remove the photo');
    expect(mock_deleteThing).toHaveBeenCalledWith('rp');
  });
});

describe('facts about the whole house', () => {
  const box = (r: ReturnType<typeof render>, label: string) =>
    r.root.findAll((n: any) => n.props?.accessibilityLabel === label && n.props?.onChangeText)[0];

  it('are listed apart from the items, and one can be added', async () => {
    mock_getThings.mockResolvedValue([
      thing({ id: 'f', kind: 'fabric', name: 'Year built', notes: '1962', spec: { role: 'fact' } }),
    ]);
    const r = await open(null);
    expect(pressable(r, 'Year built, 1962. Edit')).toBeTruthy();
    expect(texts(r)).not.toContain('Items');

    await TestRenderer.act(async () => { pressable(r, 'Add a fact').props.onPress(); });
    await TestRenderer.act(async () => { box(r, 'Name').props.onChangeText('Roof colour'); });
    await TestRenderer.act(async () => { box(r, 'Detail').props.onChangeText('Ironsand'); });
    await TestRenderer.act(async () => { await pressable(r, 'Save').props.onPress(); });
    expect(mock_createThing).toHaveBeenCalledWith(expect.objectContaining({
      propertyId: 'p', kind: 'fabric', room: null, name: 'Roof colour', notes: 'Ironsand', spec: { role: 'fact' },
    }));
  });
});

describe('how it opens and closes', () => {
  it('is a card over the page behind, closed by its x or by that page', async () => {
    const r = await open('Kitchen');
    expect(pressable(r, 'Back')).toBeUndefined();
    expect(pressable(r, 'Edit this room')).toBeDefined();
    await TestRenderer.act(async () => { pressable(r, 'Close').props.onPress(); });
    expect(mock_goBack).toHaveBeenCalledTimes(1);
    await TestRenderer.act(async () => {
      r.root.findAll((n: any) => n.props?.testID === 'behind' && n.props?.onPress)[0].props.onPress();
    });
    expect(mock_goBack).toHaveBeenCalledTimes(2);
  });

  it('leaves Whole house a page, with Back', async () => {
    const r = await open(null);
    expect(pressable(r, 'Back')).toBeDefined();
    expect(pressable(r, 'Close')).toBeUndefined();
  });
});
