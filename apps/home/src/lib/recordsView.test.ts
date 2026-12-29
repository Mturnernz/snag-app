import AsyncStorage from '@react-native-async-storage/async-storage';

import { readRecordsView, rememberRecordsView, roomInView, scrollToRoom, type RoomSpot } from './recordsView';

// One across the page, then two to a row, as the cards are drawn.
const cards: RoomSpot[] = [
  { key: 'kitchen', y: 80, h: 262 }, { key: 'laundry', y: 362, h: 182 }, { key: 'bathroom', y: 362, h: 182 },
  { key: 'bedroom', y: 564, h: 182 }, { key: 'garage', y: 564, h: 182 }, { key: 'outside', y: 766, h: 182 },
];
const CARDS = 1100;
const list: RoomSpot[] = [
  { key: 'kitchen', y: 80, h: 430 }, { key: 'laundry', y: 510, h: 270 }, { key: 'bathroom', y: 780, h: 300 },
  { key: 'bedroom', y: 1080, h: 220 }, { key: 'garage', y: 1300, h: 180 }, { key: 'outside', y: 1480, h: 240 },
];
const LIST = 1860;
const VIEW = 600;

describe('keeping the place', () => {
  it('is the first room at the top of the page', () => {
    expect(roomInView(cards, 0, VIEW, CARDS)).toBe('kitchen');
    expect(roomInView(list, 0, VIEW, LIST)).toBe('kitchen');
  });

  it('is the room scrolled down to, and lands the list on it', () => {
    expect(roomInView(cards, 350, VIEW, 2000)).toBe('laundry');
    // A sliver of the kitchen left at the top is not what is being looked at.
    expect(roomInView(cards, 300, VIEW, 2000)).toBe('laundry');
    expect(scrollToRoom(list, 'laundry', VIEW, LIST)).toBe(498);
  });

  it('keeps a room at the top even when the page has little left to scroll', () => {
    // Only the kitchen and the laundry can reach the top here.
    expect(roomInView(cards, 350, VIEW, 1000)).toBe('laundry');
    expect(roomInView(cards, 400, VIEW, 1000)).toBe('bedroom');
  });

  it('comes back from the list to the same room', () => {
    expect(roomInView(list, 498, VIEW, LIST)).toBe('laundry');
    expect(scrollToRoom(cards, 'laundry', VIEW, 2000)).toBe(350);
  });

  it('reaches the last rooms, which cannot be scrolled to the top', () => {
    expect(roomInView(cards, CARDS - VIEW, VIEW, CARDS)).toBe('outside');
    expect(roomInView(list, LIST - VIEW, VIEW, LIST)).toBe('outside');
  });

  it('never scrolls past either end, nor for a room that has gone', () => {
    expect(scrollToRoom(list, 'outside', VIEW, LIST)).toBe(LIST - VIEW);
    expect(scrollToRoom(list, 'outside', VIEW, 300)).toBe(0);
    expect(scrollToRoom(list, 'gone', VIEW, LIST)).toBe(0);
    expect(roomInView([], 0, VIEW, 300)).toBeNull();
  });
});

describe('the view this device was left on', () => {
  beforeEach(() => AsyncStorage.clear());

  it('is the cards until somebody chooses the list', async () => {
    expect(await readRecordsView()).toBe('cards');
    await rememberRecordsView('list');
    expect(await readRecordsView()).toBe('list');
  });

  it('is the cards when it cannot be read, and a failed write is quiet', async () => {
    jest.spyOn(AsyncStorage, 'getItem').mockRejectedValueOnce(new Error('blocked'));
    expect(await readRecordsView()).toBe('cards');
    jest.spyOn(AsyncStorage, 'setItem').mockRejectedValueOnce(new Error('full'));
    await expect(rememberRecordsView('list')).resolves.toBeUndefined();
  });
});
