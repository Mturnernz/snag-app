import React from 'react';
import TestRenderer from 'react-test-renderer';
import { cleanup, render, type RenderResult } from '@snag/app-core/test/render';
import { document, item } from '../test/documentFixture';
import ShareRecordsScreen from './ShareRecordsScreen';

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
const mock_nav = { navigate: jest.fn(), goBack: jest.fn(), addListener: () => () => {}, isFocused: () => true };
jest.mock('@react-navigation/native', () => ({ useNavigation: () => mock_nav }));
const mock_getThings = jest.fn();
const mock_getDocuments = jest.fn();
jest.mock('@snag/app-core/lib/supabase', () => ({
  getThings: (...a: unknown[]) => mock_getThings(...a),
  getDocuments: (...a: unknown[]) => mock_getDocuments(...a),
  getSnags: (...a: unknown[]) => mock_getSnags(...a),
  getFileUrls: jest.fn().mockResolvedValue({}),
}));
const mock_render = jest.fn((..._a: unknown[]) => new Uint8Array([1]));
jest.mock('@snag/app-core/lib/exportFile', () => ({
  renderPdf: (...a: unknown[]) => mock_render(...a), loadExportImages: async () => [], writeExport: jest.fn(),
}));
const mock_share = jest.fn().mockResolvedValue('shared');
jest.mock('@snag/app-core/lib/share', () => ({
  canShareFiles: () => true, shareFile: (...a: unknown[]) => mock_share(...a),
}));
jest.mock('@snag/app-core/hooks/useToast', () => ({ useToast: () => ({ showToast: jest.fn() }) }));
const mock_attach = jest.fn(async (bytes: Uint8Array, ..._a: unknown[]) => ({ bytes, missed: [] as string[] }));
jest.mock('../lib/attachPapers', () => ({ attachPapers: (...a: unknown[]) => (mock_attach as any)(...a) }));
const mock_vehicles: any = { vehicles: [], vehicle: null, show: jest.fn(), reload: jest.fn() };
jest.mock('../hooks/useVehicles', () => ({ useVehicles: () => mock_vehicles }));
const mock_getSnags = jest.fn();
const mock_place = { id: 'p', householdId: 'h', name: 'Home' };
const mock_home = { household: { id: 'h', name: 'Home' }, activeProperty: mock_place, properties: [mock_place], locations: [] };
jest.mock('@snag/app-core/hooks/useHousehold', () => ({ useHousehold: () => mock_home }));

const by = (r: RenderResult, label: string) => r.root.findAll((n) => typeof n.type !== 'string'
  && n.props?.accessibilityLabel === label && n.props.onPress, { deep: true })[0];
const act = (fn: () => unknown) => TestRenderer.act(async () => { await fn(); });
const later = () => act(async () => { jest.advanceTimersByTime(600); });

beforeEach(() => { jest.clearAllMocks(); mock_vehicles.vehicle = null; mock_getSnags.mockResolvedValue([]); jest.useFakeTimers(); });
afterEach(() => { cleanup(); jest.useRealTimers(); });

it('sends only what was chosen, each row with its own documents and work', async () => {
  const on = (id: string) => [{ id, name: id }] as any;
  mock_getThings.mockResolvedValue([
    item(), item({ id: 'w', name: 'Washer', model: 'WM1', room: 'Laundry' }), item({ id: 'a', name: 'Air con', model: 'AC1' }),
    item({ id: 's', kind: 'fabric', name: 'Water', spec: { role: 'shutoff', where: 'Gate' } }),
  ]);
  mock_getDocuments.mockResolvedValue([
    document({ things: on('oven') }), document({ id: 'd2', name: 'Air con manual', things: on('a') }),
    document({ id: 'd3', name: 'Washer invoice', things: on('w') }),
    document({ id: 'n', kind: 'note', name: 'Pump replaced', dated: '2026-03-12', fromName: null, photoPaths: [], things: on('a') }),
  ]);
  let r!: RenderResult;
  await act(() => { r = render(<ShareRecordsScreen />); });
  // A shut-off goes with Whole house, not in the list of items.
  expect(by(r, 'Water')).toBeUndefined();
  r.getByText('Nothing chosen');
  await act(() => by(r, 'Oven').props.onPress());
  await act(() => by(r, 'Air con').props.onPress());
  await later();

  const table = mock_render.mock.calls.at(-1)![0] as { rows: string[][] };
  expect(table.rows).toHaveLength(2);
  const row = (words: string) => table.rows.map((cells) => cells.join('|')).find((line) => line.includes(words))!;
  expect(row('SF6400')).toContain('Oven receipt');
  expect(row('SF6400')).not.toContain('Air con manual');
  expect(row('AC1')).toContain('Air con manual');
  expect(row('AC1')).toContain('Pump replaced, 12 March 2026');
  expect(table.rows.join()).not.toContain('Washer');

  // The two chosen items' papers, and never the washer's or the note that has no pages.
  const names = () => (mock_attach.mock.calls.at(-1)![1] as { name: string }[]).map((p) => p.name);
  expect(names()).toEqual(['Oven receipt', 'Air con manual']);
  await act(() => by(r, 'Attach the documents').props.onPress());
  await later();
  expect(names()).toEqual([]);

  await act(() => by(r, 'Share').props.onPress());
  expect(mock_share).toHaveBeenCalledTimes(1);
});

it('leaves private documents out, file and name, until they are asked for', async () => {
  mock_getThings.mockResolvedValue([item()]);
  mock_getDocuments.mockResolvedValue([
    document({ id: 'l', name: 'LIM report', kind: 'council', wholeHouse: true }),
    document({ id: 's', name: 'Settlement statement', kind: 'ownership', wholeHouse: true, private: true }),
  ]);
  let r!: RenderResult;
  await act(() => { r = render(<ShareRecordsScreen />); });
  expect(by(r, 'Include private documents')).toBeUndefined();
  await act(() => by(r, 'Choose everything').props.onPress());
  await later();
  const sent = () => ({
    files: (mock_attach.mock.calls.at(-1)![1] as { name: string }[]).map((p) => p.name),
    words: (mock_render.mock.calls.at(-1)![0] as { rows: string[][] }).rows.join(),
  });
  expect(sent().files).toEqual(['LIM report']);
  expect(sent().words).not.toContain('Settlement');
  r.getByText('1 left out');
  await act(() => by(r, 'Include private documents').props.onPress());
  await later();
  expect(sent().files).toEqual(['LIM report', 'Settlement statement']);
  expect(sent().words).toContain('Settlement statement');
});

it('names a document that could not be attached', async () => {
  mock_getThings.mockResolvedValue([item()]);
  mock_getDocuments.mockResolvedValue([document({ things: [{ id: 'oven', name: 'Oven' }] as any })]);
  mock_attach.mockResolvedValueOnce({ bytes: new Uint8Array([1]), missed: ['Oven receipt'] });
  let r!: RenderResult;
  await act(() => { r = render(<ShareRecordsScreen />); });
  await act(() => by(r, 'Oven').props.onPress());
  await later();
  r.getByText('Not attached, because the file could not be opened: Oven receipt.');
});

it('for a boat, chooses between the parts of its page', async () => {
  const boat = item({ id: 'b', kind: 'fabric', name: 'Boat', make: null, model: null, room: null, serial: 'NZ1', spec: { role: 'vehicle', type: 'boat' }, createdAt: '1' } as any);
  mock_vehicles.vehicle = boat;
  mock_getThings.mockResolvedValue([item(), boat]);
  mock_getDocuments.mockResolvedValue([
    document({ name: 'Prop receipt', things: [{ id: 'b', name: 'Boat' }] as any }),
    document({ id: 'o', things: [{ id: 'oven', name: 'Oven' }] as any }),
  ]);
  let r!: RenderResult;
  await act(() => { r = render(<ShareRecordsScreen />); });
  expect(by(r, 'Oven')).toBeUndefined();
  // Nothing is offered that holds nothing.
  expect(by(r, 'Facts')).toBeUndefined();
  await act(() => by(r, 'Work done').props.onPress());
  await later();
  const table = () => (mock_render.mock.calls.at(-1)![0] as { rows: string[][] }).rows.join('\n');
  expect(table()).toContain('Prop receipt');
  expect(table()).toContain('Recorded so far');
  expect(table()).not.toContain('NZ1');
  expect((mock_attach.mock.calls.at(-1)![1] as unknown[])).toEqual([]);
  await act(() => by(r, 'Documents').props.onPress());
  await later();
  expect((mock_attach.mock.calls.at(-1)![1] as { name: string }[]).map((p) => p.name)).toEqual(['Prop receipt']);
});

it('offers a room its own documents, once for a paper about two rooms', async () => {
  const bath = { id: 'l1', name: 'Bathroom' };
  const laundry = { id: 'l2', name: 'Laundry' };
  mock_getThings.mockResolvedValue([item()]);
  mock_getDocuments.mockResolvedValue([
    document({ id: 'w', name: 'Waterproofing', rooms: [bath, laundry] }),
    document({ id: 'q', name: 'Tiler invoice', rooms: [bath], private: true }),
  ]);
  let r!: RenderResult;
  await act(() => { r = render(<ShareRecordsScreen />); });
  await act(() => by(r, 'Bathroom documents').props.onPress());
  await act(() => by(r, 'Laundry documents').props.onPress());
  await later();
  const names = () => (mock_attach.mock.calls.at(-1)![1] as { name: string }[]).map((p) => p.name);
  expect(names()).toEqual(['Waterproofing']);
  const table = mock_render.mock.calls.at(-1)![0] as { rows: string[][] };
  expect(table.rows.map((row) => row.slice(0, 3))).toEqual([['Bathroom, Laundry', 'Document', 'Waterproofing']]);
  await act(() => by(r, 'Include private documents').props.onPress());
  await later();
  expect(names()).toEqual(['Waterproofing', 'Tiler invoice']);
});
