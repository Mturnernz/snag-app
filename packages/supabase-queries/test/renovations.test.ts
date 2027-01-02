import { countedInvoices, renovationCosts, renovationPapers } from '../src';

const invoice = (over: any = {}): any => ({
  id: 'a', kind: 'invoice', status: 'tbc', billedThroughId: null, amountIncl: 100, unpaid: 0, dated: '2026-09-01', createdAt: '1', ...over,
});
const project = (over: any = {}): any => ({ id: 'p', name: 'Downstairs', budget: null, budgetInclGst: true, ...over });

it('counts each invoice once: no quotes, none turned down and none inside another', () => {
  const rows = [
    invoice({ id: 'old', dated: '2026-01-01' }), invoice({ id: 'owing', unpaid: 100, dated: '2025-01-01' }), invoice({ id: 'new' }),
    invoice({ id: 'quote', kind: 'quote' }), invoice({ id: 'no', status: 'declined' }), invoice({ id: 'inside', billedThroughId: 'old' }),
  ];
  expect(countedInvoices(rows).map((one) => one.id)).toEqual(['owing', 'new', 'old']);
});

it('has paid and to pay come to the total, and budget with GST', () => {
  const costs = renovationCosts({
    project: project({ budget: 1000, budgetInclGst: false }),
    invoices: [invoice({ amountIncl: 0.1 }), invoice({ amountIncl: 1200.2, unpaid: 200.2 })],
  });
  expect(costs).toEqual({ total: 1200.3, paid: 1000.1, toPay: 200.2, unpaid: 1, budget: 1150, left: -50.3 });
  expect(renovationCosts({ project: project(), invoices: [] })).toMatchObject({ total: null, left: null });
});

it('lists each file once, leaving out an invoice\'s own and the photos of the work', () => {
  const file = (over: any): any => ({ projectId: 'p', level: 'project', ownerId: 'p', kind: 'document', supplier: null, ...over });
  const files = [
    file({ path: 'h/docs/1-1-consent.pdf' }), file({ path: 'h/work.jpg', kind: 'photo' }),
    file({ path: 'h/docs/1-2-bill.pdf', level: 'quote', ownerId: 'a', supplier: 'Builder' }),
    file({ path: 'h/docs/1-3-quote.pdf', level: 'quote', ownerId: 'q', supplier: 'Builder' }),
    file({ path: 'h/docs/1-3-quote.pdf', level: 'quote', ownerId: 'q', supplier: 'Builder' }),
  ];
  const quotes = [invoice(), invoice({ id: 'q', kind: 'quote', dated: '2026-02-01' })];
  expect(renovationPapers(project(), quotes, files).map((one) => [one.detail, one.dated])).toEqual([
    ['Quote from Builder', '2026-02-01'], ['Document', null],
  ]);
  expect(renovationPapers(project(), quotes, files, true).map((one) => one.detail)).toEqual([
    'Invoice from Builder', 'Quote from Builder', 'Document',
  ]);
});
