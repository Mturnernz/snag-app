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
  getRenovationPapers: async () => mock_papers,
}));
jest.mock('@snag/app-core/hooks/useToast', () => ({ useToast: () => ({ showToast: jest.fn() }) }));
let mock_papers: any[] = [];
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

it('is one list by month, newest first, with the undated last and the files already on items after', async () => {
  const r = await open([
    document({ id: 'a', things: [on], dated: '2026-08-31' }), document({ id: 'c', name: 'Policy', kind: 'insurance', wholeHouse: true, dated: '2026-08-01' }),
    document({ id: 'd', name: 'Old plan', kind: 'plan', wholeHouse: true, dated: '2019-01-01' }), document({ id: 'b', name: 'Scan', kind: 'other', dated: null }),
  ], [oven]);
  r.getByText('All documents');
  r.getByText('5 documents');
  const heads = r.root.findAll((n) => typeof n.type !== 'string' && n.props?.accessibilityRole === 'header'
    && typeof n.props.children === 'string').map((n) => n.props.children);
  expect([...new Set(heads)]).toEqual(['All documents', 'August 2026', 'January 2019', 'No date', 'No details yet']);
  r.getByText('Receipt or invoice, 31 Aug 2026');
  expect(r.queryByText('To sort')).toBeNull();
  await act(() => by(r, 'Scan').props.onPress());
  expect(mock_nav.navigate).toHaveBeenCalledWith('DocumentDetail', { documentId: 'b' });
  await act(() => by(r, 'Sort Scan').props.onPress());
  expect(mock_nav.navigate).toHaveBeenLastCalledWith('DocumentDetail', { documentId: 'b', sort: true });
  await act(() => by(r, 'Open Oven manual.pdf').props.onPress());
  expect(mock_openUrl).toHaveBeenCalledWith('https://signed');
});

it('says what each is for in a pill, the item before its room, and nothing for the whole house', async () => {
  const kitchen = { id: 'k', name: 'Kitchen' } as any;
  const r = await open([
    document({ id: 'a', things: [on], rooms: [kitchen] }), document({ id: 'b', name: 'Tiler invoice', rooms: [kitchen] }),
    document({ id: 'c', name: 'Policy', wholeHouse: true }),
  ]);
  r.getByText('Oven');
  r.getByText('+1');
  r.getByText('Kitchen');
  expect(by(r, 'Oven receipt, for Kitchen and Oven')).toBeTruthy();
  expect(by(r, 'Policy')).toBeTruthy();
  expect(r.queryByText('Whole house')).toBeNull();
  expect(by(r, 'Sort Policy')).toBeUndefined();
});

it('searches every fact, and filters by type', async () => {
  const r = await open([
    document({ id: 'a', things: [on] }),
    document({ id: 'b', name: 'Home policy', kind: 'insurance', wholeHouse: true, endsOn: '2027-09-01', fromName: 'AMI' }),
    // The search box is there once the list is long enough to need it.
    ...[...Array(8)].map((_, i) => document({ id: `x${i}`, name: `Paper ${i}`, kind: 'manual', things: [on], fromName: 'LG' })),
  ]);
  r.getByText('Insurance, 4 Aug 2026, renews 1 Sep 2027');
  await act(() => by(r, 'Choose a type').props.onPress());
  await act(() => by(r, 'Insurance').props.onPress());
  r.getByText('Insurance');
  expect(by(r, 'Oven receipt, for Oven')).toBeUndefined();
  await act(() => by(r, 'Choose a type').props.onPress());
  await act(() => by(r, 'All types').props.onPress());
  await act(() => by(r, 'Search documents').props.onChangeText('harvey'));
  expect(by(r, 'Home policy')).toBeUndefined();
  expect(by(r, 'Oven receipt, for Oven')).toBeTruthy();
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
  await act(() => by(r, 'Add').props.onPress());
  await act(() => by(r, 'A document').props.onPress());
  expect(by(r, 'Take a photo')).toBeTruthy();
});

it('leaves out work somebody recorded, which is on the item’s own page', async () => {
  const work = document({ id: 'w', kind: 'note', name: 'Pump replaced', things: [on], photoPaths: [], documentPaths: [] });
  const r = await open([work, document({ id: 'a', things: [on] })]);
  expect(by(r, 'Pump replaced')).toBeUndefined();
  expect(by(r, 'Oven receipt, for Oven')).toBeTruthy();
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
    expect(by(r, 'Oven receipt, for Oven')).toBeUndefined();
    expect(r.queryByText('Boat')).toBeNull();
    expect(r.queryByText('No details yet')).toBeNull();
    r.unmount();
  } finally { mock_vehicles.vehicle = null; }
  const home = await open(papers, [oven, boat]);
  expect(by(home, 'Boat insurance')).toBeUndefined();
  expect(by(home, 'Oven receipt, for Oven')).toBeTruthy();
  expect(by(home, 'Sort Scan')).toBeTruthy();
});

it('has one row about email, only once it is switched on', async () => {
  expect(by(await open(), 'Papers from your email')).toBeUndefined();
  cleanup();
  process.env.EXPO_PUBLIC_DOCUMENT_EMAIL = 'on';
  try {
    const r = await open();
    await act(() => by(r, 'Papers from your email').props.onPress());
    expect(mock_nav.navigate).toHaveBeenLastCalledWith('FindPapers');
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
  expect(by(r, 'Papers from your email')).toBeUndefined();
});

describe('what is not a document', () => {
  it('is on Records now, so the page opens on the documents', async () => {
    const r = await open([], [item({ kind: 'tile' })]);
    for (const label of ['Whole house', 'Finishes', 'Service dates', 'Account']) expect(by(r, label)).toBeUndefined();
  });

  it('offers no sharing of the records', async () => {
    expect(by(await open([], [item()]), 'Share records')).toBeUndefined();
  });
});

it('lists a renovation\'s own papers with the rest, by date', async () => {
  const paper = (over: any) => ({ path: 'h/docs/1-1-inv.pdf', name: 'inv.pdf', detail: 'Invoice from ReliaBuilder',
    dated: '2026-08-20', projectId: 'r1', projectName: 'Downstairs', ...over });
  mock_papers = [paper({}), paper({ path: 'h/docs/1-2-old.pdf', name: 'old.pdf', dated: null, detail: 'Document' })];
  mock_getDocuments.mockResolvedValue([document({ wholeHouse: true })]);
  mock_getThings.mockResolvedValue([]);
  let r!: RenderResult;
  await TestRenderer.act(async () => { r = render(<DocumentsScreen />); });
  r.getByText('3 documents');
  const named = r.getAllByType('Text').map((n) => n.props.children).filter((w) => ['inv.pdf', 'Oven receipt', 'old.pdf'].includes(w));
  expect(named).toEqual(['inv.pdf', 'Oven receipt', 'old.pdf']);
  mock_papers = [];
});
