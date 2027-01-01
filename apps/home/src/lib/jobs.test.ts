import { item } from '../test/documentFixture';
import { about, job } from '../test/jobFixture';
import { part, vehicle } from '../test/vehicleFixture';
import { jobLine, jobPicture, jobsByRoom, jobsFor } from './jobs';

it('says what is going on with a job, and nothing when there is nothing to say', () => {
  expect(jobLine(job())).toBeNull();
  const busy = job({ status: 'doing', parts: ['Washer', 'Tape'], bought: ['Tape'], linkedThings: [about('t', 'Dishwasher')] });
  expect(jobLine(busy)).toBe('Dishwasher, started, 1 to buy');
  expect(jobLine(busy, { about: false })).toBe('Started, 1 to buy');
  expect(jobLine(job(), { room: true, news: 'from Jo' })).toBe('Laundry, from Jo');
});

it('is its own photo, else what it is about, else its room, else a wrench', () => {
  expect(jobPicture(job({ photoPaths: ['h/a.jpg'] })).path).toBe('h/a.jpg');
  expect(jobPicture(job({ linkedThings: [about('t', 'Dishwasher')] })).drawing?.name).toBe('dishwasher');
  expect(jobPicture(job()).drawing?.name).toBe('laundry');
  expect(jobPicture(job({ room: null }))).toMatchObject({ drawing: null, icon: 'wrench' });
  // A photo of a wall is a photo, and a wall with none is the paint's circle.
  const paint = about('p', 'Alabaster', { kind: 'finish' });
  expect(jobPicture(job({ linkedThings: [paint] })).finish).toBe(true);
  expect(jobPicture(job({ linkedThings: [paint], photoPaths: ['h/a.jpg'] })).finish).toBeUndefined();
});

it('goes a room at a time in the home\'s order, a removed room after them and no room last', () => {
  const rooms = ['Kitchen', 'Laundry'].map((name) => ({ name }));
  const jobs = [job({ id: '1', room: null }), job({ id: '2', room: 'Sleepout' }), job({ id: '3' }), job({ id: '4', room: 'Kitchen' }), job({ id: '5' })];
  expect(jobsByRoom(jobs, rooms).map((one) => [one.room, one.jobs.map((j) => j.id)])).toEqual([
    ['Kitchen', ['4']], ['Laundry', ['3', '5']], ['Sleepout', ['2']], [null, ['1']],
  ]);
});

it('tells a vehicle kept inside a home from the home, and gives its own place everything', () => {
  const kept = vehicle();
  const things = [kept, part(), item()];
  const jobs = [job({ id: 'boat', linkedThings: [about('boat', 'Boat')] }), job({ id: 'motor', linkedThings: [about('motor', 'Outboard')] }), job({ id: 'oven', linkedThings: [about('oven', 'Oven')] }), job({ id: 'none' })];
  const ids = (shown: any, all = things) => jobsFor(jobs, shown, all).map((one) => one.id);
  expect(ids(kept)).toEqual(['boat', 'motor']);
  expect(ids(null)).toEqual(['oven', 'none']);
  const own = vehicle({ spec: { ...kept.spec, own: 'yes' } });
  expect(ids(own, [own, part()])).toHaveLength(4);
});
