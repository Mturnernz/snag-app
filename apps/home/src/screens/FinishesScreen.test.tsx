import React from 'react';
import TestRenderer from 'react-test-renderer';
import { render } from '@snag/app-core/test/render';
import FinishesScreen from './FinishesScreen';
import FinishScreen from './FinishScreen';

// Every paint and tile once, with its rooms; and one of them, with its code.

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
const mock_navigate = jest.fn();
let mock_focus: (() => void) | null = null;
jest.mock('@react-navigation/native', () => ({
  useNavigation: () => ({ navigate: mock_navigate, goBack: jest.fn(), addListener: (_: string, fn: () => void) => { mock_focus = fn; return () => {}; } }),
}));
jest.mock('../components/AddThingSheet', () => ({
  __esModule: true,
  default: (props: any) => { (global as any).__addSheet = props; return null; },
}));
const mock_getThings = jest.fn();
const mock_createThing = jest.fn();
jest.mock('@snag/app-core/lib/supabase', () => ({
  getThings: (...a: unknown[]) => mock_getThings(...a),
  createThing: (...a: unknown[]) => mock_createThing(...a),
  getFileUrls: jest.fn(async () => ({})),
  updateThing: jest.fn(), createLocation: jest.fn(), setThingUses: jest.fn(),
}));
jest.mock('../lib/documentsAt', () => ({ documentsAt: jest.fn(async () => []) }));
jest.mock('../lib/serviceJob', () => ({ fileServiceJob: jest.fn() }));
const mock_copy = jest.fn(async (_: string) => true);
jest.mock('@snag/app-core/lib/clipboard', () => ({ copyToClipboard: (v: string) => mock_copy(v) }));
const mock_showToast = jest.fn();
jest.mock('@snag/app-core/hooks/useToast', () => ({ useToast: () => ({ showToast: mock_showToast }) }));
const mock_home = { id: 'p', householdId: 'h', name: 'Home' };
jest.mock('@snag/app-core/hooks/useHousehold', () => ({
  useHousehold: () => ({
    household: { id: 'h' }, properties: [mock_home], activeProperty: mock_home, setActiveProperty: jest.fn(),
    locations: ['Kitchen', 'Hallway'].map((name) => ({ id: name, propertyId: 'p', name, sortOrder: 0 })),
    reloadLocations: jest.fn(),
  }),
}));
jest.mock('../hooks/useVehicles', () => ({ useVehicles: () => ({ vehicles: [], vehicle: null, show: jest.fn() }) }));

const thing = (over: any) => ({
  householdId: 'h', propertyId: 'p', kind: 'finish', name: null, room: null, photoPaths: [], documentPaths: [],
  make: null, model: null, serial: null, consumables: [], spec: {}, notes: null, createdAt: '2026-09-01', ...over,
});
const HOUSE = [
  thing({ id: 'k', name: 'Wan White', make: 'Resene', model: 'N93', room: 'Kitchen', notes: 'Walls', spec: { leftOver: '2L' } }),
  thing({ id: 'h', name: 'Wan White', make: 'Resene', model: 'N93', room: 'Hallway', notes: 'Main wall' }),
  thing({ id: 't', kind: 'tile', name: 'Floor Tile', make: 'Tile Space', model: 'MT2103', room: 'Bathroom' }),
  thing({ id: 'o', kind: 'appliance', name: 'Oven', room: 'Kitchen' }),
];
const walk = (node: any): string => (node.children ?? []).map((c: any) => (typeof c === 'string' ? c : walk(c))).join('');
const texts = (r: ReturnType<typeof render>) => r.getAllByType('Text').map(walk);
const press = (r: ReturnType<typeof render>, label: string) => TestRenderer.act(async () => {
  r.root.findAll((n: any) => typeof n.type !== 'string' && n.props?.accessibilityLabel === label && !!n.props?.onPress,
    { deep: true })[0].props.onPress();
});
const show = async (screen: React.ReactElement) => {
  const r = render(screen);
  await TestRenderer.act(async () => {});
  return r;
};
const one = (thingId: string) => show(
  <FinishScreen route={{ key: 'f', name: 'Finish', params: { thingId } }} navigation={{} as any} />,
);

beforeEach(() => {
  jest.clearAllMocks();
  mock_getThings.mockResolvedValue(HOUSE);
});

describe('all of them', () => {
  it('lists each once under its sort, with its rooms, and no appliance', async () => {
    const r = await show(<FinishesScreen />);
    const all = texts(r);
    expect(all.filter((t) => t === 'Wan White, Resene')).toHaveLength(1);
    expect(all).toEqual(expect.arrayContaining(['Paint', 'Hallway, Kitchen', 'Tiles', 'MT2103, Tile Space']));
    expect(all).not.toContain('Oven');
    await press(r, 'Wan White, Resene: Hallway, Kitchen');
    expect(mock_navigate).toHaveBeenCalledWith('Finish', { thingId: 'k' });
  });

  it('says a read that failed, rather than none recorded', async () => {
    const quiet = jest.spyOn(console, 'error').mockImplementation(() => {});
    mock_getThings.mockRejectedValue(new Error('offline'));
    const all = texts(await show(<FinishesScreen />));
    expect(all).toContain("Couldn't load the finishes");
    expect(all).not.toContain('No finishes recorded');
    quiet.mockRestore();
  });
});

describe('one of them', () => {
  it('has its code to copy and each room it went in', async () => {
    const r = await one('h');
    expect(texts(r)).toEqual(expect.arrayContaining(['Wan White', 'N93', 'Hallway', 'Main wall', 'Kitchen', 'Walls, 2L left']));
    await press(r, 'Copy colour code');
    expect(mock_copy).toHaveBeenCalledWith('N93');
    await press(r, 'Kitchen');
    expect(mock_navigate).toHaveBeenCalledWith('ThingDetail', { thingId: 'k' });
  });

  it('is used again from its own list, asking the room, and writes nothing until it has one', async () => {
    const r = await one('t');
    const save = () => TestRenderer.act(async () => {
      r.root.findAll((n: any) => n.props?.label === 'Add' && 'busy' in n.props, { deep: true })[0].props.onPress();
    });
    await press(r, 'Add another room');
    await save();
    expect(texts(r)).toContain('Choose a room.');
    expect(mock_createThing).not.toHaveBeenCalled();
    mock_createThing.mockResolvedValue(thing({ id: 'n', room: 'Hallway' }));
    await press(r, 'Hallway');
    await save();
    expect(mock_createThing).toHaveBeenCalledWith(expect.objectContaining({ kind: 'tile', room: 'Hallway', model: 'MT2103' }));
  });

  it('stays on the others when the record it was opened by is deleted', async () => {
    const r = await one('k');
    mock_getThings.mockResolvedValue(HOUSE.filter((t) => t.id !== 'k'));
    await TestRenderer.act(async () => { mock_focus!(); });
    expect(texts(r)).toEqual(expect.arrayContaining(['Wan White', 'Hallway']));
    expect(texts(r)).not.toContain('Kitchen');
  });

  it('says one that has gone', async () => {
    expect(texts(await one('gone'))).toContain('No longer recorded');
  });
});
