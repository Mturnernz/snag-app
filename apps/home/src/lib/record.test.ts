import { document, item } from '../test/documentFixture';
import { upkeep } from '../test/upkeepFixture';
import {
  dateWords, factsOf, historyOf, isWorkDone, itemLine, itemPicture, itemsOf, roomPhotoOf, roomPicture, shutOffsOf,
} from './record';

const role = (id: string, name: string, kind: string, over: object = {}) => item({
  id, name, kind: 'fabric', room: null, make: null, model: null, spec: { role: kind }, createdAt: '2026-01-01', ...over,
});

describe('what is an item', () => {
  const all = [
    item(), role('g', 'Gas', 'shutoff'), role('w', 'Water', 'shutoff'), role('p', 'Pool', 'shutoff'),
    role('f', 'Year built', 'fact'), role('r', 'Photo of Kitchen', 'room', { room: 'Kitchen', photoPaths: ['h/k.jpg'] }),
    // A thing about the building that somebody recorded as an item stays one.
    item({ id: 'x', kind: 'fabric', name: 'Meter box' }),
  ];

  it('leaves out shut-offs, facts and photos of rooms', () => {
    expect(itemsOf(all).map((t) => t.id)).toEqual(['oven', 'x']);
    expect(factsOf(all).map((t) => t.id)).toEqual(['f']);
  });

  it('lists water, power and gas before anything else that turns off', () => {
    expect(shutOffsOf(all).map((t) => t.name)).toEqual(['Water', 'Gas', 'Pool']);
  });

  it('shows a room by its own photo, the newest if two phones each added one', () => {
    const two = [...all, role('r2', 'Photo of Kitchen', 'room', { room: 'Kitchen', photoPaths: ['h/new.jpg'], createdAt: '2026-02-01' })];
    expect(roomPicture('Kitchen', two).path).toBe('h/new.jpg');
    expect(roomPhotoOf(two, 'Laundry')).toBeNull();
    // An item's photo is of the item, never of its room.
    expect(roomPicture('Kitchen', [item({ photoPaths: ['h/oven.jpg'] })]).path).toBeNull();
  });
});

describe('what an item looks like', () => {
  it('is its photo, then a drawing of one, and a paint is its colour', () => {
    expect(itemPicture(item({ photoPaths: ['h/a.jpg'] }))).toMatchObject({ path: 'h/a.jpg' });
    expect(itemPicture(item({ name: 'Bosch dishwasher' })).drawing).toEqual({ name: 'dishwasher' });
    expect(itemPicture(item({ name: 'Trailer' })).drawing).toEqual({ name: 'appliance' });
    expect(itemPicture(item({ kind: 'finish', name: 'Wan White', spec: { hex: '#eae8df' }, photoPaths: ['h/tin.jpg'] })))
      .toMatchObject({ path: null, colour: expect.stringMatching(/eae8df/i) });
  });

  it('says where it is only when nothing better is known, and not in the room itself', () => {
    expect(itemLine(item())).toContain('SF6400');
    const bare = item({ make: null, model: null });
    expect(itemLine(bare)).toBe('Kitchen');
    expect(itemLine(bare, true)).toBe('');
  });
});

describe('history', () => {
  const on = [{ id: 'oven', name: 'Oven' }] as any;
  const work = (over: object = {}) => document({
    id: 'w', kind: 'note', name: 'Serviced', dated: '2026-08-04', photoPaths: [], documentPaths: [], things: on, ...over,
  });

  it('counts a dated note with no pages as work done, and nothing else', () => {
    expect(isWorkDone(work())).toBe(true);
    expect(isWorkDone(work({ dated: null }))).toBe(false);
    expect(isWorkDone(work({ photoPaths: ['h/a.jpg'] }))).toBe(false);
    expect(isWorkDone(work({ things: [] }))).toBe(false);
    expect(isWorkDone(work({ kind: 'receipt' }))).toBe(false);
  });

  it('is newest first, and says one service once', () => {
    const job = upkeep({ description: 'Heat pump service', lastDoneAt: '2026-08-05T00:00:00Z' });
    const thing = item({ installedAt: '2020-03-01' });
    expect(historyOf(thing, [work()], job).map((e) => e.title)).toEqual(['Serviced', 'Installed']);
    expect(historyOf(thing, [], job).map((e) => e.title)).toEqual(['Serviced', 'Installed']);
    // Last year's work is not this year's service.
    expect(historyOf(thing, [work({ dated: '2025-08-04' })], job)).toHaveLength(3);
  });

  it('claims no day that was not given', () => {
    expect(dateWords('2023-11-01')).toBe('November 2023');
    expect(dateWords('2023-11-12')).toBe('12 November 2023');
  });
});

it('draws a tap as a tap, and only a tile as a tile', () => {
  const picture = (over: object) => itemPicture({ kind: 'fitting', name: null, spec: {}, photoPaths: [], ...over } as never);
  expect(picture({ name: 'Sink Tap' }).drawing).toEqual({ name: 'tap' });
  expect(picture({ name: 'Hall light' }).drawing).toEqual({ name: 'light' });
  expect(picture({ name: 'Grab bar' })).toMatchObject({ drawing: null, icon: 'wrench' });
  // Named after what it goes in, and not one.
  expect(picture({ kind: 'consumable', name: 'Dishwasher tablets' }).drawing).toEqual({ name: 'pack' });
  // A finish says so, whatever it is called, and a list draws it as a circle.
  expect(picture({ kind: 'tile', name: 'Shower tile' })).toMatchObject({ drawing: { name: 'tile' }, finish: true });
  expect(picture({ kind: 'finish', name: 'Door' })).toMatchObject({ drawing: null, finish: true });
  expect(picture({ kind: 'tile', spec: { finish: 'Wallpaper', hex: '#abc' } }))
    .toMatchObject({ drawing: null, icon: 'paint', finish: true, colour: '#AABBCC' });
  expect(picture({ name: 'Sink Tap' }).finish).toBeUndefined();
});
