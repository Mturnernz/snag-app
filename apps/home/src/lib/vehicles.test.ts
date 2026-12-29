import { document, item } from '../test/documentFixture';
import { dateJob, part, vehicle } from '../test/vehicleFixture';
import { upkeep } from '../test/upkeepFixture';
import { drawing } from '../drawings/art';
import { factsOf, itemPicture, itemsOf, subjectsOf } from './record';
import {
  dateSetBy, datesOf, homeDocuments, partsOf, spent, vehicleDocuments, vehicleFacts, vehicleHistory, vehicleJobTitle,
  vehicleLine, VEHICLES, VEHICLE_TYPES,
} from './vehicles';

const boat = vehicle();
const motor = part();
const oven = item();
const hours = item({ id: 'hours', kind: 'fabric', name: 'Engine hours', notes: '310', room: null, spec: { role: 'fact', vehicle: 'boat' } });
const all = [boat, motor, oven, hours];
const on = (...ids: string[]) => ids.map((id) => ({ id, name: all.find((t) => t.id === id)?.name ?? id })) as any;

describe('what is whose', () => {
  it('keeps a boat, its parts and its facts out of the home', () => {
    expect(itemsOf(all)).toEqual([oven]);
    expect(factsOf(all)).toEqual([]);
    expect(partsOf(boat, all)).toEqual([motor]);
    expect(vehicleFacts(boat, all)).toEqual([hours]);
    expect(subjectsOf(all)).toEqual([boat, motor, oven]);
  });

  it('gives a part back to the home once its boat has gone, rather than losing it', () => {
    expect(itemsOf([motor, oven])).toEqual([motor, oven]);
    expect(factsOf([hours])).toEqual([hours]);
  });

  it('draws each kind, and a photo wins', () => {
    for (const type of ['boat', 'car', 'caravan'] as const) {
      expect(itemPicture(vehicle({ spec: { role: 'vehicle', type } })).drawing).toEqual({ name: type });
      expect(drawing(type)).not.toMatch(/undefined|NaN/);
    }
    expect(itemPicture(vehicle({ photoPaths: ['h/b.jpg'] })).path).toBe('h/b.jpg');
  });

  it('describes one by its year, maker and model, or by what it is', () => {
    expect(vehicleLine(boat)).toBe('2015 Haines V17');
    expect(vehicleLine(vehicle({ name: 'Sea Breeze', make: null, model: null, spec: { role: 'vehicle', type: 'boat' } }))).toBe('Boat');
    expect(vehicleLine(vehicle({ make: null, model: null, spec: { role: 'vehicle', type: 'boat' } }))).toBe('');
  });
});

describe('one with a place of its own', () => {
  const car = vehicle({ id: 'car', propertyId: 'cp', spec: { role: 'vehicle', type: 'car', own: 'yes' } });
  const mat = item({ id: 'mat', propertyId: 'cp', room: 'Interior' });
  const loose = document({ id: 'loose', propertyId: 'cp', things: [] });

  it('has everything filed there, linked to it or not, and nothing from anywhere else', () => {
    expect(partsOf(car, [car, mat, oven])).toEqual([mat]);
    expect(vehicleDocuments(car, [car, mat], [loose, document({ id: 'other', things: [] })])).toEqual([loose]);
    const job = upkeep({ id: 'wof', description: 'Warrant of fitness', propertyId: 'cp', linkedThings: [] });
    expect(datesOf(car, [car], [job])[0]).toMatchObject({ name: 'Warrant of fitness', job });
  });
  it('does not claim what is only near one kept inside a home', () => {
    expect(partsOf(boat, all)).toEqual([motor]);
    expect(vehicleDocuments(boat, all, [document({ id: 'x', things: [] })])).toEqual([]);
  });
});

describe('dates', () => {
  it('lists every date its kind has, set or not, then any other', () => {
    const jobs = [
      dateJob('Insurance', '2027-03-01T00:00:00Z'), dateJob('Antifoul', '2027-01-01T00:00:00Z'),
      dateJob('Trailer warrant', '2027-01-01T00:00:00Z', { status: 'done' }), upkeep(),
    ];
    const dates = datesOf(boat, all, jobs);
    expect(dates.map((d) => [d.name, !!d.job])).toEqual([
      ['Engine service', false], ['Trailer warrant', false], ['Trailer registration', false], ['Insurance', true], ['Antifoul', true],
    ]);
    for (const type of VEHICLE_TYPES) expect(VEHICLES[type].dates.map((d) => d.name)).toContain('Insurance');
  });

  it('says whose date it is away from its own page, and leaves any other job alone', () => {
    expect(vehicleJobTitle(dateJob('Trailer warrant', ''), [boat])).toBe('Boat trailer warrant');
    expect(vehicleJobTitle(dateJob('WOF', ''), [boat])).toBe('Boat WOF');
    expect(vehicleJobTitle(upkeep(), [boat])).toBeNull();
  });

  const today = '2026-12-29';
  const car = vehicle({ id: 'car', name: 'Car', spec: { role: 'vehicle', type: 'car' } });
  const sets = (kind: any, name: string, endsOn: string | null, jobs: any[] = [], one = car) =>
    dateSetBy({ kind, name, endsOn }, datesOf(one, [one], jobs), today)?.name ?? null;

  it('knows which date a paper sets', () => {
    expect(sets('certificate', 'Car warrant of fitness', '2027-12-01')).toBe('Warrant of fitness');
    expect(sets('certificate', 'WoF', '2027-12-01')).toBe('Warrant of fitness');
    expect(sets('other', 'Rego', '2027-06-01')).toBe('Registration');
    expect(sets('insurance', 'Policy', '2027-06-01')).toBe('Insurance');
    expect(sets('certificate', 'Trailer registration', '2027-06-01', [], boat)).toBe('Trailer registration');
    const van = vehicle({ id: 'v', spec: { role: 'vehicle', type: 'caravan' } });
    expect(sets('certificate', 'Electrical warrant', '2030-06-01', [], van)).toBe('Electrical warrant');
    expect(sets('certificate', 'Caravan warrant', '2027-06-01', [], van)).toBe('Warrant of fitness');
    expect(sets('certificate', 'Self-containment certificate', '2030-06-01', [], van)).toBe('Self-containment certificate');
  });

  it('never from a receipt or a warranty, a date that has gone, or one earlier than what is there', () => {
    expect(sets('receipt', 'Warrant of fitness', '2027-12-01')).toBeNull();
    expect(sets('warranty', 'Battery warranty', '2027-12-01')).toBeNull();
    expect(sets('certificate', 'Warrant of fitness', '2026-12-01')).toBeNull();
    expect(sets('certificate', 'Warrant of fitness', null)).toBeNull();
    const job = dateJob('Warrant of fitness', '2028-01-01T00:00:00+13:00', {}, car);
    expect(sets('certificate', 'Warrant of fitness', '2027-12-01', [job])).toBeNull();
    expect(sets('certificate', 'Warrant of fitness', '2028-12-01', [job])).toBe('Warrant of fitness');
  });
});

describe('documents and work done', () => {
  const papers = [
    document({ id: 'service', name: 'Boat service receipt', dated: '2026-11-20', amount: 480, things: on('boat') }),
    document({ id: 'work', kind: 'note', name: 'Serviced', dated: '2026-11-14', amount: 480, photoPaths: [], things: on('boat') }),
    document({ id: 'prop', name: 'Propeller receipt', dated: '2025-02-01', amount: 220.5, things: on('motor') }),
    document({ id: 'title', kind: 'ownership', name: 'Bill of sale', dated: '2020-01-01', amount: 30000, things: on('boat') }),
    document({ id: 'both', name: 'Two things', dated: null, things: on('boat', 'oven') }),
    document({ id: 'oven', things: on('oven') }),
    document({ id: 'loose' }),
    document({ id: 'house', kind: 'insurance', wholeHouse: true }),
  ];

  it('shares the documents out: its own and its parts\', and the rest to the home', () => {
    expect(vehicleDocuments(boat, all, papers).map((d) => d.id)).toEqual(['service', 'work', 'prop', 'title', 'both']);
    expect(homeDocuments(all, papers).map((d) => d.id)).toEqual(['both', 'oven', 'loose', 'house']);
  });

  it('counts a service and its receipt once, and what it cost to buy not at all', () => {
    const history = vehicleHistory(boat, all, papers);
    expect(history.map((h) => h.key)).toEqual(['work', 'prop']);
    expect(spent(history)).toBe(700.5);
    expect(spent([])).toBeNull();
  });

  it('keeps two services that cost the same, months apart', () => {
    const later = document({ id: 'next', dated: '2027-05-20', amount: 480, things: on('boat') });
    expect(vehicleHistory(boat, all, [papers[1], later])).toHaveLength(2);
  });
});
