import { findThings, searchExamples } from './searchExamples';

const thing = (over: any): any => ({
  id: 't', kind: 'appliance', name: 'Oven', room: 'Kitchen', make: null, model: null,
  serial: null, notes: null, consumables: [], spec: {}, ...over,
});
const paper = (over: any): any => ({
  id: 'd', kind: 'council', name: 'Deck', fromName: null, dated: null, notes: null,
  wholeHouse: true, things: [], rooms: [], ...over,
});

describe('the examples in the search bar', () => {
  it('offers only what finds something', () => {
    expect(searchExamples([], [])).toEqual([]);
    expect(searchExamples([thing({})], [])).toEqual(['Kitchen']);
    expect(searchExamples(
      [thing({}), thing({ id: 'p', kind: 'finish', name: 'Half Spanish White', room: 'Hallway' })],
      [paper({}), paper({ id: 'e', kind: 'plan', name: 'Stage 1' })],
    )).toEqual(['Kitchen', 'Council consent', 'House plans', 'Paint colour']);
  });

  it('stops at six', () => {
    const rooms = ['Kitchen', 'Bathroom'].map((room) => thing({ id: room, room, name: 'Dishwasher' }));
    const papers = ['council', 'plan', 'warranty', 'insurance', 'receipt'].map((kind) => paper({ id: kind, kind }));
    expect(searchExamples(rooms, papers)).toHaveLength(6);
  });

  it('finds a paint by the word paint, in the room asked for', () => {
    const list = [
      thing({ id: 'a', kind: 'finish', name: 'Alabaster', room: 'Kitchen' }),
      thing({ id: 'b', kind: 'finish', name: 'Alabaster', room: 'Bathroom' }),
      thing({ id: 'c' }),
    ];
    expect(findThings(list, 'paint').map((t) => t.id)).toEqual(['a', 'b']);
    expect(findThings(list, 'kitchen paint').map((t) => t.id)).toEqual(['a']);
    expect(findThings(list, 'oven').map((t) => t.id)).toEqual(['c']);
  });
});
