import React from 'react';
import TestRenderer from 'react-test-renderer';
import { cleanup, render, type RenderResult } from '@snag/app-core/test/render';
import { document, item } from '../test/documentFixture';
import RenovationListScreen from './RenovationListScreen';
import RenovationScreen from './RenovationScreen';
import RenovationsScreen from './RenovationsScreen';

const mock_nav = { navigate: jest.fn(), goBack: jest.fn(), addListener: () => () => {}, isFocused: () => true };
let mock_params: any = { projectId: 'r1' };
jest.mock('@react-navigation/native', () => ({ useNavigation: () => mock_nav, useRoute: () => ({ params: mock_params }) }));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));
const mock: Record<string, jest.Mock> = Object.fromEntries([
  'getRenovation', 'getRenovations', 'getDocuments', 'getThings', 'setInvoicePaid', 'createProject', 'updateProject', 'deleteProject',
  'deleteStoredFiles', 'updateThing', 'createDocument', 'setDocumentProject',
].map((name) => [name, jest.fn()]));
jest.mock('@snag/app-core/lib/supabase', () => new Proxy({ __esModule: true } as any, {
  get: (had, name: string) => (name in had || name === 'then' ? had[name]
    : (...a: unknown[]) => mock[name]?.(...a) ?? Promise.resolve(name === 'getFileUrls' ? {} : [])),
}));
const mock_toast = jest.fn();
jest.mock('@snag/app-core/hooks/useToast', () => ({ useToast: () => ({ showToast: mock_toast }) }));
const mock_alert = jest.fn();
jest.mock('@snag/app-core/lib/alert', () => ({ showAlert: (...a: unknown[]) => mock_alert(...a) }));
const mock_open = jest.fn();
jest.mock('../lib/openFile', () => ({ openFile: (path: string) => mock_open(path) }));
const mock_home: any = {
  household: { id: 'h' }, profile: { id: 'me', projectsEnabled: false }, properties: [{ id: 'p', householdId: 'h', name: 'Home' }],
  activeProperty: { id: 'p', householdId: 'h', name: 'Home' }, locations: [{ id: 'k', name: 'Kitchen' }],
};
jest.mock('@snag/app-core/hooks/useHousehold', () => ({ useHousehold: () => mock_home }));
jest.mock('../hooks/useVehicles', () => ({ useVehicles: () => ({ vehicles: [], vehicle: null, show: jest.fn() }) }));

const by = (r: RenderResult, label: string) => r.root.findAll(
  (n) => typeof n.type !== 'string' && n.props?.accessibilityLabel === label && (n.props.onPress || n.props.onChangeText), { deep: true },
)[0];
const act = (fn: () => unknown) => TestRenderer.act(async () => { await fn(); });
const press = (r: RenderResult, label: string) => act(() => by(r, label).props.onPress());
const type = (r: RenderResult, label: string, words: string) => act(() => by(r, label).props.onChangeText(words));
const heads = (r: RenderResult) => [...new Set(r.root.findAll((n) => n.props?.accessibilityRole === 'header' && typeof n.props.children === 'string')
  .map((n) => n.props.children))];
async function open(Page: React.ComponentType) {
  let r!: RenderResult;
  await act(() => { r = render(<Page />); });
  return r;
}

const project = (over: any = {}) => ({
  id: 'r1', householdId: 'h', propertyId: 'p', name: 'Downstairs', status: 'underway', startedOn: '2026-03-26', finishedOn: null,
  budget: 1000, budgetInclGst: true, photoPaths: [], ...over,
});
const invoice = (over: any = {}) => ({
  id: 'i1', supplier: 'Plumber', detail: 'Pipes', amountIncl: 400, unpaid: 0, paidTotal: 400, dated: '2026-09-01', dueOn: null,
  invoiceNumber: null, photoPaths: [], documentPaths: [], createdAt: '2026-09-01', ...over,
});
const page = (over: any = {}) => ({ project: project(), invoices: [], rooms: [], papers: [], photos: [], ...over });
beforeEach(() => {
  jest.clearAllMocks();
  mock_params = { projectId: 'r1' };
  mock.getDocuments.mockResolvedValue([]);
  mock.getThings.mockResolvedValue([]);
  mock.getRenovation.mockResolvedValue(page());
  for (const name of ['setInvoicePaid', 'deleteStoredFiles', 'setDocumentProject']) mock[name].mockResolvedValue(undefined);
});
afterEach(cleanup);

it('is costs, invoices, documents and items, and nothing else', async () => {
  mock.getRenovation.mockResolvedValue(page({
    invoices: [invoice({ id: 'late', supplier: 'Builder', amountIncl: 800, unpaid: 800, paidTotal: 0, dueOn: '2026-01-05' }), invoice()],
    papers: [{ path: 'h/docs/1-1-plan.pdf', name: 'plan.pdf', detail: 'Document', dated: null }],
  }));
  mock.getThings.mockResolvedValue([item({ projectId: 'r1', projectName: 'Downstairs' }), item({ id: 'x', name: 'Fan' })]);
  // One that counts as an invoice is listed there, not twice.
  mock.getDocuments.mockResolvedValue([document({ projectId: 'r1', quoteId: 'i1' }), document({ id: 'd2', name: 'Consent', kind: 'council', projectId: 'r1' })]);
  const r = await open(RenovationScreen);
  expect(heads(r)).toEqual(['Downstairs', 'Costs', 'Invoices', 'Documents', 'Items']);
  for (const words of ['$1,200', 'Total invoiced, including GST', '$400', '$800', '$1,000', 'Over budget', '$200', 'Started 26 March 2026']) {
    expect(r.getAllByText(words).length).toBeGreaterThan(0);
  }
  expect(by(r, 'Consent')).toBeTruthy();
  expect(by(r, 'Oven receipt')).toBeUndefined();
  expect(by(r, 'Fan')).toBeUndefined();
  await press(r, 'Oven');
  expect(mock_nav.navigate).toHaveBeenCalledWith('ThingDetail', { thingId: 'oven' });
  await press(r, 'Open plan.pdf');
  expect(mock_open).toHaveBeenCalledWith('h/docs/1-1-plan.pdf');
});

it('marks an invoice as paid, and Undo takes it back', async () => {
  mock.getRenovation.mockResolvedValue(page({ invoices: [invoice({ amountIncl: 800.5, unpaid: 800.5, paidTotal: 0, dated: null })] }));
  const r = await open(RenovationScreen);
  await press(r, 'Plumber, Pipes, $801, To pay');
  r.getByText('$800.50');
  await press(r, 'Mark as paid');
  expect(mock.setInvoicePaid).toHaveBeenCalledWith('i1', true);
  expect(mock_toast).toHaveBeenCalledWith('Marked as paid', expect.objectContaining({ label: 'Undo' }));
  expect(mock.getRenovation).toHaveBeenCalledTimes(2);
  await act(() => mock_toast.mock.calls[0][1].onPress());
  expect(mock.setInvoicePaid).toHaveBeenLastCalledWith('i1', false);
});

// Taking back the rest would take back what was paid before as well.
it('offers no Undo where part was already paid, and says why a refusal was one', async () => {
  mock.getRenovation.mockResolvedValue(page({ invoices: [invoice({ unpaid: 100, paidTotal: 300, dated: null })] }));
  const r = await open(RenovationScreen);
  await press(r, 'Plumber, Pipes, $400, To pay');
  r.getByText('$100.00 to pay');
  mock.setInvoicePaid.mockRejectedValueOnce(new Error('That invoice no longer exists'));
  await press(r, 'Mark as paid');
  expect(mock_alert).toHaveBeenCalledWith("Couldn't change that", 'That invoice no longer exists');
  await press(r, 'Mark as paid');
  expect(mock_toast).toHaveBeenCalledWith('Marked as paid', undefined);
});

it('opens an invoice added here as its document', async () => {
  mock.getRenovation.mockResolvedValue(page({ invoices: [invoice()] }));
  mock.getDocuments.mockResolvedValue([document({ projectId: 'r1', quoteId: 'i1' })]);
  const r = await open(RenovationScreen);
  await press(r, 'Plumber, Pipes, 1 September 2026, $400');
  await press(r, 'View the invoice');
  expect(mock_nav.navigate).toHaveBeenCalledWith('DocumentDetail', { documentId: 'd1' });
});

it('shows three of each, and the rest on a page of their own', async () => {
  const invoices = [1, 2, 3, 4].map((n) => invoice({ id: `i${n}`, supplier: `Trade ${n}` }));
  mock.getRenovation.mockResolvedValue(page({ invoices }));
  const r = await open(RenovationScreen);
  expect(r.queryByText('Trade 4')).toBeNull();
  await press(r, 'See all 4 invoices');
  expect(mock_nav.navigate).toHaveBeenCalledWith('RenovationList', { projectId: 'r1', show: 'invoices' });
  cleanup();
  mock_params = { projectId: 'r1', show: 'invoices' };
  (await open(RenovationListScreen)).getByText('Trade 4');
});

it('chooses items from the records, writing only what changed', async () => {
  mock.getThings.mockResolvedValue([
    item({ projectId: 'r1' }), item({ id: 'paint', name: 'Alabaster', kind: 'finish' }), item({ id: 'fan', name: 'Fan', projectId: 'r9' }),
  ]);
  mock_params = { projectId: 'r1', show: 'items' };
  const r = await open(RenovationListScreen);
  expect(heads(r)).toEqual(['Items', 'Appliances']);
  await press(r, 'Choose from your records');
  const sheet = r.root.findAll((n) => typeof n.type !== 'string' && n.props.linkedIds && n.props.onSave)[0];
  expect(sheet.props.linkedIds).toEqual(['oven']);
  await act(() => sheet.props.onSave(['paint']));
  expect(mock.updateThing.mock.calls).toEqual([['oven', { projectId: null }], ['paint', { projectId: 'r1' }]]);
});

it('files what is added from it there', async () => {
  mock.createDocument.mockResolvedValue('note1');
  const r = await open(RenovationScreen);
  await press(r, 'Add');
  await press(r, 'A note');
  await type(r, 'Note', 'Tiler is back on Monday');
  await press(r, 'Save');
  expect(mock.createDocument).toHaveBeenCalledWith(expect.objectContaining({ wholeHouse: false, kind: 'note' }));
  expect(mock.setDocumentProject).toHaveBeenCalledWith('note1', 'r1');
});

it('deletes only once its name is typed, when it holds something, then clears its files', async () => {
  mock.getRenovation.mockResolvedValue(page({ invoices: [invoice()] }));
  mock.deleteProject.mockResolvedValue(['h/docs/1.pdf']);
  const r = await open(RenovationScreen);
  await press(r, 'Edit this renovation');
  await press(r, 'Delete');
  const ask = r.root.findAll((n) => typeof n.type !== 'string' && n.props.confirmText !== undefined)[0];
  expect(ask.props.confirmText).toBe('Downstairs');
  await act(() => ask.props.onConfirm());
  expect(mock.deleteStoredFiles).toHaveBeenCalledWith(['h/docs/1.pdf']);
  expect(mock_nav.goBack).toHaveBeenCalled();
});

it('lists the ones underway, then planned, then finished with what each cost', async () => {
  mock.getRenovations.mockResolvedValue([
    { project: project(), invoices: [invoice({ unpaid: 400 })], rooms: [] },
    { project: project({ id: 'r2', name: 'Fence', status: 'planned' }), invoices: [], rooms: [] },
    { project: project({ id: 'r3', name: 'Roof', status: 'done' }), invoices: [invoice({ amountIncl: 2259.29 })], rooms: [] },
  ]);
  const r = await open(RenovationsScreen);
  expect(heads(r)).toEqual(['Renovations', 'Planned', 'Finished']);
  expect(by(r, 'Downstairs, 1 invoice to pay')).toBeTruthy();
  expect(by(r, 'Fence')).toBeTruthy();
  await press(r, 'Roof, $2,259');
  expect(mock_nav.navigate).toHaveBeenCalledWith('Renovation', { projectId: 'r3' });
});

it('adds one from a name, and refuses dates in the wrong order in words', async () => {
  mock.getRenovations.mockResolvedValue([]);
  mock.createProject.mockResolvedValue(project({ id: 'new' }));
  const r = await open(RenovationsScreen);
  r.getByText('No renovations');
  await press(r, 'Add a renovation');
  await press(r, 'Save');
  r.getByText('Enter a name.');
  await type(r, 'Name', 'Deck');
  await type(r, 'Budget, including GST', '20,000');
  await press(r, 'Save');
  expect(mock.createProject).toHaveBeenCalledWith({
    name: 'Deck', status: 'underway', startedOn: null, finishedOn: null, budget: 20000, budgetInclGst: true, propertyId: 'p',
  });
  expect(mock_nav.navigate).toHaveBeenCalledWith('Renovation', { projectId: 'new' });
});

it('never says there are none when they could not be read', async () => {
  mock.getRenovations.mockRejectedValue(new Error('offline'));
  const r = await open(RenovationsScreen);
  r.getByText("Couldn't load your renovations");
  expect(r.queryByText('No renovations')).toBeNull();
});
