import { doneName, dueWords, howOften, overdue, upkeepSections } from './upkeep';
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
    ['late', ['late']], ['now', ['soon']], ['later', ['near', 'far']], ['undated', ['none']],
  ]);
});

it('draws no empty heading', () => {
  expect(upkeepSections([], now)).toEqual([]);
});

it('says how late or how soon in words, and is overdue only once the day has passed', () => {
  expect(dueWords(upkeep({ dueAt: day('2026-11-28') }), now)).toBe('3 days overdue');
  expect(dueWords(upkeep({ dueAt: day('2026-12-01') }), now)).toBe('Due today');
  expect(dueWords(upkeep({ dueAt: day('2027-12-14') }), now)).toBe('Due 14 Dec 2027');
  expect(dueWords(upkeep({ dueAt: null }), now)).toBeNull();
  expect(overdue(upkeep({ dueAt: day('2026-11-30') }), now)).toBe(true);
  expect(overdue(upkeep({ dueAt: day('2026-12-01') }), now)).toBe(false);
});

it('says how often, and what the history calls it', () => {
  expect(howOften(upkeep())).toBe('every 6 months');
  expect(howOften(upkeep({ repeatDays: null }))).toBeNull();
  expect(doneName(upkeep({ description: 'Heat pump service' }))).toBe('Serviced');
  expect(doneName(upkeep({ description: 'Warrant of fitness' }), true)).toBe('Warrant of fitness renewed');
  expect(doneName(upkeep({ description: 'Clear the gutters' }))).toBe('Clear the gutters');
});
