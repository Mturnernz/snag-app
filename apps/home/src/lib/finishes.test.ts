import {
  finishesOf, finishInput, finishRooms, finishTitle, finishTypeOf, isGenericName, surfacesOf, withAreas,
} from './finishes';
import type { Thing } from '../types';

let n = 0;
const rec = (over: Partial<Thing>): Thing => ({
  id: `t${++n}`, kind: 'finish', name: null, room: null, make: null, model: null, notes: null, spec: {},
  photoPaths: [], consumables: [], createdAt: '2026-09-01', ...over,
} as Thing);
const lines = (items: Thing[]) => finishesOf(items).map((one) => `${finishTitle(one)}: ${finishRooms(one)}`);

describe('one finish, however many rooms', () => {
  it('joins a code written two ways, and says each room once', () => {
    expect(lines([
      rec({ name: 'Wan White', make: 'Resene', model: 'N93-005-105', room: 'Living room' }),
      rec({ name: 'Wan White', make: 'resene ', model: 'n93 005 105', room: 'Kitchen' }),
      rec({ name: 'Wan White', make: 'Resene', model: 'N93-005-105', room: 'Kitchen' }),
    ])).toEqual(['Wan White, Resene: Kitchen, Living room']);
  });

  it('joins one with no code to the same brand and name that has one', () => {
    const [one, ...rest] = finishesOf([
      rec({ name: 'Alabaster', make: 'Resene', room: 'Garage' }),
      rec({ name: 'Alabaster', make: 'Resene', model: 'N96-006-099', room: 'Guest Bedroom', spec: { hex: '#F5F4F1' } }),
    ]);
    expect(rest).toEqual([]);
    expect(one).toMatchObject({ code: 'N96-006-099', colour: '#F5F4F1' });
  });

  it('keeps two brands, two codes and two sorts apart', () => {
    expect(finishesOf([
      rec({ name: 'Ceiling White', make: 'Resene' }),
      rec({ name: 'Ceiling White', make: 'Dulux' }),
      rec({ name: 'White', make: 'Dulux', model: 'A1' }),
      rec({ name: 'White', make: 'Dulux', model: 'A2' }),
      rec({ name: 'White', make: 'Dulux', model: 'A1', kind: 'tile' }),
    ])).toHaveLength(5);
  });

  it('matches a generic name by its code only, and is called by the code', () => {
    expect(lines([
      rec({ kind: 'tile', name: 'Wall Tile', model: 'MT2006', room: 'Laundry' }),
      rec({ kind: 'tile', name: 'Shower tile', make: 'Tile Space', model: 'MT2006', room: 'Bathroom' }),
      rec({ name: 'Paint', make: 'Wattyl', room: 'Playroom' }),
      rec({ name: 'Paint', make: 'Wattyl', room: 'Laundry' }),
    ])).toEqual(['MT2006, Tile Space: Bathroom, Laundry', 'Paint, Wattyl: Playroom', 'Paint, Wattyl: Laundry']);
    expect(['Paint', 'Floor Tile', 'tiles', null].every(isGenericName)).toBe(true);
    expect(['Cirrus', 'Paint It Black', 'Ceiling White'].some(isGenericName)).toBe(false);
  });

  it('takes a paint named in one room as the name in the other', () => {
    expect(lines([
      rec({ name: 'Paint', make: 'Aalto', model: 'AMP052', room: 'Hall' }),
      rec({ name: 'Cirrus', make: 'Aalto', model: 'AMP052', room: 'Laundry' }),
    ])).toEqual(['Cirrus, Aalto: Hall, Laundry']);
  });

  it('leaves appliances and fittings out', () => {
    expect(finishesOf([rec({ kind: 'appliance' }), rec({ kind: 'fitting' })])).toEqual([]);
  });
});

describe('the other sorts', () => {
  it('are tiles that say what they are, and an unknown one is a tile', () => {
    expect(finishTypeOf(rec({ kind: 'tile', spec: { finish: 'Wallpaper' } }))).toBe('Wallpaper');
    expect(finishTypeOf(rec({ kind: 'tile', spec: { finish: 'Render' } }))).toBe('Tile');
    expect(finishTypeOf(rec({}))).toBe('Paint');
  });
});

describe('using one again', () => {
  it('copies what names it, never what is about one tin', () => {
    const [one] = finishesOf([rec({
      name: 'Wan White', make: 'Resene', model: 'N93', room: 'Kitchen', notes: 'Walls',
      spec: { hex: '#E8E6E1', sheen: 'Low sheen', leftOver: '2L', tint: 'B1' },
    })]);
    expect(finishInput(one, 'Hallway', ['Ceiling'])).toEqual({
      kind: 'finish', room: 'Hallway', name: 'Wan White', make: 'Resene', model: 'N93', notes: 'Ceiling',
      photoPaths: [], documentPaths: [], spec: { hex: '#E8E6E1' },
    });
  });

  it('does not call a wall Floor Tile', () => {
    const [one] = finishesOf([rec({ kind: 'tile', name: 'Floor Tile', model: 'MT2103' })]);
    expect(finishInput(one, 'Bathroom', ['Walls'])).toMatchObject({ kind: 'tile', name: 'Tile', model: 'MT2103' });
  });

  it('adds a surface once', () => {
    expect(withAreas('Walls', ['walls', 'Ceiling'])).toBe('Walls · Ceiling');
    expect(withAreas(null, [])).toBeNull();
  });
});

it('reads where it went off the name when nothing else says', () => {
  expect(surfacesOf(rec({ kind: 'tile', name: 'Floor Tile' }))).toBe('Floor Tile');
  expect(surfacesOf(rec({ name: 'Paint' }))).toBe('');
  expect(surfacesOf(rec({ name: 'Cirrus', notes: 'Walls · Doors' }))).toBe('Walls, Doors');
});
