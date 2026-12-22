import {
  assetPickerOrder,
  catalogueSuggestions, describeCycle, describeHouseRoom, documentFileName, documentName,
  formatLooseDate, ghostsForRoom, houseRooms, joinPaintAreas, matchSuggestions, paintAreas,
  parseLooseDate, sameNamedThing, searchThings,
  thingDetailLine, thingHeadline, thingKindGroups, thingSearchText, thingsInArea, wallColour,
  TILE_BULLET_LIMIT,
  roomForThing, suggestRoom, thingsUsedFor,
} from '@snag/supabase-queries';
import type { Thing } from '@snag/shared-types';

// The house record has one job that has to work under pressure: somebody in a
// hardware aisle, on a bad connection, typing a half-remembered noun. These pin
// the three pieces of that — what is searchable, what a card leads with, and
// how an interval is said out loud.

const thing = (over: Partial<Thing>): Thing => ({
  id: 'x', householdId: 'h', propertyId: 'p', kind: 'appliance',
  name: null, room: null, photoPaths: [], documentPaths: [],
  make: null, model: null, serial: null, consumables: [],
  installedAt: null, warrantyUntil: null, serviceDays: null, spec: {}, notes: null,
  createdBy: 'me', createdAt: '2026-09-01T00:00:00Z', updatedAt: '2026-09-01T00:00:00Z',
  propertyName: 'Home', snagCount: 0, openSnagCount: 0,
  ...over,
});

describe('searching the house record', () => {
  it('finds a thing by what it takes, not only by what it is', () => {
    // The load-bearing case. Standing in the aisle holding a dead bulb, the
    // word you have is the fitting — and the fitting is never the name of
    // anything in the house.
    const things = [
      thing({ id: 'lights', name: 'Downlights', consumables: ['GU10 2700K'], room: 'Living room' }),
      thing({ id: 'pump', name: 'Heat pump', model: 'MSZ-AP50VGK', consumables: ['MAC-2360FT'] }),
    ];
    expect(searchThings(things, 'gu10').map((t) => t.id)).toEqual(['lights']);
    expect(searchThings(things, 'MAC-2360').map((t) => t.id)).toEqual(['pump']);
  });

  it('matches every word typed, in any order, ignoring case', () => {
    const things = [
      thing({ id: 'hall', name: 'Walls', make: 'Resene', model: '7BB 83/018', room: 'Hallway', kind: 'finish' }),
      thing({ id: 'trim', name: 'Trim', make: 'Resene', room: 'Hallway', kind: 'finish' }),
    ];
    expect(searchThings(things, 'resene hallway').map((t) => t.id)).toEqual(['hall', 'trim']);
    expect(searchThings(things, 'HALLWAY walls').map((t) => t.id)).toEqual(['hall']);
    // Not a phrase match: the words are somewhere, not next to each other.
    expect(searchThings(things, 'walls resene').map((t) => t.id)).toEqual(['hall']);
  });

  it('searches the per-kind tail as well as the columns', () => {
    // A tint formula is only ever in `spec`, and it is one of the strings most
    // likely to be read off a lid and typed back in.
    const paint = thing({ kind: 'finish', name: 'Walls', spec: { tint: 'BS2 Y12.5 R3.0' } });
    expect(thingSearchText(paint)).toContain('bs2 y12.5 r3.0');
    expect(searchThings([paint], 'y12.5')).toHaveLength(1);
  });

  it('returns everything for an empty or blank query', () => {
    const things = [thing({ id: 'a', name: 'A' }), thing({ id: 'b', name: 'B' })];
    expect(searchThings(things, '')).toHaveLength(2);
    expect(searchThings(things, '   ')).toHaveLength(2);
  });
});

describe('what a card leads with', () => {
  it('shows the name above, and the model number as the answer below', () => {
    const pump = thing({ name: 'Heat pump · indoor', make: 'Mitsubishi', model: 'MSZ-AP50VGK' });
    expect(thingHeadline(pump)).toBe('Heat pump · indoor');
    expect(thingDetailLine(pump)).toBe('Mitsubishi MSZ-AP50VGK');
  });

  it('promotes make and model when there is no name', () => {
    // A photograph of a rating plate with nothing typed yet. "Something in the
    // house" would be true and useless; the plate's own words are better.
    const plate = thing({ make: 'Bosch', model: 'SMS46MI01A' });
    expect(thingHeadline(plate)).toBe('Bosch SMS46MI01A');
    // And the line below does not repeat the headline back.
    expect(thingDetailLine(plate)).toBe('SMS46MI01A');
  });

  it('falls back to the room, then to something honest', () => {
    expect(thingHeadline(thing({ room: 'Garage' }))).toBe('Something in the garage');
    expect(thingHeadline(thing({}))).toBe('Something in the house');
  });
});

describe('saying an interval out loud', () => {
  it('speaks in months and years, never in days', () => {
    expect(describeCycle(180)).toBe('6 months');
    expect(describeCycle(90)).toBe('3 months');
    expect(describeCycle(365)).toBe('year');
    expect(describeCycle(730)).toBe('2 years');
  });

  it('still says something sensible for an interval nobody picked from the rail', () => {
    expect(describeCycle(7)).toBe('week');
    expect(describeCycle(1)).toBe('day');
    expect(describeCycle(45)).toBe('45 days');
  });
});

describe('dates off a rating plate', () => {
  it('accepts every form the label and the person are likely to use', () => {
    // The column is a real `date`. Anything this cannot read reaches Postgres
    // as a 22008 raised inside an RPC — a database error shown to somebody who
    // answered the question correctly.
    expect(parseLooseDate('2019')).toBe('2019-01-01');
    expect(parseLooseDate('2019-11')).toBe('2019-11-01');
    expect(parseLooseDate('11/2019')).toBe('2019-11-01');
    expect(parseLooseDate('Nov 2019')).toBe('2019-11-01');
    expect(parseLooseDate('November 2019')).toBe('2019-11-01');
    expect(parseLooseDate('nov. 2019')).toBe('2019-11-01');
    expect(parseLooseDate('2019-11-08')).toBe('2019-11-08');
    expect(parseLooseDate('8 Nov 2019')).toBe('2019-11-08');
  });

  it('clears on empty, and says it cannot tell rather than guessing', () => {
    expect(parseLooseDate('')).toBeNull();
    expect(parseLooseDate('   ')).toBeNull();
    // Undefined is "keep what they typed and say why" — never a wrong date
    // stored silently.
    expect(parseLooseDate('sometime in the winter')).toBeUndefined();
    expect(parseLooseDate('Smarch 2019')).toBeUndefined();
  });

  it('reads a stored date back the way the plate says it', () => {
    expect(formatLooseDate('2019-11-01')).toBe('Nov 2019');
    expect(formatLooseDate('2019-01-01')).toBe('Jan 2019');
    // A day that somebody actually gave is shown; the first of the month is
    // what a month-only answer is stored as, so showing it back would invent
    // a precision nobody offered.
    expect(formatLooseDate('2019-11-08')).toBe('8 Nov 2019');
    expect(formatLooseDate(null)).toBe('');
  });

  it('round-trips what it accepted', () => {
    for (const typed of ['Nov 2019', '11/2019', '2019-11']) {
      expect(formatLooseDate(parseLooseDate(typed) as string)).toBe('Nov 2019');
    }
  });
});

describe('what a room still shows', () => {
  // The furniture the House tab arrives holding. The rule these protect is the
  // one the whole design rests on: a ghost is never a row, so it must vanish
  // the moment a real one exists — an app that keeps nagging about the
  // dishwasher you just recorded is an app that gets ignored.
  const inRoom = (room: string, name: string) => thing({ id: name, room, name });

  it('offers what a New Zealand kitchen has, and stops offering what is recorded', () => {
    const ghosts = ghostsForRoom('Kitchen', [inRoom('Kitchen', 'Dishwasher')], []);
    const names = ghosts.map((g) => g.name);
    expect(names).toContain('Rangehood');
    expect(names).toContain('Oven');
    expect(names).not.toContain('Dishwasher');
  });

  it('counts a thing filed under a longer name as having answered the prompt', () => {
    // Somebody who files it as "Bosch dishwasher" has plainly dealt with the
    // Dishwasher prompt. Leaving the ghost up is the app failing to notice work
    // that was done, which is worse than the occasional early hide — that costs
    // one tap on the +, and a permanent nag costs the screen.
    const ghosts = ghostsForRoom('Kitchen', [inRoom('Kitchen', 'Bosch dishwasher')], []);
    expect(ghosts.map((g) => g.name)).not.toContain('Dishwasher');
  });

  it('does not let a thing in one room answer another room\'s prompt', () => {
    const ghosts = ghostsForRoom('Kitchen', [inRoom('Laundry', 'Dishwasher')], []);
    expect(ghosts.map((g) => g.name)).toContain('Dishwasher');
  });

  it('drops what this house hasn\'t got, case and spacing aside', () => {
    const ghosts = ghostsForRoom('Laundry', [], [
      { propertyId: 'p', room: 'Laundry', name: '  dryer  ' },
    ]);
    expect(ghosts.map((g) => g.name)).not.toContain('Dryer');
    expect(ghosts.map((g) => g.name)).toContain('Washing machine');
  });

  it('offers nothing for Elsewhere, whose whole point is being nowhere', () => {
    // The escape hatch in the location seed. Suggesting the contents of a room
    // that means "somewhere else" is nonsense — and it is listed in the
    // catalogue as deliberately empty rather than left out, which is what tells
    // it apart from a room somebody added.
    expect(ghostsForRoom('Elsewhere', [], [])).toEqual([]);
  });

  it('offers paint in a room nobody catalogued, so it is not invisible', () => {
    // A conservatory, a study, a movie room. Every room in every house has
    // walls, and a room created with nothing to show would not be drawn at all
    // — a section with no things and no ghosts does not render, so somebody
    // would add a room and watch nothing happen.
    expect(ghostsForRoom('Conservatory', [], []).map((g) => g.name)).toEqual(['Paint']);
    expect(ghostsForRoom('Movie room', [], []).map((g) => g.name)).toEqual(['Paint']);
    // And it behaves like any other paint prompt once one is recorded.
    const painted = [thing({ id: 'a', room: 'Study', kind: 'finish', name: 'Resene Rakaia' })];
    expect(ghostsForRoom('Study', painted, [])).toEqual([]);
  });

  it('only ever suggests kinds the app can actually describe', () => {
    // Suggesting a toby or a bulb fitting before `fabric` and `fitting` are
    // built would open a walkthrough that ends on a spec sheet with the wrong
    // words on it — a prompt that becomes a dead end.
    for (const room of ['Kitchen', 'Bathroom', 'Living room', 'Garage', 'Outside']) {
      for (const suggestion of ghostsForRoom(room, [], [])) {
        expect(['appliance', 'finish']).toContain(suggestion.kind);
      }
    }
  });
});

describe('paint, of which a room has several', () => {
  // A room has one rangehood and a name for it. A room has as many paints as it
  // has surfaces, and their names are colours — so the paint prompt behaves
  // differently from every other suggestion, and these pin how.
  const paint = (over: Partial<Thing>) => thing({ kind: 'finish', ...over });

  it('prompts once per room, in general terms', () => {
    const names = ghostsForRoom('Bathroom', [], []).map((g) => g.name);
    expect(names).toContain('Paint');
    expect(names.filter((n) => n === 'Paint')).toHaveLength(1);
  });

  it('stops prompting as soon as any paint in that room is recorded', () => {
    // Neither "Half Spanish White" nor "Quarter Alabaster" contains the word
    // "Paint", so a name match would leave the prompt sitting under two
    // recorded paints — the app failing to notice work already done.
    const recorded = [
      paint({ id: 'a', room: 'Bathroom', name: 'Half Spanish White', notes: 'Main wall' }),
      paint({ id: 'b', room: 'Bathroom', name: 'Quarter Alabaster', notes: 'Windows' }),
    ];
    expect(ghostsForRoom('Bathroom', recorded, []).map((g) => g.name)).not.toContain('Paint');
    // And it is per room: the bathroom being painted says nothing about the kitchen.
    expect(ghostsForRoom('Kitchen', recorded, []).map((g) => g.name)).toContain('Paint');
  });

  it('is not answered by an appliance in the same room', () => {
    const recorded = [thing({ id: 'a', room: 'Bathroom', name: 'Extractor fan' })];
    expect(ghostsForRoom('Bathroom', recorded, []).map((g) => g.name)).toContain('Paint');
  });

  it('leads with the colour, because that is the answer somebody came for', () => {
    const wall = paint({
      name: 'Half Spanish White', make: 'Resene', model: '7BB 83/018', notes: 'Main wall',
    });
    expect(thingHeadline(wall)).toBe('Half Spanish White');
    expect(thingDetailLine(wall)).toBe('Resene 7BB 83/018');
  });

  it('finds a colour by its code as readily as its name', () => {
    const bathroom = [
      paint({ id: 'a', room: 'Bathroom', name: 'Half Spanish White', model: '7BB 83/018' }),
      paint({ id: 'b', room: 'Bathroom', name: 'Quarter Alabaster', model: 'N93-002-072' }),
    ];
    expect(searchThings(bathroom, 'alabaster').map((t) => t.id)).toEqual(['b']);
    expect(searchThings(bathroom, '7BB').map((t) => t.id)).toEqual(['a']);
  });
});

describe('picking something to add, when the house is not laid out like the catalogue', () => {
  // The room's own list is what most taps hit. The rest of the house's
  // vocabulary is what makes a study with a heat pump in it — or a flat with
  // the washing machine in the bathroom — an ordinary house rather than one
  // the app refuses to describe.
  it('offers every name the catalogue knows, once each', () => {
    const all = catalogueSuggestions();
    const names = all.map((one) => one.name);
    expect(new Set(names).size).toBe(names.length);
    // Paint is in nearly every room and Smoke alarm in three; both appear once.
    expect(names.filter((n) => n === 'Paint')).toHaveLength(1);
    expect(names.filter((n) => n === 'Smoke alarm')).toHaveLength(1);
    // And it reaches across rooms, so a bedroom can offer a dishwasher.
    expect(names).toEqual(expect.arrayContaining(['Dishwasher', 'Washing machine', 'Wood burner']));
  });

  it('only ever carries kinds the app can describe', () => {
    for (const one of catalogueSuggestions()) {
      expect(['appliance', 'finish']).toContain(one.kind);
    }
  });

  it('narrows on part of a word, in any case', () => {
    const all = catalogueSuggestions();
    // Substring, not prefix — and "wash" is inside "Dishwasher" too, which is
    // the right answer rather than a near miss: somebody typing it may well
    // mean either, and a short list costs nothing to read past.
    expect(matchSuggestions(all, 'wash').map((o) => o.name).sort()).toEqual([
      'Dishwasher', 'Washing machine',
    ]);
    expect(matchSuggestions(all, 'HEAT').map((o) => o.name)).toEqual(
      expect.arrayContaining(['Heat pump · indoor', 'Heat pump head'])
    );
    // Matching anywhere, not only at the start — nobody searching for the
    // rangehood types "range" and then gives up because it is a "hood".
    expect(matchSuggestions(all, 'hood').map((o) => o.name)).toContain('Rangehood');
  });

  it('returns everything for a blank query, and nothing for a miss', () => {
    const all = catalogueSuggestions();
    expect(matchSuggestions(all, '')).toHaveLength(all.length);
    expect(matchSuggestions(all, '   ')).toHaveLength(all.length);
    // The miss is the interesting case: it is what puts "Add it yourself" on
    // screen rather than an empty list and a dead end.
    expect(matchSuggestions(all, 'wine fridge')).toEqual([]);
  });
});

// A document's filename is its label. The storage key keeps it for that reason
// alone — a paperwork list of UUIDs answers nothing, and "which manual" is the
// entire question somebody has when they open this.
describe('attached documents', () => {
  it('keeps the original name in the key, under the household folder', () => {
    const key = documentFileName('house-1', 'Rangehood manual.pdf');
    // Segment one is the only thing the storage policy reads, so it has to be
    // the household and nothing else.
    expect(key.startsWith('house-1/docs/')).toBe(true);
    expect(key.endsWith('Rangehood manual.pdf')).toBe(true);
  });

  it('reads the name back off the key', () => {
    const key = documentFileName('house-1', 'Rangehood manual.pdf');
    expect(documentName(key)).toBe('Rangehood manual.pdf');
  });

  it('keeps hyphens in a name rather than mistaking them for the prefix', () => {
    // The prefix is digits-digits-; a name that merely contains hyphens must
    // survive it, or "CS2-600-1 manual.pdf" loses its model number.
    const key = documentFileName('house-1', 'CS2-600-1 manual.pdf');
    expect(documentName(key)).toBe('CS2-600-1 manual.pdf');
  });

  it('gives two files uploaded together different keys', () => {
    // Uploads are upsert: false, so a collision is a failure, not an overwrite.
    const a = documentFileName('house-1', 'manual.pdf');
    const b = documentFileName('house-1', 'manual.pdf');
    expect(a).not.toBe(b);
  });

  it('strips characters a storage key cannot carry', () => {
    const key = documentFileName('house-1', 'recei/pt?2019.pdf');
    expect(documentName(key)).toBe('receipt2019.pdf');
    expect(key.split('/').length).toBe(3);
  });

  it('leaves a name alone when it was never given our prefix', () => {
    expect(documentName('house-1/docs/manual.pdf')).toBe('manual.pdf');
    expect(documentName('manual.pdf')).toBe('manual.pdf');
  });

  it('falls back rather than minting a key with no name at all', () => {
    expect(documentName(documentFileName('house-1', '???'))).toBe('document.pdf');
  });
});

// The offer the capture sheet makes after the room has been answered. A house
// holds tens of things and a snag is about one of them, so "only this room" is
// the whole feature — offering the lot turns a two-second tag into a search.

describe('what a snag can be said to be about', () => {
  it('offers the room that was tagged and no other', () => {
    const found = thingsInArea([
      thing({ id: 'a', name: 'Dishwasher', room: 'Kitchen' }),
      thing({ id: 'b', name: 'Dryer', room: 'Laundry' }),
      thing({ id: 'c', name: 'Rangehood', room: 'Kitchen' }),
    ], 'Kitchen');
    expect(found.map((t) => t.id)).toEqual(['a', 'c']);
  });

  // "Whole house" is not a room; it is where a thing belonging to the place
  // rather than to a room in it lives, on both tables, as null.
  it('offers the place-wide things to a snag with no room', () => {
    const found = thingsInArea([
      thing({ id: 'a', name: 'Switchboard', room: null }),
      thing({ id: 'b', name: 'Dishwasher', room: 'Kitchen' }),
    ], null);
    expect(found.map((t) => t.id)).toEqual(['a']);
  });

  it('is empty for a room with nothing recorded in it, which removes the step', () => {
    expect(thingsInArea([thing({ name: 'Dishwasher', room: 'Kitchen' })], 'Roof')).toEqual([]);
  });

  // A rail somebody scans for a noun should be in the order of the nouns.
  it('is in the order of what the chips will say, not of when they were added', () => {
    const found = thingsInArea([
      thing({ id: 'a', name: 'Rangehood', room: 'Kitchen' }),
      thing({ id: 'b', make: 'Bosch', model: 'SMS46MI01A', room: 'Kitchen' }),
      thing({ id: 'c', name: 'Dishwasher', room: 'Kitchen' }),
    ], 'Kitchen');
    expect(found.map(thingHeadline)).toEqual(['Bosch SMS46MI01A', 'Dishwasher', 'Rangehood']);
  });
});

// ------------------------------------------------------- the picker's order
//
// Three bands, each earning its place by how likely the next tap is: what is
// already linked (so amending is never a hunt), then the job's room (the best
// guess the row carries), then the rest of the house — because a picker that
// only ever offers the room insists houses are laid out the way a catalogue
// thinks, which is the argument the walkthrough's step two already makes.

describe('assetPickerOrder', () => {
  const t = (id: string, name: string, room: string | null): Thing => ({
    id, householdId: 'h', propertyId: 'p', kind: 'appliance', name, room,
    photoPaths: [], make: null, model: null, serial: null, consumables: [],
    documentPaths: [], installedAt: null, warrantyUntil: null, serviceDays: null,
    spec: {}, notes: null, createdBy: 'me', createdAt: '', updatedAt: '',
    propertyName: 'Home', snagCount: 0, openSnagCount: 0,
  });

  const all = [
    t('a', 'Washing machine', 'Laundry'),
    t('b', 'Dishwasher', 'Kitchen'),
    t('c', 'Alarm', 'Hallway'),
    t('d', 'Rangehood', 'Kitchen'),
  ];

  it('pins what is already linked, whatever room it is in', () => {
    expect(assetPickerOrder(all, ['a'], 'Kitchen').map((one) => one.id)[0]).toBe('a');
  });

  it('puts the job’s room next, then everything else', () => {
    expect(assetPickerOrder(all, [], 'Kitchen').map((one) => one.id))
      .toEqual(['b', 'd', 'c', 'a']);
  });

  it('offers the whole house rather than only the room', () => {
    expect(assetPickerOrder(all, [], 'Kitchen')).toHaveLength(all.length);
  });

  it('is alphabetical inside a band, because a card is read rather than ranked', () => {
    expect(assetPickerOrder(all, [], null).map((one) => one.name))
      .toEqual(['Alarm', 'Dishwasher', 'Rangehood', 'Washing machine']);
  });

  it('matches a room whatever its case', () => {
    expect(assetPickerOrder(all, [], 'kitchen').map((one) => one.id)[0]).toBe('b');
  });
});

describe('the rooms the House tab shows', () => {
  // The tab is a grid of rooms, each opening a page of its own. The grid leads
  // with the rooms holding the most — it is an index read to find where the
  // record is — while ties keep the seeded order the List tab uses, Whole house
  // stays last and bare, and a ghost is never counted as a row.
  const at = (id: string, name: string, room: string | null, kind: Thing['kind'] = 'appliance') =>
    thing({ id, name, room, kind });

  it('leads with the room holding the most', () => {
    const things = [
      at('a', 'Dryer', 'Laundry'),
      at('b', 'Oven', 'Kitchen'), at('c', 'Dishwasher', 'Kitchen'), at('d', 'Rangehood', 'Kitchen'),
      at('e', 'Stain', 'Deck', 'finish'), at('f', 'Heater', 'Deck'),
    ];
    expect(houseRooms(['Laundry', 'Deck', 'Kitchen'], things, []).map((r) => r.name))
      .toEqual(['Kitchen', 'Deck', 'Laundry']);
  });

  it('counts every kind, not only appliances', () => {
    // A guest room with three paints is three things recorded, the same as a
    // laundry with three machines.
    const things = [
      at('a', 'Dryer', 'Laundry'),
      at('b', 'Alabaster', 'Guest room', 'finish'), at('c', 'Ceiling White', 'Guest room', 'finish'),
    ];
    expect(houseRooms(['Laundry', 'Guest room'], things, []).map((r) => r.name))
      .toEqual(['Guest room', 'Laundry']);
  });

  it('keeps the seeded order in a tie, and puts a room the vocabulary lost after it', () => {
    const things = [at('a', 'Kettle', 'Sleepout'), at('b', 'Dryer', 'Laundry'), at('c', 'Stain', 'Deck', 'finish')];
    expect(houseRooms(['Laundry', 'Deck'], things, []).map((r) => r.name))
      .toEqual(['Laundry', 'Deck', 'Sleepout']);
  });

  it('sinks the rooms with nothing recorded, still in seeded order', () => {
    expect(houseRooms(['Garage', 'Laundry', 'Deck'], [at('a', 'Stain', 'Deck', 'finish')], []).map((r) => r.name))
      .toEqual(['Deck', 'Garage', 'Laundry']);
  });

  it('keeps Whole house last even when it holds the most', () => {
    const things = [at('a', 'Alarm', null), at('b', 'Meter', null), at('c', 'Dryer', 'Laundry')];
    expect(houseRooms(['Laundry'], things, []).map((r) => r.name)).toEqual(['Laundry', 'Whole house']);
  });

  it('puts Whole house last, and never furnishes it', () => {
    const rooms = houseRooms(['Laundry'], [at('a', 'Alarm', null)], []);
    expect(rooms.map((r) => r.name)).toEqual(['Laundry', 'Whole house']);
    expect(rooms[1]).toMatchObject({ room: null, ghosts: [] });
  });

  it('leaves out a room with nothing recorded and nothing to suggest', () => {
    expect(houseRooms(['Elsewhere', 'Under the house'], [], [])).toEqual([]);
  });

  it('draws a room somebody added, because it still has walls', () => {
    expect(houseRooms(['Garden shed'], [], [])[0].ghosts.map((g) => g.name)).toEqual(['Paint']);
  });

  it('lists what is recorded in the order of its headlines', () => {
    const things = [at('a', 'Washing machine', 'Laundry'), at('b', 'Dryer', 'Laundry')];
    expect(houseRooms(['Laundry'], things, [])[0].recorded.map((t) => t.name))
      .toEqual(['Dryer', 'Washing machine']);
  });
});

describe('what a room tile says', () => {
  const at = (id: string, name: string, room: string) => thing({ id, name, room });

  // A tile carries no count since October 2026: "2 of 8" read as a score.
  it('says no count at all', () => {
    const [laundry] = houseRooms(['Laundry'], [at('a', 'Dryer', 'Laundry')], []);
    expect(describeHouseRoom(laundry)).not.toHaveProperty('count');
  });

  it('names what is recorded, and only that, once anything is', () => {
    const [laundry] = houseRooms(['Laundry'], [at('a', 'Dryer', 'Laundry')], []);
    expect(describeHouseRoom(laundry)).toMatchObject({ lines: ['Dryer'], suggested: false });
  });

  it('lists in the order the room page does — appliances, then paint', () => {
    const [kitchen] = houseRooms(['Kitchen'], [
      thing({ id: 'p', name: 'Alabaster', room: 'Kitchen', kind: 'finish' }),
      at('o', 'Oven', 'Kitchen'),
      at('d', 'Dishwasher', 'Kitchen'),
    ], []);
    expect(describeHouseRoom(kitchen).lines).toEqual(['Dishwasher', 'Oven', 'Alabaster']);
  });

  it('stops at four, and says more was cut off', () => {
    const names = ['Chest freezer', 'Cooktop', 'Dishwasher', 'Fridge', 'Microwave'];
    const [kitchen] = houseRooms(['Kitchen'], names.map((n, i) => at(`${i}`, n, 'Kitchen')), []);
    const tile = describeHouseRoom(kitchen);
    expect(TILE_BULLET_LIMIT).toBe(4);
    expect(tile.lines).toEqual(names.slice(0, 4));
    expect(tile.truncated).toBe(true);
  });

  it('is not cut off at exactly four', () => {
    const names = ['Chest freezer', 'Cooktop', 'Dishwasher', 'Fridge'];
    const [kitchen] = houseRooms(['Kitchen'], names.map((n, i) => at(`${i}`, n, 'Kitchen')), []);
    expect(describeHouseRoom(kitchen).truncated).toBe(false);
  });

  it('lists suggestions only while nothing is recorded, and says they are', () => {
    const [garage] = houseRooms(['Garage'], [], []);
    const tile = describeHouseRoom(garage);
    expect(tile.suggested).toBe(true);
    expect(tile.lines).toContain('Lawnmower');
    expect(tile.wall).toBeNull();
  });

  it('is painted in the main wall colour', () => {
    const [hall] = houseRooms(['Hallway'], [
      thing({ id: 'w', name: 'Wan White', room: 'Hallway', kind: 'finish', notes: 'Main wall', spec: { hex: '#E4E2DC' } }),
    ], []);
    expect(describeHouseRoom(hall).wall).toBe('#E4E2DC');
  });

  it('never paints Whole house, which has no walls', () => {
    const rooms = houseRooms([], [
      thing({ id: 'w', name: 'Wan White', room: null, kind: 'finish', notes: 'Main wall', spec: { hex: '#E4E2DC' } }),
    ], []);
    expect(rooms[0].name).toBe('Whole house');
    expect(describeHouseRoom(rooms[0]).wall).toBeNull();
  });
});

describe('where a paint went', () => {
  it('reads the one line as a list, however it was written', () => {
    expect(paintAreas('Main wall · Ceiling')).toEqual(['Main wall', 'Ceiling']);
    expect(paintAreas('Main wall, ceiling; doors\nskirting')).toEqual(['Main wall', 'ceiling', 'doors', 'skirting']);
    expect(paintAreas('Main wall and ceiling')).toEqual(['Main wall and ceiling']);
  });

  it('has nothing to say about an empty line', () => {
    expect(paintAreas(null)).toEqual([]);
    expect(paintAreas('  ')).toEqual([]);
    expect(paintAreas(' · , ')).toEqual([]);
  });

  it('writes the list back as one line, and nothing as nothing', () => {
    expect(joinPaintAreas(['Main wall', ' Ceiling '])).toBe('Main wall · Ceiling');
    expect(joinPaintAreas(['', ' '])).toBeNull();
    expect(joinPaintAreas([])).toBeNull();
  });

  it('round-trips', () => {
    const areas = ['Main wall', 'Ceiling', 'Architraves'];
    expect(paintAreas(joinPaintAreas(areas))).toEqual(areas);
  });
});

describe('the colour of a room', () => {
  const paint = (id: string, notes: string | null, hex?: string) =>
    thing({ id, name: `Paint ${id}`, kind: 'finish', room: 'Bedroom', notes, spec: hex ? { hex } : {} });

  it('is the main wall before any other wall', () => {
    expect(wallColour([paint('a', 'Walls', '#111111'), paint('b', 'Main wall', '#E4E2DC')])).toBe('#E4E2DC');
  });

  it('reads the note in any case, one wall or several', () => {
    expect(wallColour([paint('a', 'Main Walls', 'dfdad0')])).toBe('#DFDAD0');
    expect(wallColour([paint('a', 'walls', '#abc')])).toBe('#AABBCC');
  });

  it('is never a feature wall, a ceiling or the joinery', () => {
    // A white bedroom with one forest-green wall is a white room.
    expect(wallColour([paint('a', 'Feature wall', '#405341')])).toBeNull();
    expect(wallColour([paint('a', 'Ceiling', '#FFFFFF'), paint('b', 'Joinery', '#F4F3EF')])).toBeNull();
    expect(wallColour([paint('a', 'Window frames', '#F4F3EF')])).toBeNull();
    expect(wallColour([paint('a', null, '#F4F3EF')])).toBeNull();
  });

  it('reads each place a paint went on its own', () => {
    // The walls and a feature wall is still the walls; it was the word
    // "feature" anywhere in the line that used to rule it out.
    expect(wallColour([paint('a', 'Walls · Feature wall', '#E4E2DC')])).toBe('#E4E2DC');
    expect(wallColour([paint('a', 'Ceiling · Main wall', '#E4E2DC')])).toBe('#E4E2DC');
    expect(wallColour([paint('a', 'Feature wall · Ceiling', '#405341')])).toBeNull();
  });

  it('draws nothing rather than a guess', () => {
    expect(wallColour([paint('a', 'Main wall')])).toBeNull();
    expect(wallColour([paint('a', 'Main wall', 'greenish')])).toBeNull();
  });

  it('comes from a paint, never an appliance', () => {
    expect(wallColour([
      thing({ id: 'x', name: 'Heat pump', kind: 'appliance', notes: 'Main wall', spec: { hex: '#FFFFFF' } }),
    ])).toBeNull();
  });
});

describe("a room's things by kind", () => {
  it('puts a tile with paint rather than with the appliances', () => {
    const groups = thingKindGroups([
      thing({ id: 'a', name: 'Oven' }),
      thing({ id: 'b', name: 'Floor tile', kind: 'tile' }),
      thing({ id: 'c', name: 'Wan White', kind: 'finish' }),
    ]);
    expect(groups.map((g) => [g.title, g.things.map((t) => t.id)])).toEqual([
      ['Appliances', ['a']],
      ['Paint and finishes', ['b', 'c']],
    ]);
  });

  it('draws no heading over nothing', () => {
    expect(thingKindGroups([thing({ id: 'a', kind: 'finish' })]).map((g) => g.key)).toEqual(['finishes']);
    expect(thingKindGroups([])).toEqual([]);
  });

  it('keeps the kinds nobody can add yet together, and only when one exists', () => {
    const groups = thingKindGroups([thing({ id: 'a', kind: 'fitting' }), thing({ id: 'b', kind: 'contact' })]);
    expect(groups.map((g) => g.title)).toEqual(['Other']);
  });
});

describe('a name the room already has', () => {
  // The walkthrough warns with this above *Add it* — never a lock. The second
  // weed killer in the Garage was recorded because the first looked lost.
  const garage = [
    thing({ id: 'wk', room: 'Garage', name: 'Weed Killer' }),
    thing({ id: 'sa', room: 'Hallway', name: 'Smoke alarm' }),
    thing({ id: 'hp', room: null, name: 'Hot water cylinder' }),
  ];

  it('finds the same name in the same room, past case and spacing', () => {
    expect(sameNamedThing(garage, 'Garage', 'weed killer')?.id).toBe('wk');
    expect(sameNamedThing(garage, 'Garage', '  Weed   KILLER ')?.id).toBe('wk');
  });

  it('says nothing about another room', () => {
    expect(sameNamedThing(garage, 'Garden Shed', 'Weed Killer')).toBeNull();
    expect(sameNamedThing(garage, 'Garage', 'Smoke alarm')).toBeNull();
  });

  it('never matches on part of a name', () => {
    // A warning that fires on ordinary work is one people learn to read past.
    expect(sameNamedThing(garage, 'Hallway', 'Smoke alarm 2')).toBeNull();
    expect(sameNamedThing(garage, 'Garage', 'Weed')).toBeNull();
  });

  it('reads a null room as Whole house, as the row does', () => {
    expect(sameNamedThing(garage, null, 'hot water cylinder')?.id).toBe('hp');
    expect(sameNamedThing(garage, 'Garage', 'Hot water cylinder')).toBeNull();
  });

  it('has nothing to say about a thing with no name yet', () => {
    expect(sameNamedThing([thing({ room: 'Garage', name: null })], 'Garage', '')).toBeNull();
  });
});

describe('the room a photo suggests', () => {
  const seeded = ['Kitchen', 'Laundry', 'Master bedroom'];

  it('reads the catalogue backwards where it names one room', () => {
    expect(roomForThing('Oven', seeded)).toBe('Kitchen');
    expect(roomForThing('Dryer', seeded)).toBe('Laundry');
    expect(roomForThing('Bosch dishwasher', seeded)).toBe('Kitchen');
  });

  it('says nothing where the catalogue names several rooms, even if the place has only one of them', () => {
    expect(roomForThing('Smoke alarm', seeded)).toBeNull();
    expect(roomForThing('Heat pump head', ['Master bedroom'])).toBeNull();
  });

  it('never answers paint, which is in every room', () => {
    expect(roomForThing('Paint', seeded)).toBeNull();
  });

  it('only ever names a room the place has, in its own spelling', () => {
    expect(roomForThing('Oven', ['Laundry'])).toBeNull();
    expect(roomForThing('Oven', ['kitchen'])).toBe('kitchen');
    expect(roomForThing('Weed killer', ['Kitchen', 'Outside'])).toBe('Outside');
    expect(roomForThing('Weed killer', ['Outside', 'Garage'])).toBe('Garage');
    expect(roomForThing('Weed killer', ['Kitchen'])).toBeNull();
  });

  it('knows the things the catalogue never suggests', () => {
    expect(roomForThing('Dishwasher tablets', seeded)).toBe('Kitchen');
    expect(roomForThing('Microwave', seeded)).toBe('Kitchen');
  });

  it('matches whole words, never inside one', () => {
    expect(roomForThing('Ovenproof dish', seeded)).toBeNull();
  });

  it('takes the reader’s room when the place has it, and falls back to the name', () => {
    expect(suggestRoom({ name: 'Thing', kind: 'appliance', room: 'laundry room' }, seeded)).toBe('Laundry');
    expect(suggestRoom({ name: 'Oven', kind: 'appliance', room: 'Garage' }, seeded)).toBe('Kitchen');
    expect(suggestRoom({ name: null, kind: null, room: 'Garage' }, seeded)).toBeNull();
    expect(suggestRoom(null, seeded)).toBeNull();
  });
});

describe('what a pack says it is for', () => {
  const dishwasher = thing({ id: 'd', name: 'Bosch dishwasher', room: 'Kitchen' });
  const head1 = thing({ id: 'h1', name: 'Heat pump head', room: 'Lounge' });
  const head2 = thing({ id: 'h2', name: 'Heat pump head', room: 'Master bedroom' });
  const tabs = thing({ id: 't', name: 'Dishwasher tablets', kind: 'consumable' });
  const all = [dishwasher, head1, head2, tabs];

  it('finds the appliances the pack names, past a plural', () => {
    expect(thingsUsedFor('dishwashers', all).map((t) => t.id)).toEqual(['d']);
    expect(thingsUsedFor('For all heat pumps', all).map((t) => t.id)).toEqual(['h1', 'h2']);
  });

  it('never offers another consumable, nor anything when the pack says nothing', () => {
    expect(thingsUsedFor('dishwasher tablets', [tabs])).toEqual([]);
    expect(thingsUsedFor(null, all)).toEqual([]);
    expect(thingsUsedFor('for all', all)).toEqual([]);
  });

  it('matches whole words, never inside one', () => {
    expect(thingsUsedFor('lawns and paths', all)).toEqual([]);
  });

  it('gives consumables a heading of their own on a room’s page', () => {
    expect(thingKindGroups([dishwasher, tabs]).map((g) => g.key)).toEqual(['appliances', 'consumables']);
  });
});
