import type { SupabaseClient } from '@supabase/supabase-js';
import { getSnags } from '@snag/supabase-queries';

// Which app a job belongs to is asked of Postgres, never filtered afterwards:
// a count, a search and an export in one app must agree about which jobs it has.

function client(rows: Record<string, unknown>[]) {
  const eq = jest.fn();
  const query: any = {
    select: () => query,
    eq: (...a: unknown[]) => { eq(...a); return query; },
    order: () => query,
    then: (done: (v: unknown) => unknown) => Promise.resolve({ data: rows, error: null }).then(done),
  };
  return { client: { from: () => query } as unknown as SupabaseClient, eq };
}

it('asks for one kind, and only when an app names one', async () => {
  const upkeep = client([]);
  await getSnags(upkeep.client, { kind: 'upkeep' });
  expect(upkeep.eq).toHaveBeenCalledWith('kind', 'upkeep');

  const all = client([]);
  await getSnags(all.client, {});
  expect(all.eq).not.toHaveBeenCalled();
});

it('reads the kind off the row, and works it out for a view that has not got it yet', async () => {
  const { client: c } = client([
    { id: 'a', kind: 'upkeep', repeat_days: null },
    { id: 'b', repeat_days: 180 },
    { id: 'c', repeat_days: null },
  ]);
  expect((await getSnags(c)).map((s) => s.kind)).toEqual(['upkeep', 'upkeep', 'issue']);
});
