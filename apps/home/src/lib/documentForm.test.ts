import { parseDocumentReading } from '@snag/supabase-queries';
import { applyReading, boxesFor, detailsFrom, draftOf, EMPTY_DRAFT } from './documentForm';
import type { Thing } from '../types';

const oven = { id: 'o', name: 'Oven' } as Thing;
const saved = (draft: object, about: Thing[] = []) => detailsFrom({ ...EMPTY_DRAFT, ...draft }, about) as any;
const reading = parseDocumentReading({
  legible: true, kind: 'receipt', name: 'Oven receipt', from: 'Harvey Norman', dated: '2026-08-01',
  amount: 1299.5, endsOn: '2028-08-01', models: [], serials: [],
})!;

it('a reading fills the empty boxes and leaves a typed one alone', () => {
  const draft = applyReading({ ...EMPTY_DRAFT, name: 'New oven', kind: 'warranty' }, reading);
  expect(draft).toMatchObject({
    name: 'New oven', kind: 'warranty', fromName: 'Harvey Norman', dated: '01/08/2026', amount: '1299.5', endsOn: '01/08/2028',
  });
  expect(saved(draft).details).toMatchObject({ dated: '2026-08-01', endsOn: '2028-08-01', amount: 1299.5 });
});

it('left without a name, it is called what it plainly is', () => {
  expect(saved({ kind: 'receipt' }, [oven]).details.name).toBe('Oven receipt');
  expect(saved({ kind: 'insurance' }).details.name).toBe('Insurance');
  expect(saved({}).problem).toBe('Give it a name.');
});

it('refuses, in words, a date or an amount it cannot read', () => {
  expect(saved({ name: 'x', dated: '31/02/2026' }).problem).toContain('date');
  expect(saved({ name: 'x', endsOn: 'soon' }).problem).toContain('end date');
  expect(saved({ name: 'x', amount: 'about 40' }).problem).toContain('amount');
  expect(saved({ name: 'x', dated: '1/8/2026', endsOn: '1/8/2025' }).problem).toContain('ends before');
  expect(saved({ name: 'x', amount: '$1,299.50' }).details.amount).toBe(1299.5);
});

it('shows the boxes the kind has an answer for, and any that holds one', () => {
  expect(boxesFor({ ...EMPTY_DRAFT, kind: 'manual' })).toEqual({ fromName: false, dated: false, amount: false, endsOn: false });
  expect(boxesFor({ ...EMPTY_DRAFT, kind: 'receipt' })).toEqual({ fromName: true, dated: true, amount: true, endsOn: true });
  expect(boxesFor({ ...EMPTY_DRAFT, kind: 'manual', endsOn: '1/1/2030' }).endsOn).toBe(true);
});

it('editing starts from what is saved, and saving it unchanged changes nothing', () => {
  const document = {
    kind: 'insurance', name: 'Policy', fromName: 'AMI', dated: '2026-09-01', amount: null, endsOn: '2027-09-01', notes: null,
  } as any;
  expect(saved(draftOf(document)).details).toEqual(document);
});
