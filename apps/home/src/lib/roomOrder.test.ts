import AsyncStorage from '@react-native-async-storage/async-storage';

import { arrangeRooms, gridSlots, moveKey, readRoomOrder, readRoomOrderHere, roomRank, saveRoomOrder, slotAt } from './roomOrder';

const mock_getUser = jest.fn();
const mock_updateUser = jest.fn();
jest.mock('@snag/app-core/lib/supabase', () => ({
  supabase: { auth: { getUser: () => mock_getUser(), updateUser: (a: unknown) => mock_updateUser(a) } },
}));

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

});

describe('where it is kept', () => {
  const account = (over: Record<string, unknown>) =>
    mock_getUser.mockResolvedValue({ data: { user: { user_metadata: over } }, error: null });

  beforeEach(async () => {
    await AsyncStorage.clear();
    account({});
    mock_updateUser.mockReset().mockResolvedValue({ data: {}, error: null });
  });

  it('goes to the account, under this home alone', async () => {
    await saveRoomOrder('me', 'p', ['b', 'a']);
    expect(mock_updateUser).toHaveBeenCalledWith({ data: { room_order_p: ['b', 'a'] } });
    expect(await readRoomOrder('me', 'q')).toBeNull();
  });

  it('takes the account over this device, where it was moved on another one', async () => {
    await saveRoomOrder('me', 'p', ['b', 'a']);
    account({ room_order_p: ['a', 'b'] });
    expect(await readRoomOrder('me', 'p')).toEqual(['a', 'b']);
    expect(await readRoomOrderHere('me', 'p')).toEqual(['a', 'b']);
  });

  it('holds a move that could not be sent, and sends it next time', async () => {
    mock_updateUser.mockResolvedValueOnce({ data: {}, error: { message: 'offline' } });
    account({ room_order_p: ['a', 'b'] });
    await saveRoomOrder('me', 'p', ['b', 'a']);
    expect(await readRoomOrder('me', 'p')).toEqual(['b', 'a']);
    expect(mock_updateUser).toHaveBeenCalledTimes(2);
    account({ room_order_p: ['c'] });
    expect(await readRoomOrder('me', 'p')).toEqual(['c']);
  });

  it('is not given to somebody else on the same device', async () => {
    await saveRoomOrder('me', 'p', ['b', 'a']);
    expect(await readRoomOrder('her', 'p')).toBeNull();
  });

  it('uses the device copy when the account cannot be read, and ignores rubbish', async () => {
    await saveRoomOrder('me', 'p', ['b', 'a']);
    account({ room_order_p: [1] });
    expect(await readRoomOrder('me', 'p')).toEqual(['b', 'a']);
    mock_getUser.mockRejectedValue(new Error('offline'));
    expect(await readRoomOrder('me', 'p')).toEqual(['b', 'a']);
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
