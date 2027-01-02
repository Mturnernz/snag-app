import React from 'react';
import TestRenderer from 'react-test-renderer';
import { cleanup, render, type RenderResult } from '@snag/app-core/test/render';
import CheckPapersScreen from './CheckPapersScreen';
import FindPapersScreen from './FindPapersScreen';
import { gmailSearch, PAPER_SEARCH } from '../lib/findPapers';
import { missedWords } from '../hooks/usePapersToCheck';
import { document, item } from '../test/documentFixture';
import type { HouseDocument } from '../types';

const mock_nav = { navigate: jest.fn(), goBack: jest.fn(), addListener: () => () => {}, isFocused: () => true };
jest.mock('@react-navigation/native', () => ({ useNavigation: () => mock_nav }));
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
const mock_api: Record<string, jest.Mock> = {
  getFileUrl: jest.fn(async () => null),
  getDocuments: jest.fn(), getThings: jest.fn(), getMissedDocuments: jest.fn(), sortDocuments: jest.fn(),
  getDocumentInboxAddress: jest.fn(), setDocumentFor: jest.fn(), updateDocument: jest.fn(), deleteDocument: jest.fn(),
  deleteStoredFiles: jest.fn(), readDocument: jest.fn(),
};
jest.mock('@snag/app-core/lib/supabase', () => new Proxy({}, {
  get: (_, name: string) => (name === '__esModule' ? false : (...a: unknown[]) => mock_api[name]?.(...a) ?? (name.startsWith('getRenovation') ? Promise.resolve(mock_renos) : undefined)),
}));
let mock_renos: any[] = [];
const mock_toast = jest.fn();
jest.mock('@snag/app-core/hooks/useToast', () => ({ useToast: () => ({ showToast: mock_toast }) }));
const mock_openUrl = jest.fn();
jest.mock('@snag/app-core/lib/openUrl', () => ({ openUrl: (...a: unknown[]) => mock_openUrl(...a) }));
const mock_copy = jest.fn(async (_text: string) => true);
jest.mock('@snag/app-core/lib/clipboard', () => ({ copyToClipboard: (text: string) => mock_copy(text) }));
let mock_platform = 'other';
jest.mock('@snag/app-core/lib/installState', () => ({ currentInstallEnv: () => ({ installed: false, platform: mock_platform }) }));
const mock_home = {
  activeProperty: { id: 'p', householdId: 'h', name: 'Home' }, locations: [{ id: 'k', name: 'Kitchen' }],
};
jest.mock('@snag/app-core/hooks/useHousehold', () => ({ useHousehold: () => mock_home }));

const by = (r: RenderResult, label: string) => r.root.findAll(
  (n) => typeof n.type !== 'string' && n.props?.onPress
    && (n.props.accessibilityLabel === label || n.props.label === label || n.props.title === label), { deep: true },
)[0];
const act = (fn: () => unknown) => TestRenderer.act(async () => { await fn(); });
const none = { models: [], serials: [], item: null, wholeHouse: false, rooms: [] };
const paper = (id: string, over: Partial<HouseDocument> = {}) => document({
  id, name: id, emailedState: 'read', dated: null, amount: null, ...over,
});
const about = { suggested: { ...none, item: 'oven' } };

async function open(papers: HouseDocument[], Screen: React.ComponentType = CheckPapersScreen) {
  mock_api.getDocuments.mockResolvedValue(papers);
  mock_api.getThings.mockResolvedValue([item()]);
  let r!: RenderResult;
  await act(() => { r = render(<Screen />); });
  return r;
}
beforeEach(() => {
  jest.clearAllMocks();
  mock_platform = 'other';
  mock_api.getMissedDocuments.mockResolvedValue({ overLimit: 0, tooBig: 0 });
  mock_api.getDocumentInboxAddress.mockResolvedValue('abc@bills.snaghq.co.nz');
});
afterEach(() => { cleanup(); jest.useRealTimers(); });

it('ticks what it could match, asks about the rest, and leaves a copy unticked', async () => {
  const r = await open([
    paper('Oven receipt', { ...about, dated: '2026-01-01', amount: 5 }), paper('Mystery'),
    paper('Again', { ...about, dated: '2026-01-01', amount: 5 }),
  ]);
  r.getByText('What is this one for?');
  r.getByText('Ready to save');
  r.getByText('Already in your documents');
  expect(by(r, 'Save Oven receipt').props.accessibilityState).toEqual({ checked: true });
  expect(by(r, 'Save Again').props.accessibilityState).toEqual({ checked: false });
  expect(by(r, 'Save Mystery')).toBeUndefined();

  mock_api.sortDocuments.mockResolvedValue(1);
  await act(() => by(r, 'Save 1 document').props.onPress());
  expect(mock_api.sortDocuments).toHaveBeenCalledWith('p', [
    { id: 'Oven receipt', wholeHouse: false, thingIds: ['oven'], locationIds: [] },
  ]);
  expect(mock_toast).toHaveBeenCalledWith('Saved 1 document');
  // Two are still here to answer.
  expect(mock_nav.navigate).not.toHaveBeenCalled();
});

it('goes back to Documents once nothing is left', async () => {
  const r = await open([paper('Oven receipt', about)]);
  mock_api.sortDocuments.mockResolvedValue(1);
  await act(() => by(r, 'Save 1 document').props.onPress());
  expect(mock_nav.navigate).toHaveBeenCalledWith('Main', { screen: 'Documents' });
});

it('keeps the page and the ticks when a save is refused', async () => {
  const r = await open([paper('Oven receipt', about)]);
  mock_api.sortDocuments.mockRejectedValue(new Error('No connection'));
  await act(() => by(r, 'Save 1 document').props.onPress());
  r.getByText('No connection');
  expect(by(r, 'Save Oven receipt').props.accessibilityState).toEqual({ checked: true });
});

it('saves one from its own sheet, and never with nothing chosen', async () => {
  const r = await open([paper('Mystery')]);
  await act(() => by(r, 'Choose what Mystery is for').props.onPress());
  await act(() => by(r, 'Save').props.onPress());
  r.getByText('Choose what it is for first.');
  expect(mock_api.setDocumentFor).not.toHaveBeenCalled();
  await act(() => by(r, 'Whole house').props.onPress());
  await act(() => by(r, 'Council').props.onPress());
  await act(() => by(r, 'Save').props.onPress());
  expect(mock_api.updateDocument).toHaveBeenCalledWith('Mystery', expect.objectContaining({ kind: 'council', name: 'Mystery' }));
  expect(mock_api.setDocumentFor).toHaveBeenCalledWith('Mystery', true, [], []);
  expect(mock_toast).toHaveBeenCalledWith('Saved');
});

it('writes only what it is for when nothing else changed', async () => {
  const r = await open([paper('Oven receipt', about)]);
  await act(() => by(r, 'Oven receipt').props.onPress());
  await act(() => by(r, 'Save').props.onPress());
  expect(mock_api.updateDocument).not.toHaveBeenCalled();
  expect(mock_api.setDocumentFor).toHaveBeenCalledWith('Oven receipt', false, ['oven'], []);
});

it('asks before deleting one, and clears its file', async () => {
  const r = await open([paper('Mystery')]);
  mock_api.deleteDocument.mockResolvedValue(['h/a.jpg']);
  await act(() => by(r, 'Choose what Mystery is for').props.onPress());
  await act(() => by(r, 'Delete').props.onPress());
  expect(mock_api.deleteDocument).not.toHaveBeenCalled();
  r.getByText('Delete Mystery?');
  const confirm = r.root.findAll((n) => typeof n.type !== 'string' && !!n.props?.onConfirm)[0];
  await act(() => confirm.props.onConfirm());
  expect(mock_api.deleteStoredFiles).toHaveBeenCalledWith(['h/a.jpg']);
});

it('reads one again only when it was not read', async () => {
  process.env.EXPO_PUBLIC_LABEL_READING = 'on';
  try {
    const r = await open([paper('Read'), paper('scan', { emailedState: 'unread' })]);
    await act(() => by(r, 'Choose what Read is for').props.onPress());
    expect(by(r, 'Read it again')).toBeUndefined();
    await act(() => by(r, 'Choose what scan is for').props.onPress());
    mock_api.readDocument.mockResolvedValue({
      ...none, kind: 'warranty', name: 'Oven warranty', fromName: 'Smeg', dated: '2026-01-01', amount: null, endsOn: null, notes: null, item: 'oven',
    });
    await act(() => by(r, 'Read it again').props.onPress());
    await act(() => by(r, 'Save').props.onPress());
    expect(mock_api.updateDocument).toHaveBeenCalledWith('scan', expect.objectContaining({ name: 'Oven warranty', kind: 'warranty' }));
    expect(mock_api.setDocumentFor).toHaveBeenCalledWith('scan', false, ['oven'], []);
  } finally { delete process.env.EXPO_PUBLIC_LABEL_READING; }
});

it('looks again while papers are being read', async () => {
  jest.useFakeTimers();
  const now = new Date().toISOString();
  const r = await open([paper('One', { emailedState: 'reading', createdAt: now })]);
  r.getByText('Reading 1 paper. You can leave this page.');
  expect(r.queryByText('Nothing to check')).toBeNull();
  mock_api.getDocuments.mockResolvedValue([paper('Oven receipt', about)]);
  await act(() => { jest.advanceTimersByTime(5000); });
  r.getByText('Ready to save');
});

it('says what was sent and not kept', async () => {
  mock_api.getMissedDocuments.mockResolvedValue({ overLimit: 4, tooBig: 1 });
  const r = await open([]);
  r.getByText("4 papers weren't added: a home can be sent 150 a day. Send the rest again tomorrow. 1 paper wasn't added: over 10 MB.");
  expect(missedWords({ overLimit: 0, tooBig: 0 })).toBeNull();
});

describe('Find my house papers', () => {
  it('opens Gmail on the search, with the address to copy', async () => {
    const r = await open([], FindPapersScreen);
    await act(() => by(r, 'Copy the address').props.onPress());
    expect(mock_copy).toHaveBeenCalledWith('abc@bills.snaghq.co.nz');
    await act(() => by(r, 'Open Gmail').props.onPress());
    expect(mock_openUrl).toHaveBeenCalledWith(gmailSearch(PAPER_SEARCH));
  });
  it('gives a phone the words to paste, since a link cannot fill in the app’s search', async () => {
    mock_platform = 'ios';
    const r = await open([], FindPapersScreen);
    expect(by(r, 'Open Gmail')).toBeUndefined();
    await act(() => by(r, 'Copy the search words').props.onPress());
    expect(mock_copy).toHaveBeenCalledWith(PAPER_SEARCH);
  });
  it('leads to the ones that have come', async () => {
    const r = await open([paper('a'), paper('b')], FindPapersScreen);
    r.getByText('2 from your email');
    await act(() => by(r, 'Check your papers').props.onPress());
    expect(mock_nav.navigate).toHaveBeenCalledWith('CheckPapers');
  });
  it('is one search, for emails with a file, that reaches every kind of document', () => {
    expect(PAPER_SEARCH).toMatch(/^has:attachment \(.+\)$/);
    for (const words of [
      'invoice', 'receipt', 'quote', 'warranty', 'manual', 'certificate', '"building consent"', 'LIM', '"building report"',
      '"site plan"', 'insurance', '"sale and purchase"', '"warrant of fitness"',
    ]) expect(PAPER_SEARCH.slice(16, -1).split(' OR ')).toContain(words);
    const link = gmailSearch(PAPER_SEARCH);
    expect(decodeURIComponent(link.split('#search/')[1])).toBe(PAPER_SEARCH);
    // Browsers and mail programs both start cutting an address off past 2,000.
    expect(link.length).toBeLessThan(2000);
  });
});
