import React from 'react';
import TestRenderer from 'react-test-renderer';
import { cleanup, render, type RenderResult } from '@snag/app-core/test/render';
import DocumentDetailScreen from './DocumentDetailScreen';
import { document, item } from '../test/documentFixture';

const mock_nav = { navigate: jest.fn(), goBack: jest.fn(), addListener: () => () => {} };
const mock_params: { documentId: string; sort?: boolean } = { documentId: 'd1' };
jest.mock('@react-navigation/native', () => ({
  useNavigation: () => mock_nav, useRoute: () => ({ params: mock_params }),
}));
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
const mock_get = jest.fn();
const mock_update = jest.fn();
const mock_for = jest.fn();
const mock_deleteDocument = jest.fn();
const mock_deleteFiles = jest.fn();
jest.mock('@snag/app-core/lib/supabase', () => ({
  getDocument: (...a: unknown[]) => mock_get(...a),
  updateDocument: (...a: unknown[]) => mock_update(...a),
  setDocumentFor: (...a: unknown[]) => mock_for(...a),
  deleteDocument: (...a: unknown[]) => mock_deleteDocument(...a),
  deleteStoredFiles: (...a: unknown[]) => mock_deleteFiles(...a),
  getThings: jest.fn(async () => [require('../test/documentFixture').item()]),
  getLocations: jest.fn(async () => [{ id: 'l1', name: 'Bathroom' }, { id: 'l2', name: 'Laundry' }]),
  getFileUrls: jest.fn(async () => ({ 'h/a.jpg': 'https://signed' })),
  getFileUrl: jest.fn(async () => 'https://signed'),
  getRenovationNames: async () => [{ id: 'r1', name: 'Downstairs', status: 'underway' }, { id: 'r2', name: 'Roof', status: 'done' }],
  setDocumentProject: (...a: unknown[]) => mock_setProject(...a),
}));
const mock_setProject = jest.fn();
jest.mock('@snag/app-core/hooks/useToast', () => ({ useToast: () => ({ showToast: jest.fn() }) }));
const mock_alert = jest.fn();
jest.mock('@snag/app-core/lib/alert', () => ({ showAlert: (...a: unknown[]) => mock_alert(...a) }));

const by = (r: RenderResult, label: string) => r.root.findAll(
  (n) => typeof n.type !== 'string' && n.props?.accessibilityLabel === label
    && (n.props.onPress || n.props.onChangeText), { deep: true },
);
const act = (fn: () => unknown) => TestRenderer.act(async () => { await fn(); });
const press = (r: RenderResult, label: string) => act(() => by(r, label)[0].props.onPress());
async function open(found: any) {
  if (found instanceof Error) mock_get.mockRejectedValue(found);
  else mock_get.mockResolvedValue(found);
  let r!: RenderResult;
  await act(() => { r = render(<DocumentDetailScreen />); });
  return r;
}
beforeEach(() => jest.clearAllMocks());
afterEach(cleanup);

const oven = item();
const onOven = { id: oven.id, name: 'Oven', make: 'Smeg', model: 'SF6400', room: 'Kitchen', kind: oven.kind };

it('shows what it says and opens the item it is for', async () => {
  const r = await open(document({ endsOn: '2028-08-04', things: [onOven] }));
  r.getByText('$1,299');
  r.getByText('Covered until');
  r.getByText('4 Aug 2028');
  await press(r, 'Oven');
  expect(mock_nav.navigate).toHaveBeenCalledWith('ThingDetail', { thingId: 'oven' });
});

it('an emptied box is saved as nothing', async () => {
  const r = await open(document({ things: [onOven] }));
  await press(r, 'Edit this document');
  await press(r, 'Edit the details');
  await act(() => by(r, 'From')[0].props.onChangeText(''));
  await press(r, 'Save');
  expect(mock_update).toHaveBeenCalledWith('d1', {
    kind: 'receipt', name: 'Oven receipt', fromName: null, dated: '2026-08-04', amount: 1299, endsOn: null, notes: null,
    private: false,
  });
  expect(mock_get).toHaveBeenCalledTimes(2);
});

it('keeps an older private mark through an edit, and draws nothing about it', async () => {
  const r = await open(document({ private: true, things: [onOven] }));
  expect(r.queryByText('Private to us')).toBeNull();
  await press(r, 'Edit this document');
  await press(r, 'Edit the details');
  await act(() => by(r, 'From')[0].props.onChangeText('Smeg'));
  await press(r, 'Save');
  expect(mock_update.mock.calls[0][1]).toMatchObject({ private: true });
});

it('changing what it is for is one write, and whole house lets go of the items', async () => {
  const r = await open(document({ things: [onOven] }));
  await press(r, 'Change what it is for');
  await press(r, 'Whole house');
  await press(r, 'Save');
  expect(mock_for).toHaveBeenCalledWith('d1', true, [], []);
});

it('opens on what it is for when it was opened to be sorted', async () => {
  mock_params.sort = true;
  const r = await open(document());
  mock_params.sort = undefined;
  r.getByText('What is it for?');
  await press(r, 'Whole house');
  await press(r, 'Save');
  expect(mock_for).toHaveBeenCalledWith('d1', true, [], []);
});

it('keeps the sheet open with the reason when a save is refused', async () => {
  mock_update.mockRejectedValue(new Error('That document no longer exists'));
  const r = await open(document());
  await press(r, 'Edit this document');
  await press(r, 'Edit the details');
  await press(r, 'Save');
  r.getByText('That document no longer exists');
});

it('asks before deleting, then clears its files', async () => {
  mock_deleteDocument.mockResolvedValue(['h/a.jpg']);
  const r = await open(document());
  await press(r, 'Edit this document');
  await press(r, 'Delete');
  expect(mock_deleteDocument).not.toHaveBeenCalled();
  r.getByText('This deletes its file for everyone in this home.');
  const confirm = r.root.findAll((n) => typeof n.type !== 'string' && n.props?.onConfirm && n.props?.visible)[0];
  await act(() => confirm.props.onConfirm());
  expect(mock_deleteFiles).toHaveBeenCalledWith(['h/a.jpg']);
  expect(mock_nav.goBack).toHaveBeenCalled();
});

it('tells a deleted document from one that would not load', async () => {
  (await open(null)).getByText('This document has been deleted');
  cleanup();
  (await open(new Error('offline'))).getByText("Couldn't load that document");
});

describe('rooms', () => {
  it('tags several in one write, lets go of whole house, and keeps the items', async () => {
    const r = await open(document({ wholeHouse: true }));
    await press(r, 'Change what it is for');
    await press(r, 'Choose rooms');
    await press(r, 'Bathroom');
    await press(r, 'Laundry');
    expect(mock_for).not.toHaveBeenCalled();
    await press(r, 'Done');
    await press(r, 'Save');
    expect(mock_for).toHaveBeenCalledWith('d1', false, [], ['l1', 'l2']);
  });

  it('lists its rooms, and each opens', async () => {
    const r = await open(document({ things: [onOven], rooms: [{ id: 'l2', name: 'Laundry' }] }));
    await press(r, 'Laundry');
    expect(mock_nav.navigate).toHaveBeenCalledWith('HouseRoom', { room: 'Laundry' });
    await press(r, 'Change what it is for');
    await press(r, 'Remove Laundry');
    await press(r, 'Save');
    expect(mock_for).toHaveBeenCalledWith('d1', false, ['oven'], []);
  });
});

it('is a card closed by an x, and says so when it has been deleted', async () => {
  let r = await open(document({ things: [onOven] }));
  expect(by(r, 'Back')).toHaveLength(0);
  await press(r, 'Close');
  expect(mock_nav.goBack).toHaveBeenCalledTimes(1);
  cleanup();
  r = await open(null);
  r.getByText('This document has been deleted');
  await press(r, 'Close');
  expect(mock_nav.goBack).toHaveBeenCalledTimes(2);
});

// An invoice put on a renovation counts in its total, so it asks once whether it is paid.
it('goes on a renovation, and says so where it is read', async () => {
  const r = await open(document({ wholeHouse: true }));
  await press(r, 'Edit this document');
  await press(r, 'Change what it is for');
  expect(by(r, 'Roof')).toHaveLength(0);
  await press(r, 'Show finished renovations');
  expect(by(r, 'Roof').length).toBeGreaterThan(0);
  await press(r, 'Downstairs');
  await press(r, 'Already paid');
  await press(r, 'Save');
  expect(mock_setProject).toHaveBeenCalledWith('d1', 'r1', true);
});

it('opens its renovation, and never offers to sort one that has one', async () => {
  const r = await open(document({ projectId: 'r1', projectName: 'Downstairs', quoteId: 'q' }));
  expect(by(r, 'Choose what it is for')).toHaveLength(0);
  await press(r, 'Downstairs');
  expect(mock_nav.navigate).toHaveBeenCalledWith('Renovation', { projectId: 'r1' });
  await press(r, 'Change what it is for');
  // Already counted, so whether it is paid is the invoice's to say.
  expect(by(r, 'Already paid')).toHaveLength(0);
  await press(r, 'Save');
  expect(mock_setProject).not.toHaveBeenCalled();
});
