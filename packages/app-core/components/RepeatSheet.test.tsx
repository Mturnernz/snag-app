import React, { useState } from 'react';
import TestRenderer from 'react-test-renderer';
import { cleanup, render, type RenderResult } from '../test/render';
import RepeatSheet from './RepeatSheet';

/**
 * How often, as a sheet. What a pick *does* to a job — dating it, leaving a
 * date alone — is the page's (`UpkeepDetailScreen.test.tsx`); what is written,
 * and when, is here.
 */

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
jest.mock('../hooks/useKeyboardInset', () => ({ useKeyboardInset: () => 0 }));

const mock_pick = jest.fn();
const mock_close = jest.fn();
beforeEach(() => { jest.clearAllMocks(); mock_pick.mockResolvedValue(undefined); });
afterEach(cleanup);

/** The page around it: opened, and shut when the sheet asks to be. */
function Host({ current, canStop }: { current: number | null; canStop?: boolean }) {
  const [visible, setVisible] = useState(true);
  return (
    <RepeatSheet
      visible={visible}
      current={current}
      canStop={canStop}
      onPick={mock_pick}
      onClose={() => { mock_close(); setVisible(false); }}
    />
  );
}
const open = (current: number | null, canStop?: boolean) => render(<Host current={current} canStop={canStop} />);

const find = (r: RenderResult, want: (props: any) => boolean) => {
  const all = r.root.findAll((n) => typeof n.type !== 'string' && want(n.props ?? {}), { deep: true });
  return all[all.length - 1];
};
const act = (fn: () => unknown) => TestRenderer.act(async () => { await fn(); });
const radio = (r: RenderResult, label: string) => find(r, (p) =>
  p.accessibilityRole === 'radio' && p.accessibilityLabel === label && !!p.onPress);
const lit = (r: RenderResult, label: string) => radio(r, label).props.accessibilityState.selected;
const box = (r: RenderResult) => find(r, (p) => !!p.onChangeText && p.accessibilityLabel === 'How many');
const press = (r: RenderResult, label: string) =>
  act(() => find(r, (p) => p.accessibilityLabel === label && !!p.onPress).props.onPress());
const type = (r: RenderResult, text: string) => act(() => box(r).props.onChangeText(text));
const leave = (r: RenderResult) => act(() => box(r).props.onBlur());
const texts = (r: RenderResult) => r.getAllByType('Text').map((n) => String(n.props.children ?? ''));

describe('what it opens on', () => {
  it.each([
    [null, '1', 'month', 'Never'],
    [180, '6', 'months', 'Every'],
    [56, '8', 'weeks', 'Every'],
    [730, '2', 'years', 'Every'],
  ])('%s days is said the way the job says it', (days, n, unit, chosen) => {
    const r = open(days);
    expect(box(r).props.value).toBe(n);
    expect(lit(r, unit)).toBe(true);
    expect(lit(r, 'Never')).toBe(chosen === 'Never');
    expect(lit(r, 'Every')).toBe(chosen === 'Every');
  });

  it('offers no Never where stopping is a decision of its own', () => {
    expect(radio(open(180, false), 'Never')).toBeUndefined();
  });

  it('carries no line of prose', () => {
    const said = texts(open(180)).join(' ');
    expect(said).not.toContain('Due soon');
    expect(said).not.toContain('reminders');
  });
});

describe('what writes, and when', () => {
  it('sets a common repeat in one tap, and closes', async () => {
    const r = open(null);
    await press(r, 'Monthly');
    expect(mock_pick.mock.calls).toEqual([[30]]);
    expect(mock_close).toHaveBeenCalled();
  });

  it('writes Never and closes', async () => {
    const r = open(180);
    await press(r, 'Never');
    expect(mock_pick.mock.calls).toEqual([[null]]);
    expect(mock_close).toHaveBeenCalled();
  });

  // The page decides what pressing the one already set does: it dates an
  // undated repeat.
  it('writes when Every is pressed', async () => {
    const r = open(180);
    await press(r, 'Every');
    expect(mock_pick).toHaveBeenCalledWith(180);
  });

  it('writes the number when the box is left, not per keystroke, and stays open', async () => {
    const r = open(null);
    await type(r, '6');
    expect(mock_pick).not.toHaveBeenCalled();
    expect(lit(r, 'Every')).toBe(true);
    await leave(r);
    expect(mock_pick.mock.calls).toEqual([[180]]);
    expect(mock_close).not.toHaveBeenCalled();
  });

  it('writes once when Return and the blur land together', async () => {
    const r = open(null);
    await type(r, '2');
    await act(async () => {
      await box(r).props.onSubmitEditing();
      await box(r).props.onBlur();
    });
    expect(mock_pick.mock.calls).toEqual([[60]]);
  });

  it('writes the unit as soon as it is picked', async () => {
    const r = open(180);
    await press(r, 'weeks');
    expect(mock_pick.mock.calls).toEqual([[42]]);
  });

  // Leaving writes what is still in a box: a press does not reliably blur one
  // on native.
  it('writes a number still in the box when the sheet is closed', async () => {
    const r = open(null);
    await type(r, '3');
    await press(r, 'Done');
    expect(mock_pick.mock.calls).toEqual([[90]]);
    expect(mock_close).toHaveBeenCalled();
  });

  // Tabbing through the box must not start a repeat.
  it('writes nothing when nothing new was said', async () => {
    const same = open(180);
    await leave(same);
    await type(same, '6');
    await leave(same);
    await press(same, 'Done');
    const never = open(null);
    await leave(never);
    await press(never, 'Done');
    expect(mock_pick).not.toHaveBeenCalled();
    expect(mock_close).toHaveBeenCalledTimes(2);
  });
});

describe('what holds it open', () => {
  it('refuses a number that cannot be a repeat, in words', async () => {
    const r = open(null);
    await type(r, '');
    await leave(r);
    expect(texts(r)).toContain('Type how many');
    await press(r, 'Done');
    expect(mock_close).not.toHaveBeenCalled();

    await type(r, '11');
    await press(r, 'years');
    expect(texts(r)).toContain('Ten years is the longest');
    expect(mock_pick).not.toHaveBeenCalled();
  });

  it('says why under the choices when the write is refused', async () => {
    mock_pick.mockRejectedValueOnce(new Error('Could not save that'));
    const r = open(null);
    await press(r, 'Every');
    expect(texts(r)).toContain('Could not save that');
    expect(mock_close).not.toHaveBeenCalled();
  });
});
