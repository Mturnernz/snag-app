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
jest.mock('@snag/app-core/lib/supabase', () => ({
  getSnags: (...a: unknown[]) => mock_getSnags(...a),
  createSnag: (...a: unknown[]) => mock_createSnag(...a),
  setSnagStatus: (...a: unknown[]) => mock_setSnagStatus(...a),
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
  r.getByText('Due now');
  r.getByText('1 due now');
  r.getByText('3 days overdue · Outside · every 6 months');
  await act(() => by(r, 'Clear the gutters').props.onPress());
  expect(mock_nav.navigate).toHaveBeenCalledWith('UpkeepDetail', { snagId: 'u1' });
});

it('opens the calendar of it', async () => {
  const r = await open([]);
  await act(() => by(r, 'Schedule').props.onPress());
  expect(mock_nav.navigate).toHaveBeenCalledWith('Schedule');
});

it('ticks one off, and moves it to when it comes round again', async () => {
  const r = await open([upkeep({ dueAt: new Date().toISOString() })]);
  mock_setSnagStatus.mockResolvedValue(upkeep({ dueAt: '2099-06-01T00:00:00.000Z' }));
  await act(() => by(r, 'Mark Clear the gutters done').props.onPress());
  expect(mock_setSnagStatus).toHaveBeenCalledWith('u1', 'done');
  expect(mock_toast).toHaveBeenCalledWith('Done — next due 01/06/2099');
  r.getByText('Coming up');
  expect(r.queryByText('Due now')).toBeNull();
});

it('leaves it where it was when the tick is refused', async () => {
  const r = await open([upkeep({ dueAt: new Date().toISOString() })]);
  mock_setSnagStatus.mockRejectedValue(new Error('offline'));
  await act(() => by(r, 'Mark Clear the gutters done').props.onPress());
  expect(mock_alert).toHaveBeenCalledWith("Couldn't mark that done", 'offline');
  r.getByText('Due now');
});

it('says a read that failed, rather than that there is nothing', async () => {
  const r = await open(new Error('offline'));
  r.getByText("Couldn't load your upkeep");
  expect(r.queryByText('Nothing comes round yet')).toBeNull();
});

describe('adding one', () => {
  async function sheet() {
    const r = await open([]);
    r.getByText('Nothing comes round yet');
    await act(() => by(r, 'Add upkeep').props.onPress());
    return r;
  }

  it('is one write carrying its date and its repeat, a round from today', async () => {
    const r = await sheet();
    mock_createSnag.mockResolvedValue(upkeep());
    await act(() => by(r, 'What comes round?').props.onChangeText('Smoke alarm batteries'));
    await act(() => by(r, 'Add it').props.onPress());
    expect(mock_createSnag).toHaveBeenCalledTimes(1);
    const sent = mock_createSnag.mock.calls[0][0];
    expect(sent).toMatchObject({ propertyId: 'p', description: 'Smoke alarm batteries', room: null, repeatDays: 180 });
    const days = Math.round((new Date(sent.dueAt).getTime() - Date.now()) / 86_400_000);
    expect(days).toBeGreaterThanOrEqual(179);
    expect(days).toBeLessThanOrEqual(180);
  });

  it('writes nothing without words, and says what it wants', async () => {
    const r = await sheet();
    await act(() => by(r, 'Add it').props.onPress());
    expect(mock_createSnag).not.toHaveBeenCalled();
    r.getByText('Say what comes round');
  });

  it('stays open with the reason when it is refused', async () => {
    const r = await sheet();
    mock_createSnag.mockRejectedValue(new Error('That place has gone'));
    await act(() => by(r, 'What comes round?').props.onChangeText('Gutters'));
    await act(() => by(r, 'Add it').props.onPress());
    r.getByText('That place has gone');
    expect(by(r, 'What comes round?').props.value).toBe('Gutters');
  });
});
