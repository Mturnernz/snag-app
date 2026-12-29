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
const mock_place = { id: 'p', householdId: 'h', name: 'Home' };
const mock_home = { household: { id: 'h', name: 'Home' }, activeProperty: mock_place, properties: [mock_place], locations: [] };
jest.mock('@snag/app-core/hooks/useHousehold', () => ({ useHousehold: () => mock_home }));

const by = (r: RenderResult, label: string) => r.root.findAll((n) => typeof n.type !== 'string'
  && n.props?.accessibilityLabel === label && n.props.onPress, { deep: true })[0];
const act = (fn: () => unknown) => TestRenderer.act(async () => { await fn(); });
const later = () => act(async () => { jest.advanceTimersByTime(600); });

beforeEach(() => { jest.clearAllMocks(); jest.useFakeTimers(); });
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

  await act(() => by(r, 'Share').props.onPress());
  expect(mock_share).toHaveBeenCalledTimes(1);
});
