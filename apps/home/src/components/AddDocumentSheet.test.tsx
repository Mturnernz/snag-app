import React from 'react';
import TestRenderer from 'react-test-renderer';
import { cleanup, render, type RenderResult } from '@snag/app-core/test/render';
import AddDocumentSheet from './AddDocumentSheet';
import { item } from '../test/documentFixture';
import { vehicle } from '../test/vehicleFixture';

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
const mock_pdf = jest.fn();
jest.mock('expo-document-picker', () => ({ getDocumentAsync: (...a: unknown[]) => mock_pdf(...a) }));
const mock_takePhoto = jest.fn();
const mock_upload = jest.fn();
jest.mock('@snag/app-core/lib/photoUpload', () => ({
  PHOTO_PICK_LIMIT: 5,
  takePhoto: () => mock_takePhoto(),
  pickPhotos: jest.fn(),
  compressAndUpload: (...a: unknown[]) => mock_upload(...a),
  photoFileName: () => 'h/x.jpg',
}));
const mock_create = jest.fn();
const mock_delete = jest.fn();
const mock_read = jest.fn();
const mock_uploadFile = jest.fn();
jest.mock('@snag/app-core/lib/supabase', () => ({
  createDocument: (...a: unknown[]) => mock_create(...a),
  deleteStoredFiles: (...a: unknown[]) => mock_delete(...a),
  readDocument: (...a: unknown[]) => mock_read(...a),
  uploadFile: (...a: unknown[]) => mock_uploadFile(...a),
  getSnags: (...a: unknown[]) => mock_getSnags(...a),
  getRenovationNames: async () => mock_renos,
  setDocumentProject: (...a: unknown[]) => mock_setProject(...a),
}));
let mock_renos: any[] = [];
const mock_setProject = jest.fn();
const mock_getSnags = jest.fn();
const mock_setDate = jest.fn();
jest.mock('../lib/dates', () => ({ setVehicleDate: (...a: unknown[]) => mock_setDate(...a) }));
const mock_alert = jest.fn();
jest.mock('@snag/app-core/lib/alert', () => ({ showAlert: (...a: unknown[]) => mock_alert(...a) }));

const oven = item();
const washer = item({ id: 'washer', name: 'Washer', model: 'WM500' });
const said = {
  kind: 'receipt', name: 'Oven receipt', fromName: 'Harvey Norman', dated: '2026-08-04', amount: 1299, endsOn: null,
  notes: null, models: ['SF6400'], serials: [], item: null, wholeHouse: false,
};

const by = (r: RenderResult, label: string) => r.root.findAll(
  (n) => typeof n.type !== 'string' && n.props?.accessibilityLabel === label
    && (n.props.onPress || n.props.onChangeText), { deep: true },
)[0];
const act = (fn: () => unknown) => TestRenderer.act(async () => { await fn(); });
const press = (r: RenderResult, label: string) => act(() => by(r, label).props.onPress());
const onClose = jest.fn();
const onAdded = jest.fn();
const sheet = (over: object = {}) => (
  <AddDocumentSheet
    visible householdId="h" propertyId="p" things={[oven, washer]} locations={[]}
    onClose={onClose} onAdded={onAdded} {...over}
  />
);
async function open(over: object = {}) {
  let r!: RenderResult;
  await act(() => { r = render(sheet(over)); });
  return r;
}
async function photograph(r: RenderResult, path = 'h/1.jpg', label = 'Take a photo') {
  mock_takePhoto.mockResolvedValueOnce('file:///shot.jpg');
  mock_upload.mockResolvedValueOnce({ path, error: null });
  await press(r, label);
}

const FLAG = process.env.EXPO_PUBLIC_LABEL_READING;
beforeEach(() => {
  jest.clearAllMocks();
  process.env.EXPO_PUBLIC_LABEL_READING = 'on';
  mock_create.mockResolvedValue('d9');
  mock_read.mockResolvedValue(said);
});
afterEach(cleanup);
afterAll(() => { process.env.EXPO_PUBLIC_LABEL_READING = FLAG; });

it('two photographed pages are read together and saved as one document', async () => {
  const r = await open();
  await photograph(r);
  await photograph(r, 'h/2.jpg', 'Take a photo of page 2');
  r.getByText('Page 2');
  await press(r, 'Next');
  expect(mock_read).toHaveBeenCalledWith(['h/1.jpg', 'h/2.jpg']);
  r.getByText('These details were read from the document. Check them before you save.');
  r.getByText('Matched by model number.');
  expect(mock_create).not.toHaveBeenCalled();
  await press(r, 'Save');
  expect(mock_create).toHaveBeenCalledWith({
    propertyId: 'p', kind: 'receipt', name: 'Oven receipt', fromName: 'Harvey Norman', dated: '2026-08-04',
    amount: 1299, endsOn: null, notes: null, photoPaths: ['h/1.jpg', 'h/2.jpg'], documentPaths: [],
    wholeHouse: false, thingIds: ['oven'], locationIds: [], fromThingId: null, private: false,
  });
  expect(onAdded).toHaveBeenCalledWith('d9');
});

it('never waits for the reading, and a late one leaves typed answers alone', async () => {
  let land!: (v: unknown) => void;
  mock_read.mockReturnValue(new Promise((resolve) => { land = resolve; }));
  const r = await open();
  await photograph(r);
  await press(r, 'Next');
  r.getByText('Reading the document');
  await act(() => by(r, 'Name').props.onChangeText('My receipt'));
  await press(r, 'Whole house');
  await act(() => land(said));
  expect(by(r, 'Name').props.value).toBe('My receipt');
  expect(by(r, 'Remove whole house')).toBeTruthy();
  expect(r.queryByText('Matched by model number.')).toBeNull();
});

it('a reading that fails is a sentence, and typing still saves it', async () => {
  mock_read.mockRejectedValue(new Error("Documents can't be read right now. Enter the details yourself."));
  const r = await open();
  await photograph(r);
  await press(r, 'Next');
  r.getByText("Documents can't be read right now. Enter the details yourself.");
  await press(r, 'Save');
  r.getByText('Give it a name.');
  expect(mock_create).not.toHaveBeenCalled();
  await act(() => by(r, 'Name').props.onChangeText('Scan'));
  await press(r, 'Save');
  expect(mock_create.mock.calls[0][0]).toMatchObject({ name: 'Scan', kind: 'other', thingIds: [], wholeHouse: false });
});

it('reads nothing while reading is off', async () => {
  delete process.env.EXPO_PUBLIC_LABEL_READING;
  const r = await open();
  await photograph(r);
  await press(r, 'Next');
  expect(mock_read).not.toHaveBeenCalled();
});

it('a PDF goes straight to its details, named after its file when it cannot be read', async () => {
  mock_pdf.mockResolvedValue({ canceled: false, assets: [{ uri: 'file:///m.pdf', name: 'Oven manual.pdf', size: 10 }] });
  mock_uploadFile.mockResolvedValue({ path: 'h/docs/1757800000000-12-Oven manual.pdf', error: null });
  mock_read.mockResolvedValue(null);
  const r = await open({ about: washer });
  await press(r, 'Choose a file');
  expect(by(r, 'Name').props.value).toBe('Oven manual');
  await press(r, 'Save');
  expect(mock_create.mock.calls[0][0]).toMatchObject({
    documentPaths: ['h/docs/1757800000000-12-Oven manual.pdf'], thingIds: ['washer'],
  });
});

it('says a PDF is too big before sending it', async () => {
  mock_pdf.mockResolvedValue({ canceled: false, assets: [{ uri: 'x', name: 'x.pdf', size: 16 * 1024 * 1024 }] });
  const r = await open();
  await press(r, 'Choose a file');
  r.getByText('That file is over 15 MB, which is the most Snag Home can keep.');
  expect(mock_uploadFile).not.toHaveBeenCalled();
});

it('leaving without saving clears the pages; leaving after a failed save keeps them', async () => {
  const r = await open();
  await photograph(r);
  await act(() => r.unmount());
  expect(mock_delete).toHaveBeenCalledWith(['h/1.jpg']);

  mock_delete.mockClear();
  mock_create.mockRejectedValue(new Error('no reply from the server'));
  const again = await open();
  await photograph(again);
  await press(again, 'Next');
  await press(again, 'Save');
  again.getByText('no reply from the server');
  expect(onAdded).not.toHaveBeenCalled();
  await act(() => again.unmount());
  expect(mock_delete).not.toHaveBeenCalled();
});

it('gives details to a file already on an item, and never deletes that file', async () => {
  const path = 'h/docs/1757800000000-12-Oven manual.pdf';
  const r = await open({ file: { path, thing: oven } });
  expect(mock_read).toHaveBeenCalledWith([path]);
  await press(r, 'Save');
  expect(mock_create.mock.calls[0][0]).toMatchObject({ documentPaths: [path], thingIds: ['oven'], fromThingId: 'oven' });
  const left = await open({ file: { path, thing: oven } });
  await act(() => left.unmount());
  expect(mock_delete).not.toHaveBeenCalled();
});

it('does not offer a note, which has its own sheet', async () => {
  const r = await open();
  expect(r.queryByText('Take a photo')).toBeTruthy();
  expect(r.queryByText('Write a note')).toBeNull();
});

describe('a paper that sets a date for a car', () => {
  const car = vehicle({ id: 'car', name: 'Car', serial: 'KTR456', spec: { role: 'vehicle', type: 'car' } });
  const wof = { ...said, kind: 'certificate', name: 'Car warrant of fitness', amount: null, endsOn: '2099-12-14', models: [], serials: ['KTR 456'] };
  const words = 'Saving this also changes the warrant of fitness date for Car to 14/12/2099.';
  const read = async () => {
    const r = await open({ things: [oven, car], about: car });
    await photograph(r);
    await press(r, 'Next');
    return r;
  };

  it('says so before it is saved, and moves the date after', async () => {
    mock_read.mockResolvedValue(wof);
    mock_getSnags.mockResolvedValue([]);
    const r = await read();
    r.getByText(words);
    expect(mock_setDate).not.toHaveBeenCalled();
    await press(r, 'Save');
    expect(mock_create.mock.calls[0][0].thingIds).toEqual(['car']);
    expect(mock_setDate).toHaveBeenCalledWith(car, expect.objectContaining({ name: 'Warrant of fitness', job: null }), '2099-12-14', 365);
  });

  it('keeps the document when the date will not save, and says so', async () => {
    mock_read.mockResolvedValue(wof);
    mock_getSnags.mockResolvedValue([]);
    mock_setDate.mockRejectedValueOnce(new Error('offline'));
    const r = await read();
    await press(r, 'Save');
    expect(mock_alert).toHaveBeenCalledWith('Partly saved', expect.stringContaining('The document is saved.'));
    expect(onAdded).toHaveBeenCalledWith('d9');
  });

  it('claims nothing when the dates there now could not be read', async () => {
    mock_read.mockResolvedValue(wof);
    mock_getSnags.mockRejectedValue(new Error('offline'));
    expect((await read()).queryByText(words)).toBeNull();
  });
});

describe('rooms', () => {
  const rooms = [{ id: 'l1', name: 'Bathroom' }, { id: 'l2', name: 'Laundry' }] as any;

  it('added from a room is for that room, can take another, and keeps both past a match', async () => {
    mock_read.mockResolvedValue({ ...said, wholeHouse: false });
    const r = await open({ locations: rooms, room: rooms[0] });
    await photograph(r);
    await press(r, 'Next');
    // The reading matched the oven: the room stays chosen beside it.
    by(r, 'Remove Bathroom');
    await press(r, 'Change rooms');
    await press(r, 'Laundry');
    await press(r, 'Done');
    await press(r, 'Save');
    expect(mock_create.mock.calls[0][0]).toMatchObject({ locationIds: ['l1', 'l2'], thingIds: ['oven'], wholeHouse: false });
  });

  it('a reading that says whole house does not take the room away', async () => {
    mock_read.mockResolvedValue({ ...said, models: [], wholeHouse: true });
    const r = await open({ locations: rooms, room: rooms[0] });
    await photograph(r);
    await press(r, 'Next');
    await press(r, 'Save');
    expect(mock_create.mock.calls[0][0]).toMatchObject({ locationIds: ['l1'], wholeHouse: false });
  });
});

// Started from a renovation it is for that, and the invoice asks whether it is paid.
it('added from a renovation goes on it, and a refusal there keeps the document', async () => {
  mock_renos = [{ id: 'r1', name: 'Downstairs', status: 'underway' }];
  mock_setProject.mockRejectedValueOnce(new Error('no'));
  const r = await open({ renovation: mock_renos[0], things: [] });
  await photograph(r);
  await press(r, 'Next');
  await press(r, 'Already paid');
  await press(r, 'Save');
  expect(mock_setProject).toHaveBeenCalledWith('d9', 'r1', true);
  expect(mock_alert).toHaveBeenCalledWith('Partly saved', expect.stringContaining('not on the renovation'));
  expect(onAdded).toHaveBeenCalledWith('d9');
  mock_renos = [];
});
