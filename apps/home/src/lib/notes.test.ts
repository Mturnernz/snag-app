import { searchThings } from '@snag/supabase-queries';
import { noteFound, noteOf } from './notes';

const thing = (over: any): any => ({
  id: 't', kind: 'appliance', name: 'Gas water heater', room: 'Kitchen', make: 'Rinnai', model: 'A24',
  serial: null, notes: null, consumables: [], spec: {}, ...over,
});

describe('a note on an item', () => {
  it('is kept apart from where a paint or a tile went', () => {
    expect(noteOf(thing({ notes: ' Kitchen only ' }))).toBe('Kitchen only');
    expect(noteOf(thing({ kind: 'finish', notes: 'Main wall' }))).toBe('');
    expect(noteOf(thing({ kind: 'tile', notes: 'Floor', spec: { note: 'Two boxes in the shed' } }))).toBe('Two boxes in the shed');
  });

  it('is found by the search, on a paint too', () => {
    const list = [
      thing({ id: 'a', notes: 'Supplies the upstairs shower' }),
      thing({ id: 'b', kind: 'finish', notes: 'Main wall', spec: { note: 'Leftover in the shed' } }),
    ];
    expect(searchThings(list, 'upstairs').map((t) => t.id)).toEqual(['a']);
    expect(searchThings(list, 'shed').map((t) => t.id)).toEqual(['b']);
  });

  it('is shown only when it is what matched', () => {
    const one = thing({ notes: 'Supplies the upstairs shower' });
    expect(noteFound(one, 'shower')).toBe('Supplies the upstairs shower');
    expect(noteFound(one, 'rinnai SHOWER')).toBe('Supplies the upstairs shower');
    expect(noteFound(one, 'water')).toBeNull();
    expect(noteFound(thing({}), 'shower')).toBeNull();
  });

  it('shows the part of a long note that matched', () => {
    const found = noteFound(thing({ notes: `${'Plain words here. '.repeat(20)}The isolator is behind the panel. ${'More of it. '.repeat(20)}` }), 'isolator')!;
    expect(found).toContain('isolator');
    expect(found.length).toBeLessThanOrEqual(92);
    expect(found.startsWith('…') && found.endsWith('…')).toBe(true);
  });
});
