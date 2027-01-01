import React from 'react';
import TestRenderer from 'react-test-renderer';
import { cleanup, render, type RenderResult } from '@snag/app-core/test/render';
import { about, job } from '../test/jobFixture';
import { upkeep } from '../test/upkeepFixture';
import JobsScreen from './JobsScreen';
import SendJobsScreen from './SendJobsScreen';
import ToBuyScreen from './ToBuyScreen';
import FinishedJobsScreen from './FinishedJobsScreen';

const mock_nav = { navigate: jest.fn(), goBack: jest.fn(), addListener: () => () => {}, isFocused: () => true };
jest.mock('@react-navigation/native', () => ({ useNavigation: () => mock_nav }));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));
const mock_photo = { takePhoto: jest.fn(), compressAndUpload: jest.fn(), pickPhotos: jest.fn(), photoFileName: () => 'h/p.jpg' };
jest.mock('@snag/app-core/lib/photoUpload', () => ({
  takePhoto: () => mock_photo.takePhoto(), pickPhotos: () => mock_photo.pickPhotos(),
  compressAndUpload: (...a: unknown[]) => mock_photo.compressAndUpload(...a), photoFileName: () => 'h/p.jpg',
}));
let mock_rows: any[] | Error = [];
const mock = {
  setSnagStatus: jest.fn(), createDocument: jest.fn(), deleteDocument: jest.fn(), createSnag: jest.fn(), updateSnag: jest.fn(),
  setPartBought: jest.fn(), markListSeen: jest.fn(), getNotesSince: jest.fn(), getFileUrls: jest.fn(), getSnags: jest.fn(),
};
jest.mock('@snag/app-core/lib/supabase', () => new Proxy({ __esModule: true } as any, {
  get: (had, name: string) => (name in had || name === 'then' ? had[name] : (...a: unknown[]) => (mock as any)[name]?.(...a) ?? Promise.resolve([])),
}));
const mock_toast = jest.fn();
jest.mock('@snag/app-core/hooks/useToast', () => ({ useToast: () => ({ showToast: mock_toast }) }));
const mock_alert = jest.fn();
jest.mock('@snag/app-core/lib/alert', () => ({ showAlert: (...a: unknown[]) => mock_alert(...a) }));
const mock_home: any = {
  profile: { id: 'me' }, properties: [{ id: 'p', householdId: 'h', name: 'Home' }, { id: 'b', householdId: 'i', name: 'Bach' }],
  activeProperty: { id: 'p', householdId: 'h', name: 'Home', suburb: 'Birkenhead', town: 'Auckland' },
  locations: [{ id: 'k', name: 'Kitchen' }, { id: 'l', name: 'Laundry' }], setActiveProperty: jest.fn(),
};
jest.mock('@snag/app-core/hooks/useHousehold', () => ({ useHousehold: () => mock_home }));
const mock_renderPdf = jest.fn((..._a: unknown[]) => new Uint8Array([1]));
jest.mock('@snag/app-core/lib/exportFile', () => ({ loadExportImages: async () => [], renderPdf: (...a: unknown[]) => mock_renderPdf(...a) }));
jest.mock('@snag/app-core/lib/share', () => ({ canShareFiles: () => true, shareFile: async () => 'shared' }));

const by = (r: RenderResult, label: string) => r.root.findAll(
  (n) => typeof n.type !== 'string' && n.props?.accessibilityLabel === label && (n.props.onPress || n.props.onChangeText), { deep: true },
)[0];
const act = (fn: () => unknown) => TestRenderer.act(async () => { await fn(); });
const press = (r: RenderResult, label: string) => act(() => by(r, label).props.onPress());
const type = (r: RenderResult, label: string, words: string) => act(() => by(r, label).props.onChangeText(words));
const words = (r: RenderResult) => r.root.findAll((n) => (n.type as any) === 'Text').map((n) => {
  const say = (c: any): string => (Array.isArray(c) ? c.map(say).join('') : c?.props ? say(c.props.children) : typeof c === 'string' ? c : '');
  return say(n.props.children);
});
const heads = (r: RenderResult) => [...new Set(r.root.findAll((n) => n.props?.accessibilityRole === 'header' && typeof n.props.children === 'string')
  .map((n) => n.props.children))];
async function open(rows: typeof mock_rows, Page: React.ComponentType = JobsScreen) {
  mock_rows = rows;
  let r!: RenderResult;
  await act(() => { r = render(<Page />); });
  return r;
}
beforeEach(() => {
  jest.clearAllMocks();
  mock.getSnags.mockImplementation(async (filter: any) => {
    if (mock_rows instanceof Error) throw mock_rows;
    return mock_rows.filter((row) => row.kind === filter.kind && filter.status.includes(row.status)
      && (!filter.propertyId || row.propertyId === filter.propertyId));
  });
  mock.markListSeen.mockResolvedValue(null);
  mock.getFileUrls.mockResolvedValue({});
  mock.setSnagStatus.mockImplementation(async (id: string, status: string) => job({ id, status }));
});
afterEach(cleanup);

it('is what is new, then the dates that are due at any home, then a room at a time', async () => {
  mock.markListSeen.mockResolvedValue('2026-12-01T00:00:00Z');
  mock.getNotesSince.mockResolvedValue([{ snagId: 'n2', authorId: 'jo', createdAt: '2026-12-03T00:00:00Z' }]);
  const r = await open([
    job({ id: 'a' }), job({ id: 'b', room: 'Kitchen', description: 'Handle is loose' }), job({ id: 'c', room: null, description: 'Gate' }),
    job({ id: 'n', description: 'Hinge cracked', reporterId: 'jo', reporterName: 'Jo', createdAt: '2026-12-02T00:00:00Z' }),
    job({ id: 'n2', description: 'Rail sags' }), upkeep({ propertyId: 'b', dueAt: '2026-01-01T00:00:00Z' }),
    upkeep({ id: 'later', description: 'Chimney', dueAt: '2099-01-01T00:00:00Z' }),
  ]);
  expect(heads(r)).toEqual(['Jobs', 'New', 'Service dates due', 'Kitchen', 'Laundry', 'Not in a room']);
  r.getByText('5 to do');
  expect(by(r, 'Hinge cracked, Laundry, from Jo')).toBeTruthy();
  expect(by(r, 'Rail sags, Laundry, new note')).toBeTruthy();
  expect(words(r)).not.toContain('Chimney');
  await press(r, 'Tap drips');
  expect(mock_nav.navigate).toHaveBeenLastCalledWith('Job', { snagId: 'a' });
  // A date asks when, who and the next one, as it does everywhere.
  await press(r, 'Mark Clear the gutters done');
  r.getByText('Next due');
});

it('ticks one off with a way back, and keeps it in the history of what it is about', async () => {
  mock.createDocument.mockResolvedValue('d9');
  const r = await open([job({ status: 'doing', linkedThings: [about('dish', 'Dishwasher')] })]);
  mock.setSnagStatus.mockImplementation(async (id: string, status: string) => {
    (mock_rows as any[])[0] = { ...(mock_rows as any[])[0], status };
    return (mock_rows as any[])[0];
  });
  await press(r, 'Mark Tap drips done');
  expect(mock.setSnagStatus).toHaveBeenLastCalledWith('j1', 'done');
  expect(mock.createDocument).toHaveBeenCalledWith(expect.objectContaining({ name: 'Tap drips', thingIds: ['dish'] }));
  expect(words(r)).toContain('Nothing needs doing');
  const [said, undo] = mock_toast.mock.calls[0];
  expect([said, undo.label]).toEqual(['Done, and added to its history', 'Undo']);
  await act(() => undo.onPress());
  expect(mock.setSnagStatus).toHaveBeenLastCalledWith('j1', 'doing');
  expect(mock.deleteDocument).toHaveBeenCalledWith('d9');
  expect(words(r)).toContain('1 to do');
});

it('puts it back when the tick was refused', async () => {
  const r = await open([job()]);
  mock.setSnagStatus.mockRejectedValue(new Error('offline'));
  await press(r, 'Mark Tap drips done');
  expect(mock_alert).toHaveBeenCalledWith("Couldn't mark that done", 'offline');
  expect(words(r)).toContain('Tap drips');
});

it('never says there is nothing to do when it could not look', async () => {
  const r = await open(new Error('offline'));
  r.getByText("Couldn't load your jobs");
  expect(words(r).join()).not.toMatch(/to do|Nothing needs/);
});

describe('a new job', () => {
  const made = job({ id: 'new', description: null, room: null });

  it('is the camera at once, saved before anything is asked, and opens when it is answered', async () => {
    mock_photo.takePhoto.mockResolvedValue('blob:x');
    mock_photo.compressAndUpload.mockResolvedValue({ path: 'h/p.jpg', error: null });
    mock.createSnag.mockResolvedValue(made);
    mock.updateSnag.mockResolvedValue(made);
    const r = await open([]);
    await press(r, 'New job');
    expect(mock.createSnag).toHaveBeenCalledWith({ propertyId: 'p', room: null, description: null, photoPaths: ['h/p.jpg'], thingId: null });
    r.getByText('Saved. Add what you know, or leave it.');
    await type(r, 'What is wrong?', 'Tap drips');
    await press(r, 'Laundry');
    await press(r, 'Done');
    expect(mock.updateSnag).toHaveBeenCalledWith('new', { description: 'Tap drips', room: 'Laundry' });
    expect(mock_nav.navigate).toHaveBeenLastCalledWith('Job', { snagId: 'new' });
  });

  it('asks for the words with no photo, and makes nothing until they are sent', async () => {
    mock_photo.takePhoto.mockResolvedValue(null);
    mock.createSnag.mockResolvedValue(made);
    const r = await open([]);
    await press(r, 'New job');
    await press(r, 'Add job');
    r.getByText('Say what is wrong first.');
    expect(mock.createSnag).not.toHaveBeenCalled();
    await type(r, 'What needs doing?', 'Gutters');
    await press(r, 'Add job');
    expect(mock.createSnag).toHaveBeenCalledWith({ propertyId: 'p', room: null, description: 'Gutters', photoPaths: [], thingId: null });
  });

  it('says when the photo did not upload, and can go without it', async () => {
    mock_photo.takePhoto.mockResolvedValue('blob:x');
    mock_photo.compressAndUpload.mockResolvedValue({ path: null, error: new Error('offline') });
    mock.createSnag.mockResolvedValue(made);
    const r = await open([]);
    await press(r, 'New job');
    r.getByText('The photo did not upload.');
    await type(r, 'What is wrong?', 'Tap drips');
    await press(r, 'Add without the photo');
    expect(mock.createSnag).toHaveBeenCalledWith(expect.objectContaining({ description: 'Tap drips', photoPaths: [] }));
  });
});

it('lists the shopping by room, and a ticked one stays until the page is opened again', async () => {
  const r = await open([job({ parts: ['Washer'] }), job({ id: 'k', room: 'Kitchen', description: 'Light', parts: ['GU10 bulb'] }), job({ id: 'x', room: 'Kitchen' })], ToBuyScreen);
  expect(heads(r)).toEqual(expect.arrayContaining(['Kitchen', 'Laundry']));
  r.getByText('2 left to get');
  await press(r, 'Got Washer');
  expect(mock.setPartBought).toHaveBeenCalledWith('j1', 'Washer', true);
  r.getByText('1 left to get');
  expect(words(r)).toContain('Washer');
});

it('sends the chosen jobs only, with no name or street', async () => {
  const r = await open([job(), job({ id: 'k', description: 'Light' })], SendJobsScreen);
  await press(r, 'Light');
  await press(r, 'Share 1 job');
  const [table, , brief] = mock_renderPdf.mock.calls[0] as any[];
  expect(table.rows).toHaveLength(1);
  expect(JSON.stringify([table, brief])).not.toContain('Home');
  await press(r, 'Share');
  expect(mock_toast).toHaveBeenCalledWith('Shared');
  expect(mock_nav.goBack).toHaveBeenCalled();
});

it('keeps the finished ones by month', async () => {
  const r = await open([job({ status: 'done', doneAt: '2026-11-08T00:00:00Z' }), job({ id: 'z' })], FinishedJobsScreen);
  expect(heads(r)).toContain('November 2026');
  await press(r, 'Tap drips');
  expect(mock_nav.navigate).toHaveBeenLastCalledWith('Job', { snagId: 'j1' });
});
