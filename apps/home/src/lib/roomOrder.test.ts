import { arrangeRooms, gridSlots, moveKey, readRoomOrder, roomRank, saveRoomOrder, slotAt } from './roomOrder';

const rooms = (...names: string[]) => names.map((name) => ({ key: name, name }));
const names = (list: { name: string }[]) => list.map((room) => room.name);

describe('the usual order', () => {
  it('is kitchen, laundry, bathrooms, bedrooms, garage, then the rest as the home has them', () => {
    expect(names(arrangeRooms(rooms(
      'Outside', 'Garage', 'Bedroom 2', 'Living room', 'Ensuite', 'Dining room', 'Master bedroom', 'Laundry', 'Toilet', 'Kitchen',
    ), null))).toEqual([
      'Kitchen', 'Laundry', 'Ensuite', 'Toilet', 'Bedroom 2', 'Master bedroom', 'Garage', 'Outside', 'Living room', 'Dining room',
    ]);
  });

  it('does not take a pantry for the kitchen', () => {
    expect(roomRank('Pantry')).toBeGreaterThan(roomRank('Garage'));
    expect(roomRank('Downstairs kitchen')).toBe(0);
  });
});

describe('an order somebody made', () => {
  it('is kept, and a room it has never seen goes where it usually would', () => {
    const all = rooms('Kitchen', 'Laundry', 'Bathroom', 'Garage', 'Outside');
    expect(names(arrangeRooms(all, ['Garage', 'Kitchen', 'Laundry', 'Outside'])))
      .toEqual(['Garage', 'Kitchen', 'Laundry', 'Bathroom', 'Outside']);
  });

  it('drops a room that has gone', () => {
    expect(names(arrangeRooms(rooms('Kitchen'), ['Shed', 'Kitchen']))).toEqual(['Kitchen']);
  });

  it('is remembered for one home and not another, and rubbish is no order at all', async () => {
    await saveRoomOrder('p', ['b', 'a']);
    expect(await readRoomOrder('p')).toEqual(['b', 'a']);
    expect(await readRoomOrder('q')).toBeNull();
    await saveRoomOrder('p', [1] as any);
    expect(await readRoomOrder('p')).toBeNull();
  });
});

it('moves one, and stops at either end', () => {
  expect(moveKey(['a', 'b', 'c'], 'c', 0)).toEqual(['c', 'a', 'b']);
  expect(moveKey(['a', 'b', 'c'], 'a', 9)).toEqual(['b', 'c', 'a']);
});

it('places the first across the page and finds the tile under a finger', () => {
  const slots = gridSlots(4, true, 300, 100, 180, 20);
  expect(slots).toEqual([
    { x: 0, y: 0, w: 300, h: 180 }, { x: 0, y: 200, w: 150, h: 100 },
    { x: 150, y: 200, w: 150, h: 100 }, { x: 0, y: 320, w: 150, h: 100 },
  ]);
  expect(slotAt(slots, 200, 250)).toBe(2);
  expect(slotAt(slots, 200, -50)).toBe(0);
  expect(slotAt(slots, 60, 900)).toBe(3);
});
