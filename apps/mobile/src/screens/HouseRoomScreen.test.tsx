import React from 'react';
import TestRenderer from 'react-test-renderer';
import { render } from '@snag/app-core/test/render';
import HouseRoomScreen from './HouseRoomScreen';

// Label reading is off for v1 (lib/labelReading.ts). These specs pin how it
// behaves when it is on, so it comes back as it went; the off state has its own.
const LABEL_FLAG = process.env.EXPO_PUBLIC_LABEL_READING;
beforeAll(() => { process.env.EXPO_PUBLIC_LABEL_READING = 'on'; });
afterAll(() => {
  if (LABEL_FLAG === undefined) delete process.env.EXPO_PUBLIC_LABEL_READING;
  else process.env.EXPO_PUBLIC_LABEL_READING = LABEL_FLAG;
});

// One room of the house record. What these pin is the reading of a room — its
// things grouped by kind only when there is more than one kind to tell apart —
// and the rule the whole tab rests on, one screen further in: what is not
// recorded yet is a ghost, under its own heading, never a row among the
// records, and dismissing one is final.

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
const mock_getAbsentThings = jest.fn();
const mock_markThingAbsent = jest.fn();
const mock_getFileUrls = jest.fn();
const mock_getLabelReadingsToCheck = jest.fn();
const mock_createThing = jest.fn();
const mock_renameLocation = jest.fn().mockResolvedValue(undefined);
const mock_deleteLocation = jest.fn().mockResolvedValue(undefined);
jest.mock('@snag/app-core/lib/supabase', () => ({
  getLabelReadingsToCheck: (...a: unknown[]) => mock_getLabelReadingsToCheck(...a),
  getThings: (...a: unknown[]) => mock_getThings(...a),
  getAbsentThings: (...a: unknown[]) => mock_getAbsentThings(...a),
  markThingAbsent: (...a: unknown[]) => mock_markThingAbsent(...a),
  getFileUrls: (...a: unknown[]) => mock_getFileUrls(...a),
  createThing: (...a: unknown[]) => mock_createThing(...a),
  renameLocation: (...a: unknown[]) => mock_renameLocation(...a),
  deleteLocation: (...a: unknown[]) => mock_deleteLocation(...a),
  createLocation: jest.fn(),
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
  mock_getAbsentThings.mockResolvedValue([]);
  mock_markThingAbsent.mockResolvedValue(undefined);
  mock_getFileUrls.mockResolvedValue({});
  mock_getLabelReadingsToCheck.mockResolvedValue([]);
});

describe('reading a room', () => {
  it('heads each kind when the room holds more than one, with a tile beside the paint', async () => {
    mock_getThings.mockResolvedValue([
      thing({ id: '1', name: 'Oven', room: 'Kitchen' }),
      thing({ id: '2', name: 'Wan White', room: 'Kitchen', kind: 'finish' }),
      thing({ id: '3', name: 'Splashback tile', room: 'Kitchen', kind: 'tile' }),
    ]);
    const all = texts(await open('Kitchen'));

    const at = (text: string) => all.indexOf(text);
    expect(at('Appliances')).toBeGreaterThan(-1);
    expect(at('Appliances')).toBeLessThan(at('Oven'));
    // A tile takes paint's shape, not an appliance's.
    expect(at('Paint and finishes')).toBeLessThan(at('Splashback tile'));
    expect(at('Oven')).toBeLessThan(at('Paint and finishes'));
  });

  it('draws no heading over a room of one kind', async () => {
    // A heading over the only group there is is a heading pretending to be a
    // category — the Projects tab's implicit-layer rule.
    mock_getThings.mockResolvedValue([thing({ id: '1', name: 'Wan White', room: 'Hallway', kind: 'finish' })]);
    const all = texts(await open('Hallway'));

    expect(all).toContain('Wan White');
    expect(all).not.toContain('Paint and finishes');
    expect(all).not.toContain('Appliances');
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

describe('a label waiting to be checked', () => {
  // A reading that landed after *Add it* waits on the thing's page, and the
  // row is where somebody walking the room finds out. Never one still being
  // read, and a read that fails costs the marker and nothing else.
  it('marks the row whose label is waiting, and no other', async () => {
    mock_getThings.mockResolvedValue([
      thing({ id: '1', name: 'Oven', room: 'Kitchen' }),
      thing({ id: '2', name: 'Dishwasher', room: 'Kitchen' }),
      thing({ id: '3', name: 'Rangehood', room: 'Kitchen' }),
    ]);
    mock_getLabelReadingsToCheck.mockResolvedValue([
      { id: 'r1', thingId: '1', status: 'read' },
      { id: 'r3', thingId: '3', status: 'pending' },
    ]);
    const all = texts(await open('Kitchen'));
    expect(all.filter((t) => t === 'Label to check')).toHaveLength(1);
    expect(mock_getLabelReadingsToCheck).toHaveBeenCalledWith('p');
  });

  it('draws the room when the readings cannot be fetched', async () => {
    mock_getThings.mockResolvedValue([thing({ id: '1', name: 'Oven', room: 'Kitchen' })]);
    mock_getLabelReadingsToCheck.mockRejectedValue(new Error('offline'));
    const all = texts(await open('Kitchen'));
    expect(all).toContain('Oven');
    expect(all).not.toContain('Label to check');
  });
});

describe('what a room has not got recorded yet', () => {
  it('lists the suggestions under their own heading, after the records', async () => {
    mock_getThings.mockResolvedValue([thing({ id: '1', name: 'Washing machine', room: 'Laundry' })]);
    const all = texts(await open('Laundry'));

    expect(all.indexOf('Not recorded yet')).toBeGreaterThan(all.indexOf('Washing machine'));
    for (const name of ['Dryer', 'Water filter', 'Paint']) expect(all).toContain(name);
    // The record, not the suggestion: nothing already recorded is offered.
    expect(all.filter((t) => t === 'Washing machine')).toHaveLength(1);
  });

  it('is the whole page when nothing is recorded, so the room still arrives furnished', async () => {
    const all = texts(await open('Laundry'));

    expect(all).toContain('Not recorded yet');
    expect(all).not.toContain('Nothing recorded here');
  });

  it('hides a suggestion for good when this house has not got one', async () => {
    const r = await open('Laundry');
    await TestRenderer.act(async () => pressable(r, 'No dryer here').props.onPress());

    expect(mock_markThingAbsent).toHaveBeenCalledWith('p', 'Laundry', 'Dryer');
    expect(texts(r)).not.toContain('Dryer');
  });

  it('puts the suggestion back, and says so, when the server refuses', async () => {
    mock_markThingAbsent.mockRejectedValue(new Error('Not allowed'));
    const r = await open('Laundry');
    await TestRenderer.act(async () => pressable(r, 'No dryer here').props.onPress());

    expect(texts(r)).toContain('Dryer');
    expect(mock_showAlert).toHaveBeenCalledWith("Couldn't hide that", 'Not allowed');
  });

  it('opens the walkthrough on the label when a suggestion is tapped', async () => {
    // It has already answered which room and what it is.
    const r = await open('Laundry');
    await TestRenderer.act(async () => pressable(r, 'Add the dryer').props.onPress());

    expect(sheet().visible).toBe(true);
    expect(sheet().start).toEqual({ room: 'Laundry', name: 'Dryer', kind: 'appliance' });
  });
});

describe('adding to a room', () => {
  it('opens the walkthrough with the room already chosen', async () => {
    const r = await open('Laundry');
    expect(sheet().visible).toBe(false);

    await TestRenderer.act(async () => pressable(r, 'Add something to Laundry').props.onPress());
    expect(sheet().visible).toBe(true);
    expect(sheet().start).toEqual({ room: 'Laundry' });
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
  it('holds the things with no room, and is never furnished', async () => {
    mock_getThings.mockResolvedValue([
      thing({ id: '1', name: 'Meter box', room: null }),
      thing({ id: '2', name: 'Dryer', room: 'Laundry' }),
    ]);
    const r = await open(null);
    const all = texts(r);

    expect(all).toContain('Whole house');
    expect(all).toContain('Meter box');
    expect(all).not.toContain('Dryer');
    expect(all).not.toContain('Not recorded yet');

    // Null is a choice here: the walkthrough opens on "what is it".
    await TestRenderer.act(async () => pressable(r, 'Add something to Whole house').props.onPress());
    expect(sheet().start).toEqual({ room: null });
  });
});

// A room can be renamed or taken away from its own page (October 2026). The
// Location tags screen that used to do it went in d1b398d, and one place was
// found with 27 rooms and no way to remove one.
describe('the room itself', () => {
  // Both are behind More in the header (November 2026).
  const tap = async (r: ReturnType<typeof render>, label: string) => {
    const more = r.root.findAll((n: any) => n.props?.accessibilityLabel === 'More' && n.props?.onPress)[0];
    await TestRenderer.act(async () => { await more.props.onPress(); });
    const node = r.root.findAll((n: any) => n.props?.accessibilityLabel === label && n.props?.onPress)[0];
    await TestRenderer.act(async () => { await node.props.onPress(); });
  };
  const box = (r: ReturnType<typeof render>) =>
    r.root.findAll((n: any) => n.props?.accessibilityLabel === "The room's name" && n.props?.onChangeText)[0];

  it('renames, in one call, and follows the room to its new name', async () => {
    const r = await open('Laundry');
    await tap(r, 'Rename Laundry');
    await TestRenderer.act(async () => { box(r).props.onChangeText('Utility room'); });
    await TestRenderer.act(async () => { box(r).props.onSubmitEditing(); });

    expect(mock_renameLocation).toHaveBeenCalledWith('l1', 'Utility room');
    expect((global as any).__household.reloadLocations).toHaveBeenCalled();
    expect(mock_setParams).toHaveBeenCalledWith({ room: 'Utility room' });
  });

  it('writes nothing when the name did not change', async () => {
    const r = await open('Laundry');
    await tap(r, 'Rename Laundry');
    await TestRenderer.act(async () => { box(r).props.onSubmitEditing(); });
    expect(mock_renameLocation).not.toHaveBeenCalled();
  });

  it('holds the box open with the reason when the name is taken', async () => {
    mock_renameLocation.mockRejectedValueOnce(new Error('Kitchen is already a room here'));
    const r = await open('Laundry');
    await tap(r, 'Rename Laundry');
    await TestRenderer.act(async () => { box(r).props.onChangeText('Kitchen'); });
    await TestRenderer.act(async () => { box(r).props.onSubmitEditing(); });
    expect(r.queryByText('Kitchen is already a room here')).not.toBeNull();
    expect(box(r)).toBeDefined();
  });

  it('removes a room after asking, and goes back when nothing was in it', async () => {
    const r = await open('Hallway');
    await tap(r, 'Remove Hallway');
    const confirm = r.root.findAll((n: any) => typeof n.type !== 'string' && n.props?.title === 'Remove Hallway?')[0];
    await TestRenderer.act(async () => { await confirm.props.onConfirm(); });
    expect(mock_deleteLocation).toHaveBeenCalledWith('l2');
    expect(mock_goBack).toHaveBeenCalled();
  });

  it('offers neither for Whole house, which is not a room', async () => {
    const r = await open(null);
    expect(r.root.findAll((n: any) => /^Rename /.test(n.props?.accessibilityLabel ?? '')).length).toBe(0);
  });
});
