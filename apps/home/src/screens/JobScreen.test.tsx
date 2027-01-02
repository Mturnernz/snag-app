import React from 'react';
import TestRenderer from 'react-test-renderer';
import { cleanup, render, type RenderResult } from '@snag/app-core/test/render';
import { item } from '../test/documentFixture';
import { about, job } from '../test/jobFixture';
import JobScreen from './JobScreen';

const mock_leaving: Record<string, () => void> = {};
const mock_nav = {
  navigate: jest.fn(), replace: jest.fn(), goBack: jest.fn(), isFocused: () => true,
  addListener: (event: string, fn: () => void) => { mock_leaving[event] = fn; return () => {}; },
};
jest.mock('@react-navigation/native', () => ({ useNavigation: () => mock_nav, useRoute: () => ({ params: { snagId: 'j1' } }) }));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));
const mock = {
  getSnag: jest.fn(), getThings: jest.fn(), setSnagThings: jest.fn(), updateSnag: jest.fn(), setPartBought: jest.fn(),
  setSnagStatus: jest.fn(), createDocument: jest.fn(), deleteSnag: jest.fn(), deleteStoredFiles: jest.fn(), getFileUrls: async () => ({}),
};
jest.mock('@snag/app-core/lib/supabase', () => new Proxy({ __esModule: true } as any, {
  get: (had, name: string) => (name in had || name === 'then' ? had[name] : (...a: unknown[]) => (mock as any)[name]?.(...a) ?? Promise.resolve([])),
}));
const mock_toast = jest.fn();
jest.mock('@snag/app-core/hooks/useToast', () => ({ useToast: () => ({ showToast: mock_toast }), TOAST_ACTION_MS: 8000 }));
const mock_alert = jest.fn();
jest.mock('@snag/app-core/lib/alert', () => ({ showAlert: (...a: unknown[]) => mock_alert(...a) }));
const mock_home = { profile: { id: 'me' }, locations: [], reloadLocations: jest.fn(), activeProperty: null };
jest.mock('@snag/app-core/hooks/useHousehold', () => ({ useHousehold: () => mock_home }));

const by = (r: RenderResult, label: string) => r.root.findAll(
  (n) => typeof n.type !== 'string' && n.props?.accessibilityLabel === label && (n.props.onPress || n.props.onChangeText), { deep: true },
)[0];
const act = (fn: () => unknown) => TestRenderer.act(async () => { await fn(); });
const press = (r: RenderResult, label: string) => act(() => by(r, label).props.onPress());
async function open(over: object = {}) {
  mock.getSnag.mockResolvedValue(job({ room: 'Kitchen', ...over }));
  let r!: RenderResult;
  await act(() => { r = render(<JobScreen />); });
  return r;
}
beforeEach(() => {
  jest.clearAllMocks();
  mock.getThings.mockResolvedValue([item(), item({ id: 'wash', name: 'Washing machine', room: 'Laundry' })]);
  mock.updateSnag.mockImplementation(async (_id: string, update: object) => job({ room: 'Kitchen', ...update }));
  mock.setSnagStatus.mockImplementation(async (_id: string, status: string) => job({ status }));
});
afterEach(cleanup);

it('offers what is recorded in its room, and links one in a press', async () => {
  const r = await open();
  r.getByText('Is it about one of these?');
  expect(by(r, 'Washing machine')).toBeUndefined();
  mock.getSnag.mockResolvedValue(job({ room: 'Kitchen', linkedThings: [about('oven', 'Oven')] }));
  await press(r, 'Oven');
  expect(mock.setSnagThings).toHaveBeenCalledWith('j1', ['oven']);
  r.getByText('About');
  await press(r, 'Oven');
  expect(mock_nav.navigate).toHaveBeenLastCalledWith('ThingDetail', { thingId: 'oven' });
  await press(r, 'Open Kitchen');
  expect(mock_nav.navigate).toHaveBeenLastCalledWith('HouseRoom', { room: 'Kitchen' });
});

it('adds what to buy once on Return and the blur after it, and what is still in the box on the way out', async () => {
  const r = await open();
  const box = () => by(r, 'Something to buy').props;
  await act(() => box().onChangeText('Washer'));
  await act(() => { const now = box(); now.onSubmitEditing(); now.onBlur(); });
  expect(mock.updateSnag.mock.calls).toEqual([['j1', { parts: ['Washer'] }]]);
  await act(() => box().onChangeText('Tape'));
  await act(() => mock_leaving.beforeRemove());
  expect(mock.updateSnag).toHaveBeenLastCalledWith('j1', { parts: ['Washer', 'Tape'] });
});

it('ticks a part off, and back when that was refused', async () => {
  const r = await open({ parts: ['Washer'] });
  mock.setPartBought.mockRejectedValue(new Error('offline'));
  await press(r, 'Washer');
  expect(mock.setPartBought).toHaveBeenCalledWith('j1', 'Washer', true);
  expect(by(r, 'Washer').props.accessibilityState).toEqual({ checked: false });
  expect(mock_alert).toHaveBeenCalled();
});

it('is marked done with who and what it cost, kept with its item, and closes with a way back', async () => {
  mock.createDocument.mockResolvedValue('d9');
  const r = await open({ linkedThings: [about('oven', 'Oven')] });
  await press(r, 'Mark done');
  expect(r.queryByText('Next due')).toBeNull();
  await act(() => by(r, 'Cost (optional)').props.onChangeText('140'));
  await press(r, 'Save');
  expect(mock.createDocument).toHaveBeenCalledWith(expect.objectContaining({ amount: 140, thingIds: ['oven'] }));
  expect(mock_toast).toHaveBeenCalledWith('Marked done', expect.objectContaining({ label: 'Undo' }));
  expect(mock_nav.goBack).toHaveBeenCalled();
});

it('opens a finished one again, and asks nothing about it', async () => {
  const r = await open({ status: 'done', doneAt: '2026-11-08T00:00:00Z' });
  expect(by(r, 'Mark done')).toBeUndefined();
  expect(r.queryByText('Is it about one of these?')).toBeNull();
  await press(r, 'Open it again');
  expect(mock.setSnagStatus).toHaveBeenCalledWith('j1', 'open');
});

it('hands a service date to its own page', async () => {
  await open({ kind: 'upkeep' });
  expect(mock_nav.replace).toHaveBeenCalledWith('UpkeepDetail', { snagId: 'j1' });
});

it('asks before it deletes, and says why it could not load', async () => {
  const r = await open();
  await press(r, 'Change this job');
  await press(r, 'Delete this job');
  expect(mock.deleteSnag).not.toHaveBeenCalled();
  await press(r, 'Delete');
  expect(mock.deleteSnag).toHaveBeenCalledWith('j1');
  cleanup();
  mock.getSnag.mockRejectedValue(new Error('It may have been deleted.'));
  let bad!: RenderResult;
  await act(() => { bad = render(<JobScreen />); });
  bad.getByText('It may have been deleted.');
});
