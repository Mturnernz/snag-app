import React from 'react';
import TestRenderer from 'react-test-renderer';
import { cleanup, render, type RenderResult } from '@snag/app-core/test/render';
import UpkeepDetailScreen from './UpkeepDetailScreen';
import { upkeep } from '../test/upkeepFixture';

const mock_nav = {
  navigate: jest.fn(), goBack: jest.fn(), addListener: () => () => {}, isFocused: () => true,
};
jest.mock('@react-navigation/native', () => ({
  useNavigation: () => mock_nav, useRoute: () => ({ params: { snagId: 'u1' } }),
}));
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
const mock_getSnag = jest.fn();
const mock_updateSnag = jest.fn();
const mock_setSnagStatus = jest.fn();
jest.mock('@snag/app-core/lib/supabase', () => ({
  getSnag: (...a: unknown[]) => mock_getSnag(...a),
  updateSnag: (...a: unknown[]) => mock_updateSnag(...a),
  setSnagStatus: (...a: unknown[]) => mock_setSnagStatus(...a),
  addComment: jest.fn(),
  createDocument: jest.fn(),
  getComments: jest.fn().mockResolvedValue([]),
  getFileUrls: jest.fn().mockResolvedValue({}),
  getThings: jest.fn().mockResolvedValue([]),
}));
const mock_toast = jest.fn();
jest.mock('@snag/app-core/hooks/useToast', () => ({
  useToast: () => ({ showToast: mock_toast }), TOAST_ACTION_MS: 8000,
}));
jest.mock('@snag/app-core/lib/alert', () => ({ showAlert: jest.fn() }));
const mock_openUrl = jest.fn();
jest.mock('@snag/app-core/lib/openUrl', () => ({ openUrl: (...a: unknown[]) => mock_openUrl(...a) }));
const mock_home = { profile: { id: 'me' }, locations: [], reloadLocations: jest.fn(), activeProperty: null };
jest.mock('@snag/app-core/hooks/useHousehold', () => ({ useHousehold: () => mock_home }));

const by = (r: RenderResult, label: string) => r.root.findAll(
  (n) => typeof n.type !== 'string' && n.props?.accessibilityLabel === label && n.props.onPress, { deep: true },
)[0];
const act = (fn: () => unknown) => TestRenderer.act(async () => { await fn(); });
async function open(over: Partial<any> = {}) {
  mock_getSnag.mockResolvedValue(upkeep(over));
  let r!: RenderResult;
  await act(() => { r = render(<UpkeepDetailScreen />); });
  return r;
}

// Only the date is held still: a year is said only when it is not this one.
beforeEach(() => {
  jest.clearAllMocks();
  jest.useFakeTimers({
    now: new Date('2026-12-01T12:00:00+13:00'),
    doNotFake: ['nextTick', 'setImmediate', 'clearImmediate', 'setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'queueMicrotask'],
  });
});
afterEach(() => {
  cleanup();
  jest.useRealTimers();
});

it('says how often and when, and offers no shopping list', async () => {
  const r = await open({ dueAt: '2026-11-08T00:00:00+13:00' });
  r.getByText('Every 6 months');
  expect(r.getAllByText('8 Nov 2026')).not.toHaveLength(0);
  expect(r.queryByText('Items and shopping')).toBeNull();
});

it('marks it done, and says when it comes round again', async () => {
  const r = await open();
  mock_setSnagStatus.mockResolvedValue(upkeep({ dueAt: '2027-06-01T00:00:00+12:00' }));
  await act(() => by(r, 'Mark done').props.onPress());
  expect(mock_setSnagStatus).not.toHaveBeenCalled();
  mock_updateSnag.mockResolvedValue(upkeep({ dueAt: '2027-06-01T00:00:00+12:00' }));
  await act(() => by(r, 'Save').props.onPress());
  expect(mock_setSnagStatus).toHaveBeenCalledWith('u1', 'done');
  expect(mock_toast).toHaveBeenCalledWith('Marked done. Next due 1 June 2027');
});

it('offers to set a date while there is none', async () => {
  const r = await open({ dueAt: null });
  expect(r.getAllByText('No date yet')).not.toHaveLength(0);
  expect(by(r, 'Mark done')).toBeUndefined();
  expect(by(r, 'Set date')).toBeTruthy();
});

it('changes how often without starting the job, leaving its date alone', async () => {
  const r = await open();
  await act(() => by(r, 'How often: every 6 months').props.onPress());
  // Stopping is a decision of its own here, so the sheet does not offer it.
  expect(r.queryByText('Never')).toBeNull();
  mock_updateSnag.mockResolvedValue(upkeep({ repeatDays: 365, status: 'doing' }));
  mock_setSnagStatus.mockResolvedValue(upkeep({ repeatDays: 365 }));
  await act(() => by(r, 'Yearly').props.onPress());
  expect(mock_updateSnag).toHaveBeenCalledWith('u1', { repeatDays: 365, dueAt: '2026-12-01T00:00:00.000Z' });
  expect(mock_setSnagStatus).toHaveBeenCalledWith('u1', 'open');
});

it('stops by clearing the repeat first, then finishing, once it has asked', async () => {
  const r = await open();
  await act(() => by(r, 'More').props.onPress());
  await act(() => by(r, 'Stop doing this').props.onPress());
  expect(mock_updateSnag).not.toHaveBeenCalled();
  const order: string[] = [];
  mock_updateSnag.mockImplementation(async () => { order.push('repeat'); return upkeep(); });
  mock_setSnagStatus.mockImplementation(async () => { order.push('done'); return upkeep({ status: 'done' }); });
  await act(() => r.root.findAll((n) => n.props?.title === 'Stop doing this?' && n.props.onConfirm)[0].props.onConfirm());
  expect(order).toEqual(['repeat', 'done']);
  expect(mock_updateSnag).toHaveBeenCalledWith('u1', { repeatDays: null, dueAt: null });
  expect(mock_nav.goBack).toHaveBeenCalled();
});

it('sends a one-off job to the app it lives in', async () => {
  const r = await open({ kind: 'issue', repeatDays: null });
  r.getByText('This is in Snag');
  await act(() => r.root.findAll((n) => n.props?.onAction)[0].props.onAction());
  expect(mock_openUrl).toHaveBeenCalledWith('https://app.snaghq.co.nz/snags/u1');
});
