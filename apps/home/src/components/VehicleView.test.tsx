import React from 'react';
import TestRenderer from 'react-test-renderer';
import { cleanup, render, type RenderResult } from '@snag/app-core/test/render';
import { document, item } from '../test/documentFixture';
import { dateJob, part, vehicle } from '../test/vehicleFixture';
import { VehiclesProvider, useVehicles } from '../hooks/useVehicles';
import HouseScreen from '../screens/HouseScreen';

/** A boat on the first page, through the page and the chips it is reached by. */

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
const mock_nav = { navigate: jest.fn(), addListener: () => () => {}, isFocused: () => true };
jest.mock('@react-navigation/native', () => ({ useNavigation: () => mock_nav }));
jest.mock('./AddThingSheet', () => ({
  __esModule: true,
  default: (props: any) => { (global as any).__addSheet = props; return null; },
}));
jest.mock('expo-document-picker', () => ({ getDocumentAsync: jest.fn() }));
const mock = {
  getThings: jest.fn(), getThingsByRole: jest.fn(), getSnags: jest.fn(), getDocuments: jest.fn(),
  getFileUrls: jest.fn(), getFileUrl: jest.fn(async () => null), getLabelReadingsToCheck: jest.fn(), createThing: jest.fn(), updateThing: jest.fn(),
  createVehicle: jest.fn(), renameProperty: jest.fn(),
  createDocument: jest.fn(), createSnag: jest.fn(), setSnagStatus: jest.fn(), updateSnag: jest.fn(),
  deleteThing: jest.fn(), deleteSnag: jest.fn(), deleteStoredFiles: jest.fn(), createLocation: jest.fn(),
};
jest.mock('@snag/app-core/lib/supabase', () => new Proxy({}, {
  get: (_t, name: string) => (name === '__esModule' ? false : (...a: unknown[]) => (mock as any)[name](...a)),
}));
const mock_toast = jest.fn();
jest.mock('@snag/app-core/hooks/useToast', () => ({ useToast: () => ({ showToast: mock_toast }) }));
const mock_alert = jest.fn();
jest.mock('@snag/app-core/lib/alert', () => ({ showAlert: (...a: unknown[]) => mock_alert(...a) }));
const mock_home = { id: 'p', householdId: 'h', name: 'Home' };
const mock_setActive = jest.fn();
const mock_setUp = jest.fn();
const mock_remember = jest.fn();
jest.mock('@snag/app-core/lib/currentHome', () => ({ rememberHousehold: async (id: string) => mock_remember(id) }));
const mock_household = {
  refresh: jest.fn(async () => {}), reloadAccount: jest.fn(async () => {}), setUpNewHome: (...a: unknown[]) => mock_setUp(...a),
  household: { id: 'h', name: 'Home' }, profile: { id: 'me' }, members: [], properties: [mock_home], activeProperty: mock_home, setActiveProperty: (id: string) => mock_setActive(id),
  locations: [{ id: 'l', propertyId: 'p', name: 'Kitchen', sortOrder: 1 }], reloadLocations: jest.fn(),
};
jest.mock('@snag/app-core/hooks/useHousehold', () => ({ useHousehold: () => mock_household }));

const by = (r: RenderResult, label: string) => r.root.findAll((n) => typeof n.type !== 'string'
  && n.props?.accessibilityLabel === label && (n.props.onPress || n.props.onChangeText), { deep: true }).at(-1)!;
const act = (fn: () => unknown) => TestRenderer.act(async () => { await fn(); });
const press = (r: RenderResult, label: string) => act(() => by(r, label).props.onPress());
const type = (r: RenderResult, label: string, words: string) => act(() => by(r, label).props.onChangeText(words));
const inDays = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString();

const boat = vehicle();
let seen: ReturnType<typeof useVehicles>;
const Watch = () => { seen = useVehicles(); return null; };
async function open({ things = [boat, part(), item()], jobs = [] as any[], papers = [] as any[]  } = {}) {
  mock.getThings.mockResolvedValue(things);
  mock.getThingsByRole.mockResolvedValue(things.filter((t) => t.spec.role === 'vehicle'));
  mock.getSnags.mockResolvedValue(jobs);
  mock.getDocuments.mockResolvedValue(papers);
  let r!: RenderResult;
  await act(() => { r = render(<VehiclesProvider><HouseScreen /><Watch /></VehiclesProvider>); });
  return r;
}
/** The chips have no label of their own, so they are found by their words. */
const chip = (r: RenderResult, words: string) => r.root.findAll((n) => typeof n.type !== 'string'
  && n.props?.accessibilityState && n.props?.onPress && !n.props?.accessibilityLabel
  && n.findAll((c: any) => c.children?.[0] === words).length > 0, { deep: true })[0];

beforeEach(() => {
  jest.clearAllMocks();
  mock.getFileUrls.mockResolvedValue({});
  mock.getLabelReadingsToCheck.mockResolvedValue([]);
  mock.createDocument.mockResolvedValue('n1');
  mock.deleteStoredFiles.mockResolvedValue(undefined);
});
afterEach(cleanup);

const showBoat = (r: RenderResult) => act(() => chip(r, 'Boat').props.onPress());

it('opens on the home, and shows the boat with its number, dates, parts and no rooms', async () => {
  const r = await open({ jobs: [dateJob('Insurance', '2099-03-01T00:00:00+13:00'), dateJob('Trailer warrant', inDays(-3))] });
  expect(by(r, 'Add a room')).toBeTruthy();
  // Due, and read with whose it is while the home is showing.
  expect(r.root.findAll((n) => /^Boat trailer warrant, /.test(n.props?.accessibilityLabel ?? '')).length).toBeGreaterThan(0);
  await showBoat(r);
  expect(mock_setActive).toHaveBeenCalledWith('p');
  r.getByText('2015 Haines V17, 5.2 m');
  r.getByText('NZ-ABC123');
  expect(r.getAllByText('1 Mar 2099')).not.toHaveLength(0);
  expect(by(r, 'Engine service, no date')).toBeTruthy();
  expect(by(r, 'Outboard')).toBeTruthy();
  expect(by(r, 'Add a room')).toBeUndefined();
  expect(r.root.findAll((n) => /^Kitchen, /.test(n.props?.accessibilityLabel ?? ''))).toEqual([]);
  await act(() => chip(r, 'Home').props.onPress());
  expect(seen.vehicle).toBeNull();
  expect(by(r, 'Add a room')).toBeTruthy();
});

it('says what has been spent, and opens the paper behind it', async () => {
  const on = [{ id: 'boat', name: 'Boat' }] as any;
  const r = await open({ papers: [
    document({ id: 'a', name: 'Prop', amount: 220, things: on }),
    document({ id: 'b', kind: 'note', name: 'Serviced', amount: 480, dated: '2026-11-01', photoPaths: [], things: on }),
  ] });
  await showBoat(r);
  r.getByText('$700 recorded so far');
  await press(r, 'Prop, 4 August 2026');
  expect(mock_nav.navigate).toHaveBeenCalledWith('DocumentDetail', { documentId: 'a' });
});

it('adds a car from the first page, and shows it', async () => {
  const r = await open({ things: [item()] });
  await press(r, 'Add a house, boat, car or caravan');
  await press(r, 'Car');
  expect(by(r, 'Name').props.value).toBe('Car');
  await type(r, 'Name', 'Home');
  await press(r, 'Save');
  r.getByText('You already have a record called Home. Enter a different name.');
  await type(r, 'Name', 'Demio');
  await type(r, 'Number plate (optional)', 'KTR456');
  await type(r, 'Year (optional)', '19');
  await press(r, 'Save');
  r.getByText('Enter the year as four numbers, such as 2019.');
  await type(r, 'Year (optional)', '2019');
  expect(mock.createThing).not.toHaveBeenCalled();
  mock.createVehicle.mockResolvedValue(vehicle({ id: 'car', name: 'Demio', householdId: 'new' }));
  await press(r, 'Save');
  // On their account, never in the home being shown.
  expect(mock.createThing).not.toHaveBeenCalled();
  expect(mock.createVehicle).toHaveBeenCalledWith({
    name: 'Demio', type: 'car', serial: 'KTR456', make: null, model: null, spec: { manufactured: '2019' },
  });
  // Remembered first, so the app opens on it after its setup has offered the invite.
  expect(mock_remember).toHaveBeenCalledWith('new');
  expect(mock_setUp).toHaveBeenCalledWith('new', 'vehicle');
});

describe('one with a place of its own', () => {
  const own = vehicle({
    propertyId: 'bp', householdId: 'bh', spec: { role: 'vehicle', type: 'car', own: 'yes' }, name: 'Subaru',
  });
  const place = { id: 'bp', householdId: 'bh', name: 'Subaru', kind: 'vehicle' };
  beforeEach(() => {
    mock_household.properties = [mock_home, place] as any;
    mock_household.activeProperty = place as any;
    mock_household.members = [{ profileId: 'me', displayName: 'Mike' }] as any;
  });
  afterEach(() => {
    mock_household.properties = [mock_home];
    mock_household.activeProperty = mock_home;
    mock_household.members = [];
  });

  it('is one chip, opens on its page with no areas, and suggests somebody to share it with', async () => {
    const r = await open({ things: [own] });
    const chips = r.root.findAll((n) => typeof n.type !== 'string' && n.props?.accessibilityState?.selected !== undefined
      && n.findAll((c: any) => c.children?.[0] === 'Subaru').length > 0 && n.props.onPress, { deep: false });
    expect(chips).toHaveLength(1);
    expect(chips[0].props.accessibilityState.selected).toBe(true);
    expect(by(r, 'Warrant of fitness, no date')).toBeTruthy();
    expect(by(r, 'Add a room')).toBeUndefined();
    await press(r, 'Invite someone');
    expect(mock_nav.navigate).toHaveBeenCalledWith('Household', { householdId: 'bh' });
  });

  it('names who else is on it', async () => {
    mock_household.members = [{ profileId: 'me', displayName: 'Mike' }, { profileId: 'a', displayName: 'Alyssa' }] as any;
    const r = await open({ things: [own] });
    r.getByText('You and Alyssa');
    expect(by(r, 'Invite someone')).toBeUndefined();
  });

  it('leaves deleting it to the page that knows its people', async () => {
    const r = await open({ things: [own] });
    await press(r, 'Edit Subaru');
    expect(by(r, 'Delete')).toBeUndefined();
    await press(r, 'Leave or delete');
    expect(mock_nav.navigate).toHaveBeenCalledWith('Household', { householdId: 'bh' });
    expect(mock.deleteThing).not.toHaveBeenCalled();
  });

  it('takes its place along with a new name, and a car can become a caravan but not a boat', async () => {
    const r = await open({ things: [own] });
    await press(r, 'Edit Subaru');
    await press(r, 'Change the details');
    expect(r.queryByText('Boat')).toBeNull();
    await type(r, 'Name', 'Outback');
    mock.updateThing.mockResolvedValue({ ...own, name: 'Outback' });
    await press(r, 'Save');
    expect(mock.updateThing).toHaveBeenCalledWith(own.id, expect.objectContaining({ name: 'Outback' }));
    expect(mock.renameProperty).toHaveBeenCalledWith('bp', 'Outback');
    expect(mock_household.refresh).toHaveBeenCalled();
  });
});

it('sets a date, and offers to mark one done once it is due', async () => {
  const late = dateJob('Trailer warrant', inDays(-3));
  const r = await open({ jobs: [late] });
  await showBoat(r);
  await press(r, 'Engine service, no date');
  await type(r, 'Next due', '14/12/2099');
  await press(r, 'Every 6 months');
  await press(r, 'Save');
  expect(mock.createSnag).toHaveBeenCalledWith(expect.objectContaining({ description: 'Engine service', thingId: 'boat', repeatDays: 180 }));

  const label = r.root.findAll((n) => /^Trailer warrant, due /.test(n.props?.accessibilityLabel ?? '') && n.props.onPress)[0];
  await act(() => label.props.onPress());
  r.getByText('Mark done');
  mock.setSnagStatus.mockResolvedValue({ ...late, dueAt: inDays(362) });
  mock.updateSnag.mockResolvedValue({ ...late, status: 'open' });
  await type(r, 'Next due', '1/12/2099');
  await press(r, 'Save');
  expect(mock.setSnagStatus).toHaveBeenCalledWith('Trailer warrant', 'done');
  expect(mock.createDocument).toHaveBeenCalledWith(expect.objectContaining({
    kind: 'note', name: 'Trailer warrant renewed', thingIds: ['boat'], wholeHouse: false,
  }));
});

it('never offers to tick twice when the note is what failed', async () => {
  const late = dateJob('Trailer warrant', inDays(-3));
  const r = await open({ jobs: [late] });
  await showBoat(r);
  await act(() => r.root.findAll((n) => /^Trailer warrant, due /.test(n.props?.accessibilityLabel ?? '') && n.props.onPress)[0].props.onPress());
  mock.setSnagStatus.mockResolvedValue({ ...late, dueAt: inDays(362) });
  mock.updateSnag.mockResolvedValue(late);
  mock.createDocument.mockRejectedValue(new Error('offline'));
  await press(r, 'Save');
  expect(mock_alert).toHaveBeenCalledWith('Partly saved', expect.stringContaining('It is marked done'));
  expect(r.queryByText('Mark done')).toBeNull();
});

it('has the same Add as every page, and an item added there is the boat’s', async () => {
  const r = await open({});
  await showBoat(r);
  await press(r, 'Add');
  for (const label of ['An item', 'A document', 'A note']) expect(by(r, label)).toBeTruthy();
  expect(by(r, 'Work done')).toBeUndefined();
  await press(r, 'An item');
  const sheet = (global as any).__addSheet;
  expect(sheet).toMatchObject({ visible: true, start: { room: null }, placeKind: 'boat', placeName: 'Boat' });
  mock.createThing.mockResolvedValue(part({ id: 'x' }));
  await act(() => sheet.onAdd({ kind: 'appliance', room: null, name: 'Battery', photoPaths: [] }));
  expect(mock.createThing).toHaveBeenCalledWith(expect.objectContaining({ name: 'Battery', propertyId: 'p', spec: { vehicle: 'boat' } }));
  expect(mock_toast).toHaveBeenCalledWith('Added to Boat', undefined);
});

it('adds a part to the boat, not to the home', async () => {
  const r = await open({});
  await showBoat(r);
  await press(r, 'Add a part');
  await type(r, 'Name', 'Battery');
  mock.createThing.mockResolvedValue(part({ id: 'x' }));
  await press(r, 'Save');
  expect(mock.createThing).toHaveBeenCalledWith(expect.objectContaining({ kind: 'appliance', name: 'Battery', spec: { vehicle: 'boat' } }));
});

it('deletes only once its name is typed, and goes back to the home', async () => {
  const r = await open({});
  await showBoat(r);
  await press(r, 'Edit Boat');
  await press(r, 'Delete');
  const dialog = r.root.findAll((n) => n.props?.title === 'Delete Boat?' && n.props.onConfirm)[0];
  expect(dialog.props.confirmText).toBe('Boat');
  mock.getThingsByRole.mockResolvedValue([]);
  await act(() => dialog.props.onConfirm());
  expect(mock.deleteThing.mock.calls.map((c) => c[0])).toEqual(['motor', 'boat']);
  expect(seen.vehicle).toBeNull();
});
