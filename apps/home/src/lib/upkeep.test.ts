import { doneWords, howOften, upkeepSections } from './upkeep';
import { upkeep } from '../test/upkeepFixture';

const now = new Date('2026-12-01T12:00:00+13:00');
const day = (d: string) => new Date(`${d}T00:00:00+13:00`).toISOString();

it('puts what is due first, soonest first, and an undated job last', () => {
  const sections = upkeepSections([
    upkeep({ id: 'far', dueAt: day('2027-05-01') }),
    upkeep({ id: 'none', dueAt: null, repeatDays: null }),
    upkeep({ id: 'soon', dueAt: day('2026-12-06') }),
    upkeep({ id: 'late', dueAt: day('2026-11-01') }),
    upkeep({ id: 'near', dueAt: day('2027-01-01') }),
    upkeep({ id: 'stopped', status: 'done' }),
  ], now);
  expect(sections.map((s) => [s.key, s.data.map((j) => j.id)])).toEqual([
    ['now', ['late', 'soon']], ['later', ['near', 'far']], ['undated', ['none']],
  ]);
});

it('draws no empty heading', () => {
  expect(upkeepSections([], now)).toEqual([]);
});

it('says how often and when it comes round again', () => {
  expect(howOften(upkeep())).toBe('every 6 months');
  expect(howOften(upkeep({ repeatDays: null }))).toBeNull();
  // An Auckland date, not the UTC one.
  expect(doneWords(upkeep({ dueAt: '2027-06-01T00:00:00+12:00' }))).toBe('Done — next due 01/06/2027');
  expect(doneWords(upkeep({ status: 'done' }))).toBe('Done');
});
