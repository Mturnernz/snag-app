import React from 'react';
import TestRenderer from 'react-test-renderer';
import { cleanup, render, type RenderResult } from '@snag/app-core/test/render';
import { item } from '../test/documentFixture';
import ShutOffsSheet from './ShutOffsSheet';

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
const mock_getThings = jest.fn();
const mock_createThing = jest.fn();
const mock_getAbsentThings = jest.fn();
const mock_markThingAbsent = jest.fn();
jest.mock('@snag/app-core/lib/supabase', () => ({
  getThings: (...a: unknown[]) => mock_getThings(...a),
  createThing: (...a: unknown[]) => mock_createThing(...a),
  updateThing: jest.fn(),
  getAbsentThings: (...a: unknown[]) => mock_getAbsentThings(...a),
  markThingAbsent: (...a: unknown[]) => mock_markThingAbsent(...a),
}));
jest.mock('@snag/app-core/hooks/useToast', () => ({ useToast: () => ({ showToast: jest.fn() }) }));
const mock_place = { id: 'p', householdId: 'h', name: 'Home' };
jest.mock('@snag/app-core/hooks/useHousehold', () => ({
  useHousehold: () => ({ activeProperty: mock_place, properties: [mock_place] }),
}));

const by = (r: RenderResult, label: string) => r.root.findAll((n) => typeof n.type !== 'string'
  && n.props?.accessibilityLabel === label && (n.props.onPress || n.props.onChangeText), { deep: true })[0];
const act = (fn: () => unknown) => TestRenderer.act(async () => { await fn(); });
const water = item({ id: 'w', kind: 'fabric', name: 'Water', room: null, spec: { role: 'shutoff', where: 'By the gate' } });
const onOpen = jest.fn();
async function open() {
  let r!: RenderResult;
  await act(() => { r = render(<ShutOffsSheet visible onClose={jest.fn()} onOpen={onOpen} />); });
  return r;
}
beforeEach(() => {
  jest.clearAllMocks();
  mock_getAbsentThings.mockResolvedValue([]);
});
afterEach(cleanup);

it('says where each one is, and opens it', async () => {
  mock_getThings.mockResolvedValue([water, item()]);
  const r = await open();
  expect(by(r, 'Oven')).toBeUndefined();
  await act(() => by(r, 'Water, By the gate').props.onPress());
  expect(onOpen).toHaveBeenCalledWith('w');
});

it('says a read that failed, never that there are none', async () => {
  mock_getThings.mockRejectedValue(new Error('offline'));
  const r = await open();
  r.getByText("Couldn't load the shut-offs. Check your connection.");
  expect(r.queryByText('Not recorded yet')).toBeNull();
});

it('adds one only once it says what and where, and lists it', async () => {
  mock_getThings.mockResolvedValue([]);
  mock_createThing.mockResolvedValue(water);
  const r = await open();
  await act(() => by(r, 'Add another shut-off').props.onPress());
  await act(() => by(r, 'Save').props.onPress());
  r.getByText('Choose what it turns off.');
  await act(() => by(r, 'Water').props.onPress());
  await act(() => by(r, 'Save').props.onPress());
  r.getByText('Enter where it is.');
  expect(mock_createThing).not.toHaveBeenCalled();
  await act(() => by(r, 'Where it is').props.onChangeText('By the gate'));
  await act(() => by(r, 'Save').props.onPress());
  expect(mock_createThing).toHaveBeenCalledWith({
    propertyId: 'p', kind: 'fabric', name: 'Water', notes: null, room: null, spec: { role: 'shutoff', where: 'By the gate' },
  });
  expect(by(r, 'Water, By the gate')).toBeTruthy();
});

it('shows each usual one that is missing, and adds it already chosen', async () => {
  mock_getThings.mockResolvedValue([water]);
  mock_createThing.mockResolvedValue(item({ id: 'g', kind: 'fabric', name: 'Gas', room: null, spec: { role: 'shutoff', where: 'By the meter' } }));
  const r = await open();
  expect(by(r, 'Add where to turn off the water')).toBeUndefined();
  expect(by(r, 'Add where to turn off the power')).toBeTruthy();
  await act(() => by(r, 'Add where to turn off the gas').props.onPress());
  await act(() => by(r, 'Where it is').props.onChangeText('By the meter'));
  await act(() => by(r, 'Save').props.onPress());
  expect(mock_createThing).toHaveBeenCalledWith(expect.objectContaining({ name: 'Gas' }));
});

it('takes no gas for an answer, and does not ask again', async () => {
  mock_getThings.mockResolvedValue([water]);
  const r = await open();
  await act(() => by(r, 'This home has no gas').props.onPress());
  expect(mock_markThingAbsent).toHaveBeenCalledWith('p', 'Whole house', 'Gas');
  expect(r.queryByText('Gas')).toBeNull();
});
