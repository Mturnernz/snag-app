import React from 'react';
import TestRenderer from 'react-test-renderer';
import { cleanup, render, type RenderResult } from '@snag/app-core/test/render';
import AddNoteSheet from './AddNoteSheet';
import { NOTE_LIMIT, noteName } from '../lib/notes';
import { item } from '../test/documentFixture';
import { vehicle } from '../test/vehicleFixture';

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
const mock_create = jest.fn();
const mock_update = jest.fn();
jest.mock('@snag/app-core/lib/supabase', () => ({
  createDocument: (...a: unknown[]) => mock_create(...a),
  updateThing: (...a: unknown[]) => mock_update(...a),
}));

const onSaved = jest.fn();
const NONE = { wholeHouse: false, thingIds: [], locationIds: [] };
const kitchen = { id: 'l1', propertyId: 'p', name: 'Kitchen', sortOrder: 0 };
const by = (r: RenderResult, label: string) => r.root.findAll(
  (n) => typeof n.type !== 'string' && n.props?.accessibilityLabel === label
    && (n.props.onPress || n.props.onChangeText), { deep: true },
)[0];
const act = (fn: () => unknown) => TestRenderer.act(async () => { await fn(); });
async function write(words: string, over: object = {}) {
  let r!: RenderResult;
  await act(() => {
    r = render(<AddNoteSheet
      visible propertyId="p" things={[item()]} locations={[kitchen]} target={{ ...NONE, wholeHouse: true }}
      onClose={jest.fn()} onSaved={onSaved} {...over}
    />);
  });
  await act(() => by(r, 'Note').props.onChangeText(words));
  await act(() => by(r, 'Save').props.onPress());
  return r;
}
beforeEach(() => { jest.clearAllMocks(); mock_create.mockResolvedValue('d1'); });
afterEach(cleanup);

it('about the house or a room is kept with the documents, named by its first line and with no date', async () => {
  await write('Key is under the pot\nBy the back door');
  expect(mock_create).toHaveBeenCalledWith(expect.objectContaining({
    kind: 'note', name: 'Key is under the pot', notes: 'Key is under the pot\nBy the back door', dated: null, wholeHouse: true,
  }));
  expect(onSaved).toHaveBeenCalledWith({ documentId: 'd1' });
  await write('Tap drips', { target: { ...NONE, locationIds: ['l1'] } });
  expect(mock_create).toHaveBeenLastCalledWith(expect.objectContaining({ locationIds: ['l1'], wholeHouse: false }));
});

it('about one item joins that item’s note', async () => {
  mock_update.mockResolvedValue(item());
  await write('Runs hot', { things: [item({ notes: 'Slow' })], target: { ...NONE, thingIds: ['oven'] } });
  expect(mock_update).toHaveBeenCalledWith('oven', { notes: 'Slow\n\nRuns hot' });
  expect(mock_create).not.toHaveBeenCalled();
});

it('about a car is kept with its documents, since a car has no note of its own', async () => {
  await write('Spare key at Mum’s', { things: [vehicle({ id: 'car' })], target: { ...NONE, thingIds: ['car'] } });
  expect(mock_update).not.toHaveBeenCalled();
  expect(mock_create).toHaveBeenCalledWith(expect.objectContaining({ thingIds: ['car'] }));
});

it('writes nothing with no words, or past the room an item has', async () => {
  (await write('  ')).getByText('Write a note first.');
  (await write('more', { things: [item({ notes: 'x'.repeat(NOTE_LIMIT) })], target: { ...NONE, thingIds: ['oven'] } }))
    .getByText('The note on Oven is full. Shorten this one, or edit the note there first.');
  expect(mock_update).not.toHaveBeenCalled();
  expect(mock_create).not.toHaveBeenCalled();
});

it('keeps the words when it is refused', async () => {
  mock_create.mockRejectedValue(new Error('No connection'));
  const r = await write('Tap drips');
  r.getByText('No connection');
  expect(by(r, 'Note').props.value).toBe('Tap drips');
});

it('cuts a long name at a word', () => {
  const name = noteName('The stopcock for the back garden tap is behind the third fence paling from the gate');
  expect(name).toBe('The stopcock for the back garden tap is behind the third…');
});
