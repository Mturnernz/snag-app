import React from 'react';
import TestRenderer from 'react-test-renderer';
import { cleanup, render, type RenderResult } from '@snag/app-core/test/render';
import DocumentsScreen from './DocumentsScreen';
import { document, item } from '../test/documentFixture';
import { vehicle } from '../test/vehicleFixture';

const mock_nav = { navigate: jest.fn(), addListener: () => () => {}, isFocused: () => true };
jest.mock('@react-navigation/native', () => ({ useNavigation: () => mock_nav }));
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
jest.mock('expo-document-picker', () => ({ getDocumentAsync: jest.fn() }));
jest.mock('@snag/app-core/lib/photoUpload', () => ({}));
const mock_getDocuments = jest.fn();
const mock_getThings = jest.fn();
jest.mock('@snag/app-core/lib/supabase', () => ({
  getDocuments: (...a: unknown[]) => mock_getDocuments(...a),
  getThings: (...a: unknown[]) => mock_getThings(...a),
  getDocumentInboxAddress: async () => 'abc@bills.snaghq.co.nz',
  getFileUrl: jest.fn().mockResolvedValue('https://signed'),
}));
jest.mock('@snag/app-core/hooks/useToast', () => ({ useToast: () => ({ showToast: jest.fn() }) }));
const mock_openUrl = jest.fn();
jest.mock('@snag/app-core/lib/openUrl', () => ({ openUrl: (...a: unknown[]) => mock_openUrl(...a) }));
const mock_vehicles: any = { vehicles: [], vehicle: null, show: jest.fn(), reload: jest.fn() };
jest.mock('../hooks/useVehicles', () => ({ useVehicles: () => mock_vehicles }));
const mock_home = {
  properties: [{ id: 'p', householdId: 'h', name: 'Home' }],
  activeProperty: { id: 'p', householdId: 'h', name: 'Home' },
  locations: [],
};
jest.mock('@snag/app-core/hooks/useHousehold', () => ({ useHousehold: () => mock_home }));

const by = (r: RenderResult, label: string) => r.root.findAll(
  (n) => typeof n.type !== 'string' && n.props?.accessibilityLabel === label
    && (n.props.onPress || n.props.onChangeText), { deep: true },
)[0];
const act = (fn: () => unknown) => TestRenderer.act(async () => { await fn(); });
const oven = item({ documentPaths: ['h/docs/1757800000000-12-Oven manual.pdf'] });
const on = { id: 'oven', name: 'Oven', make: 'Smeg', model: 'SF6400', room: 'Kitchen', kind: 'appliance' as const };

async function open(papers: any = [], things: any = []) {
  if (papers instanceof Error) mock_getDocuments.mockRejectedValue(papers);
  else mock_getDocuments.mockResolvedValue(papers);
  mock_getThings.mockResolvedValue(things);
  let r!: RenderResult;
  await act(() => { r = render(<DocumentsScreen />); });
  return r;
}
beforeEach(() => jest.clearAllMocks());
afterEach(cleanup);

it('puts what nobody has sorted first, and lists the files already on items', async () => {
  const r = await open([document({ id: 'a', things: [on] }), document({ id: 'b', name: 'Scan', kind: 'other' })], [oven]);
  r.getByText('To sort');
  r.getByText('All types');
  r.getByText('No details yet');
  r.getByText('Oven, 4 Aug 2026');
  await act(() => by(r, 'Scan').props.onPress());
  expect(mock_nav.navigate).toHaveBeenCalledWith('DocumentDetail', { documentId: 'b' });
  await act(() => by(r, 'Sort Scan').props.onPress());
  expect(mock_nav.navigate).toHaveBeenLastCalledWith('DocumentDetail', { documentId: 'b', sort: true });
  await act(() => by(r, 'Open Oven manual.pdf').props.onPress());
  expect(mock_openUrl).toHaveBeenCalledWith('https://signed');
});

it('searches every fact, and filters by type', async () => {
  const r = await open([
    document({ id: 'a', things: [on] }),
    document({ id: 'b', name: 'Home policy', kind: 'insurance', wholeHouse: true, endsOn: '2027-09-01', fromName: 'AMI' }),
    // The search box is there once the list is long enough to need it.
    ...[...Array(8)].map((_, i) => document({ id: `x${i}`, name: `Paper ${i}`, kind: 'manual', things: [on], fromName: 'LG' })),
  ]);
  r.getByText('Whole house, 4 Aug 2026, renews 1 Sep 2027');
  await act(() => by(r, 'Choose a type').props.onPress());
  await act(() => by(r, 'Insurance').props.onPress());
  r.getByText('Insurance');
  expect(by(r, 'Oven receipt')).toBeUndefined();
  await act(() => by(r, 'Choose a type').props.onPress());
  await act(() => by(r, 'All types').props.onPress());
  await act(() => by(r, 'Search documents').props.onChangeText('harvey'));
  expect(by(r, 'Home policy')).toBeUndefined();
  expect(by(r, 'Oven receipt')).toBeTruthy();
  await act(() => by(r, 'Search documents').props.onChangeText('boat'));
  r.getByText('Nothing found for “boat”.');
});

it('says a read that failed, rather than that there are none', async () => {
  const r = await open(new Error('offline'));
  r.getByText("Couldn't load your documents");
  expect(r.queryByText('No documents yet')).toBeNull();
});

it('opens the sheet from an empty tab', async () => {
  const r = await open();
  r.getByText('No documents yet');
  await act(() => by(r, 'Add a document').props.onPress());
  expect(by(r, 'Take a photo')).toBeTruthy();
});

it('leaves out work somebody recorded, which is on the item’s own page', async () => {
  const work = document({ id: 'w', kind: 'note', name: 'Pump replaced', things: [on], photoPaths: [], documentPaths: [] });
  const r = await open([work, document({ id: 'a', things: [on] })]);
  expect(by(r, 'Pump replaced')).toBeUndefined();
  expect(by(r, 'Oven receipt')).toBeTruthy();
});

it('with a boat chosen shows only what is for it, and leaves that out of the home', async () => {
  const boat = vehicle();
  const papers = [
    document({ id: 'a', things: [on] }), document({ id: 'b', name: 'Boat insurance', kind: 'insurance', things: [{ id: 'boat', name: 'Boat' } as any] }),
    document({ id: 'c', name: 'Scan' }),
  ];
  mock_vehicles.vehicle = boat;
  try {
    const r = await open(papers, [oven, boat]);
    expect(by(r, 'Boat insurance')).toBeTruthy();
    expect(by(r, 'Oven receipt')).toBeUndefined();
    expect(r.queryByText('To sort')).toBeNull();
    expect(r.queryByText('No details yet')).toBeNull();
    r.unmount();
  } finally { mock_vehicles.vehicle = null; }
  const home = await open(papers, [oven, boat]);
  expect(by(home, 'Boat insurance')).toBeUndefined();
  expect(by(home, 'Oven receipt')).toBeTruthy();
  home.getByText('To sort');
});

it('offers the email address only once it is switched on', async () => {
  expect(by(await open(), 'Add documents by email')).toBeUndefined();
  cleanup();
  process.env.EXPO_PUBLIC_DOCUMENT_EMAIL = 'on';
  try {
    const r = await open();
    await act(() => by(r, 'Add documents by email').props.onPress());
    r.getByText('abc@bills.snaghq.co.nz');
  } finally { delete process.env.EXPO_PUBLIC_DOCUMENT_EMAIL; }
});

it('gathers emailed papers into one row, and still finds each in a search', async () => {
  const papers = [
    document({ id: 'a', name: 'Emailed one', emailedState: 'read' }), document({ id: 'b', name: 'Emailed two', emailedState: 'reading' }),
    document({ id: 'c', name: 'Added by hand' }), ...Array.from({ length: 9 }, (_, i) => document({ id: `d${i}`, wholeHouse: true })),
  ];
  const r = await open(papers);
  r.getByText('2 from your email');
  await act(() => by(r, 'Check your papers').props.onPress());
  expect(mock_nav.navigate).toHaveBeenCalledWith('CheckPapers');
  expect(by(r, 'Emailed one')).toBeUndefined();
  expect(by(r, 'Added by hand')).toBeTruthy();
  await act(() => by(r, 'Search documents').props.onChangeText('emailed'));
  expect(by(r, 'Emailed one')).toBeTruthy();
  // The way in to more waits for the address to be switched on.
  expect(by(r, 'Find my house papers')).toBeUndefined();
});

describe('the rows about the whole house', () => {
  it('open Whole house, finishes, service dates, sharing and the account', async () => {
    const r = await open([], [item({ kind: 'tile' })]);
    for (const [label, to] of [['Whole house', ['HouseRoom', { room: null }]], ['Finishes', ['Finishes']],
      ['Service dates', ['Upkeep']], ['Share records', ['ShareRecords']], ['Account', ['Profile']]] as const) {
      await act(() => by(r, label).props.onPress());
      expect(mock_nav.navigate).toHaveBeenLastCalledWith(...to);
    }
  });

  it('offers Finishes and sharing only once there is something in them', async () => {
    const r = await open([], []);
    expect(by(r, 'Finishes')).toBeUndefined();
    expect(by(r, 'Share records')).toBeUndefined();
    expect(by(r, 'Whole house')).toBeTruthy();
  });

  it('keeps the account in reach when the documents cannot be read', async () => {
    expect(by(await open(new Error('offline')), 'Account')).toBeTruthy();
  });

  it('gives way to a search', async () => {
    const r = await open([...Array(9)].map((_, i) => document({ id: `x${i}`, name: `Paper ${i}`, things: [on] })));
    await act(() => by(r, 'Search documents').props.onChangeText('Paper 3'));
    expect(by(r, 'Whole house')).toBeUndefined();
    expect(by(r, 'Paper 3')).toBeTruthy();
  });

  it('leaves only sharing and the account with a boat chosen', async () => {
    mock_vehicles.vehicle = vehicle();
    try {
      const r = await open([], [vehicle()]);
      expect(by(r, 'Whole house')).toBeUndefined();
      expect(by(r, 'Service dates')).toBeUndefined();
      expect(by(r, 'Share records')).toBeTruthy();
      expect(by(r, 'Account')).toBeTruthy();
    } finally { mock_vehicles.vehicle = null; }
  });
});
