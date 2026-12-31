import React from 'react';
import TestRenderer from 'react-test-renderer';
import { cleanup, render, type RenderResult } from '@snag/app-core/test/render';
import UpkeepScreen from './UpkeepScreen';
import { upkeep } from '../test/upkeepFixture';

const mock_nav = { navigate: jest.fn(), addListener: () => () => {}, isFocused: () => true };
jest.mock('@react-navigation/native', () => ({ useNavigation: () => mock_nav }));
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
const mock_getSnags = jest.fn();
const mock_createSnag = jest.fn();
const mock_setSnagStatus = jest.fn();
const mock_updateSnag = jest.fn();
const mock_addComment = jest.fn();
jest.mock('@snag/app-core/lib/supabase', () => ({
  getSnags: (...a: unknown[]) => mock_getSnags(...a),
  createSnag: (...a: unknown[]) => mock_createSnag(...a),
  setSnagStatus: (...a: unknown[]) => mock_setSnagStatus(...a),
  updateSnag: (...a: unknown[]) => mock_updateSnag(...a),
  addComment: (...a: unknown[]) => mock_addComment(...a),
  createDocument: jest.fn(),
  createLocation: jest.fn(),
}));
const mock_toast = jest.fn();
jest.mock('@snag/app-core/hooks/useToast', () => ({ useToast: () => ({ showToast: mock_toast }) }));
const mock_alert = jest.fn();
jest.mock('@snag/app-core/lib/alert', () => ({ showAlert: (...a: unknown[]) => mock_alert(...a) }));
const mock_home = {
  properties: [{ id: 'p', householdId: 'h', name: 'Home' }],
  activeProperty: { id: 'p', householdId: 'h', name: 'Home' },
  locations: [{ id: 'l', propertyId: 'p', name: 'Outside', sortOrder: 0 }],
  reloadLocations: jest.fn(),
};
jest.mock('@snag/app-core/hooks/useHousehold', () => ({ useHousehold: () => mock_home }));

const by = (r: RenderResult, label: string) => r.root.findAll(
  (n) => typeof n.type !== 'string' && n.props?.accessibilityLabel === label
    && (n.props.onPress || n.props.onChangeText), { deep: true },
)[0];
const act = (fn: () => unknown) => TestRenderer.act(async () => { await fn(); });

async function open(rows: any[] | Error) {
  if (rows instanceof Error) mock_getSnags.mockRejectedValue(rows);
  else mock_getSnags.mockResolvedValue(rows);
  let r!: RenderResult;
  await act(() => { r = render(<UpkeepScreen />); });
  return r;
}

beforeEach(() => jest.clearAllMocks());
afterEach(cleanup);

it('reads only what comes round, at the home being shown', async () => {
  const r = await open([upkeep({ dueAt: new Date(Date.now() - 3 * 86_400_000).toISOString() })]);
  expect(mock_getSnags).toHaveBeenCalledWith({ propertyId: 'p', kind: 'upkeep', status: ['open', 'doing'] });
  r.getByText('Overdue');
  r.getByText('3 days overdue');
  await act(() => by(r, 'Clear the gutters').props.onPress());
  expect(mock_nav.navigate).toHaveBeenCalledWith('UpkeepDetail', { snagId: 'u1' });
});

it('is red only once it is overdue', async () => {
  const { Colors } = require('@snag/app-core/constants/theme');
  const colour = (r: RenderResult, words: string) => require('react-native').StyleSheet.flatten(r.getByText(words).props.style).color;
  const r = await open([
    upkeep({ id: 'a', dueAt: new Date(Date.now() - 3 * 86_400_000).toISOString() }),
    upkeep({ id: 'b', dueAt: new Date(Date.now() + 2 * 86_400_000).toISOString() }),
  ]);
  expect(colour(r, '3 days overdue')).toBe(Colors.danger);
  expect(colour(r, 'Due in 2 days')).toBe(Colors.due.soonFg);
  r.getByText('Due this week');
});

it('asks what was done before it marks one done, and moves it to when it comes round again', async () => {
  const r = await open([upkeep({ dueAt: new Date().toISOString() })]);
  await act(() => by(r, 'Mark Clear the gutters done').props.onPress());
  expect(mock_setSnagStatus).not.toHaveBeenCalled();
  for (const box of ['When', 'Who did it (optional)', 'Cost (optional)', 'Next due']) expect(by(r, box)).toBeTruthy();
  mock_setSnagStatus.mockResolvedValue(upkeep({ dueAt: '2099-06-01T00:00:00+12:00' }));
  mock_updateSnag.mockResolvedValue(upkeep({ dueAt: '2099-06-01T00:00:00+12:00' }));
  await act(() => by(r, 'Next due').props.onChangeText('1/6/2099'));
  await act(() => by(r, 'Save').props.onPress());
  expect(mock_setSnagStatus).toHaveBeenCalledWith('u1', 'done');
  expect(mock_toast).toHaveBeenCalledWith('Marked done. Next due 1 June 2099');
  r.getByText('Coming up');
  expect(r.queryByText('Due this week')).toBeNull();
});

it('leaves it where it was, and says why, when it is refused', async () => {
  const r = await open([upkeep({ dueAt: new Date().toISOString() })]);
  mock_setSnagStatus.mockRejectedValue(new Error('offline'));
  await act(() => by(r, 'Mark Clear the gutters done').props.onPress());
  await act(() => by(r, 'Save').props.onPress());
  r.getByText('offline');
  r.getByText('Due this week');
});

it('asks an undated one for its date instead', async () => {
  const r = await open([upkeep({ dueAt: null })]);
  expect(by(r, 'Mark Clear the gutters done')).toBeUndefined();
  await act(() => by(r, 'Set date for Clear the gutters').props.onPress());
  mock_updateSnag.mockResolvedValue(upkeep({ dueAt: '2099-06-01T00:00:00+12:00', status: 'doing' }));
  mock_setSnagStatus.mockResolvedValue(upkeep({ dueAt: '2099-06-01T00:00:00+12:00' }));
  await act(() => by(r, 'Next due').props.onChangeText('1/6/2099'));
  await act(() => by(r, 'Save').props.onPress());
  expect(mock_updateSnag).toHaveBeenCalledWith('u1', { dueAt: expect.any(String) });
  expect(mock_setSnagStatus).toHaveBeenCalledWith('u1', 'open');
});

it('says a read that failed, rather than that there is nothing', async () => {
  const r = await open(new Error('offline'));
  r.getByText("Couldn't load the service dates");
  expect(r.queryByText('No service dates yet')).toBeNull();
});

describe('adding one', () => {
  async function sheet() {
    const r = await open([]);
    r.getByText('No service dates yet');
    await act(() => by(r, 'Add a service date').props.onPress());
    return r;
  }

  it('is one write carrying its date and its repeat, a round from today', async () => {
    const r = await sheet();
    mock_createSnag.mockResolvedValue(upkeep());
    await act(() => by(r, 'What needs doing?').props.onChangeText('Smoke alarm batteries'));
    await act(() => by(r, 'Save').props.onPress());
    expect(mock_createSnag).toHaveBeenCalledTimes(1);
    const sent = mock_createSnag.mock.calls[0][0];
    expect(sent).toMatchObject({ propertyId: 'p', description: 'Smoke alarm batteries', room: null, repeatDays: 180 });
    const days = Math.round((new Date(sent.dueAt).getTime() - Date.now()) / 86_400_000);
    expect(days).toBeGreaterThanOrEqual(179);
    expect(days).toBeLessThanOrEqual(180);
  });

  it('writes nothing without words, and says what it wants', async () => {
    const r = await sheet();
    await act(() => by(r, 'Save').props.onPress());
    expect(mock_createSnag).not.toHaveBeenCalled();
    r.getByText('Enter what needs doing.');
  });

  it('stays open with the reason when it is refused', async () => {
    const r = await sheet();
    mock_createSnag.mockRejectedValue(new Error('That place has gone'));
    await act(() => by(r, 'What needs doing?').props.onChangeText('Gutters'));
    await act(() => by(r, 'Save').props.onPress());
    r.getByText('That place has gone');
    expect(by(r, 'What needs doing?').props.value).toBe('Gutters');
  });
});
