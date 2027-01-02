import { dateJob, part, vehicle } from '../test/vehicleFixture';
import { item } from '../test/documentFixture';
import { upkeep } from '../test/upkeepFixture';

const mock_order: unknown[][] = [];
const mock_answer: Record<string, any> = {};
jest.mock('@snag/app-core/lib/supabase', () => Object.fromEntries(
  ['addComment', 'createDocument', 'createSnag', 'deleteDocument', 'deleteSnag', 'deleteStoredFiles', 'deleteThing', 'setSnagStatus', 'updateSnag'].map((name) => [
    name, async (...a: unknown[]) => {
      mock_order.push([name, ...a]);
      const answer = mock_answer[name];
      if (answer instanceof Error) throw answer;
      return answer;
    },
  ]),
));
// eslint-disable-next-line import/first
import { dayKey } from '@snag/supabase-queries';
// eslint-disable-next-line import/first
import { doneName } from './upkeep';
// eslint-disable-next-line import/first
import { clearVehicleDate, deleteVehicle, finishJob, markDone, moveDate, setVehicleDate, startOfDay } from './dates';

const boat = vehicle();
beforeEach(() => {
  mock_order.length = 0;
  for (const key of Object.keys(mock_answer)) delete mock_answer[key];
});

it('ticks first, then sets the next date and leaves the job waiting', async () => {
  mock_answer.setSnagStatus = upkeep({ dueAt: '2027-11-14T00:00:00+13:00' });
  mock_answer.updateSnag = upkeep({ status: 'doing' });
  expect((await finishJob(upkeep(), '2027-12-01')).unset).toBe(false);
  expect(mock_order).toEqual([
    ['setSnagStatus', 'u1', 'done'], ['updateSnag', 'u1', { dueAt: startOfDay('2027-12-01') }], ['setSnagStatus', 'u1', 'open'],
  ]);
});

it('never throws once it is ticked, or pressing Save again would tick it twice', async () => {
  mock_answer.setSnagStatus = upkeep();
  mock_answer.updateSnag = new Error('offline');
  expect((await finishJob(upkeep(), '2027-12-01')).unset).toBe(true);
  mock_answer.setSnagStatus = new Error('offline');
  await expect(finishJob(upkeep(), null)).rejects.toThrow('offline');
});

describe('Mark done', () => {
  const done = { what: 'Serviced', when: '2026-12-01', by: 'Cool Air', amount: 180, next: null };

  it('ticks it first, then keeps the work in the history of the item it is about', async () => {
    mock_answer.setSnagStatus = upkeep();
    expect((await markDone(upkeep(), done, ['t1'])).trouble).toBeNull();
    expect(mock_order.map((one) => one[0])).toEqual(['setSnagStatus', 'createDocument']);
    expect(mock_order[1][1]).toMatchObject({ kind: 'note', dated: '2026-12-01', fromName: 'Cool Air', amount: 180, thingIds: ['t1'] });
  });

  it('keeps one about no item in its own notes, still waiting for its next date', async () => {
    mock_answer.setSnagStatus = upkeep();
    await markDone(upkeep(), done, []);
    // A note starts a job, so it is put back.
    expect(mock_order.map((one) => [one[0], one[2]])).toEqual([
      ['setSnagStatus', 'done'], ['addComment', expect.stringContaining('Cool Air')], ['setSnagStatus', 'open'],
    ]);
  });

  it('says what was not kept rather than throwing, or it would be ticked twice', async () => {
    mock_answer.setSnagStatus = upkeep();
    mock_answer.createDocument = new Error('offline');
    expect((await markDone(upkeep(), done, ['t1'])).trouble).toBe('It is marked done. What was done did not save.');
  });
});

describe('a job, which leaves the list when it is done', () => {
  const job = (over: object = {}) => upkeep({ kind: 'issue', description: 'Rattles since the service', dueAt: null, repeatDays: null, status: 'doing', ...over });
  const today = dayKey(new Date().toISOString());
  const done = { what: 'Rattles since the service', when: today, by: null, amount: null, next: null };

  it('says nothing in its notes that its own date does not', async () => {
    mock_answer.setSnagStatus = job({ status: 'done' });
    await markDone(job(), done, []);
    expect(mock_order).toEqual([['setSnagStatus', 'u1', 'done']]);
    await markDone(job(), { ...done, by: 'Jo' }, []);
    expect(mock_order.slice(1).map((one) => one[0])).toEqual(['setSnagStatus', 'addComment']);
  });

  it('goes back as it was, and out of the history', async () => {
    mock_answer.setSnagStatus = job({ status: 'done' });
    mock_answer.createDocument = 'd9';
    const { undo } = await markDone(job(), done, ['t1']);
    mock_order.length = 0;
    await undo!();
    expect(mock_order).toEqual([['setSnagStatus', 'u1', 'doing'], ['deleteDocument', 'd9']]);
    mock_answer.deleteDocument = new Error('offline');
    await expect(undo!()).rejects.toThrow('back on the list');
  });

  it('keeps its own words in the history, and a date that came round has no undo', async () => {
    expect(doneName(job())).toBe('Rattles since the service');
    expect(doneName(job({ description: 'x'.repeat(200) }))).toHaveLength(120);
    mock_answer.setSnagStatus = upkeep();
    expect((await markDone(upkeep(), done, ['t1'])).undo).toBeNull();
  });
});

it('gives an undated one its day without starting it', async () => {
  mock_answer.updateSnag = upkeep({ status: 'doing' });
  await moveDate(upkeep({ dueAt: null }), '2027-02-01');
  expect(mock_order).toEqual([
    ['updateSnag', 'u1', { dueAt: startOfDay('2027-02-01') }], ['setSnagStatus', 'u1', 'open'],
  ]);
});

it('makes a date in one call, already dated, and moves one without starting it', async () => {
  const date = { name: 'Trailer warrant', days: 365, job: null };
  await setVehicleDate(boat, date, '2027-06-01', 365);
  expect(mock_order).toEqual([['createSnag', {
    propertyId: 'p', room: null, description: 'Trailer warrant', thingId: 'boat', dueAt: startOfDay('2027-06-01'), repeatDays: 365,
  }]]);
  mock_order.length = 0;
  const job = dateJob('Trailer warrant', startOfDay('2027-06-01'));
  await setVehicleDate(boat, { ...date, job }, '2027-06-01', 365);
  expect(mock_order).toEqual([]);
  mock_answer.updateSnag = upkeep({ status: 'doing' });
  await setVehicleDate(boat, { ...date, job }, '2027-07-01', 180);
  expect(mock_order.map((one) => one[0])).toEqual(['updateSnag', 'setSnagStatus']);
});

it('removes a date by clearing the repeat before it finishes', async () => {
  await clearVehicleDate(dateJob('Insurance', ''));
  expect(mock_order).toEqual([
    ['updateSnag', 'Insurance', { repeatDays: null, dueAt: null }], ['setSnagStatus', 'Insurance', 'done'],
  ]);
});

it('deletes what is only its own, and itself last', async () => {
  const shared = dateJob('Shared', '', { linkedThings: [{ id: 'boat' }, { id: 'oven' }] });
  await deleteVehicle(vehicle({ photoPaths: ['h/b.jpg'] }), [boat, part(), item()], [dateJob('Insurance', ''), shared, upkeep()]);
  expect(mock_order.filter(([name]) => name !== 'deleteStoredFiles')).toEqual([
    ['deleteSnag', 'Insurance'], ['deleteThing', 'motor'], ['deleteThing', 'boat'],
  ]);
  expect(mock_order).toContainEqual(['deleteStoredFiles', ['h/b.jpg']]);
});
