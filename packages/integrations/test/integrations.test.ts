import { APPS, jobUrl, projectUrl, seam, SEAMS, thingUrl, upkeepUrl } from '../index';

/**
 * What this package promises: nothing joins two apps until its switch says
 * `on`, and turning one on is all it takes.
 */

const mock_getSnags = jest.fn();
const mock_createSnag = jest.fn();
const mock_updateSnag = jest.fn();
const mock_getProjects = jest.fn();
jest.mock('@snag/app-core/lib/supabase', () => ({
  getSnags: (...a: unknown[]) => mock_getSnags(...a),
  createSnag: (...a: unknown[]) => mock_createSnag(...a),
  updateSnag: (...a: unknown[]) => mock_updateSnag(...a),
  getProjects: (...a: unknown[]) => mock_getProjects(...a),
}));

const variable = (name: string) =>
  `EXPO_PUBLIC_SEAM_${name.replace(/[A-Z]/g, (c) => `_${c}`).toUpperCase()}`;

beforeEach(() => jest.clearAllMocks());
afterEach(() => { for (const name of SEAMS) delete process.env[variable(name)]; });

const thing: any = { id: 't1', propertyId: 'p', room: 'Kitchen', name: 'Heat pump' };

describe('the switches', () => {
  it.each(SEAMS)('%s is off unless its own variable says exactly on', (name) => {
    expect(seam(name)).toBeNull();
    process.env[variable(name)] = 'true';
    expect(seam(name)).toBeNull();
    process.env[variable(name)] = 'on';
    expect(seam(name)).not.toBeNull();
    for (const other of SEAMS) if (other !== name) expect(seam(other)).toBeNull();
  });
});

describe('the shopping port', () => {
  beforeEach(() => { process.env.EXPO_PUBLIC_SEAM_SHOPPING = 'on'; });

  it('files a job about the item, then gives it the part', async () => {
    mock_getSnags.mockResolvedValue([]);
    mock_createSnag.mockResolvedValue({ id: 's1' });
    mock_updateSnag.mockResolvedValue({ id: 's1', parts: ['RFC-24'] });
    const result = await seam('shopping')!.addPart(thing, 'RFC-24', 'Heat pump — RFC-24');
    expect(result.status).toBe('added');
    // The list it looks in is the issues list, which is where the job goes.
    expect(mock_getSnags.mock.calls[0][0].kind).toBe('issue');
    expect(mock_createSnag).toHaveBeenCalledWith(expect.objectContaining({ thingId: 't1', room: 'Kitchen' }));
    expect(mock_updateSnag).toHaveBeenCalledWith('s1', { parts: ['RFC-24'] });
  });

  it('files nothing when an open job is still waiting on it', async () => {
    mock_getSnags.mockResolvedValue([{
      id: 's9', status: 'doing', thingId: 't1', linkedThings: [], parts: ['RFC-24'], bought: [],
    }]);
    expect((await seam('shopping')!.addPart(thing, 'RFC-24', '')).status).toBe('already');
    expect(mock_createSnag).not.toHaveBeenCalled();
  });

  it('says so when the job landed and its part did not', async () => {
    mock_getSnags.mockResolvedValue([]);
    mock_createSnag.mockResolvedValue({ id: 's1' });
    mock_updateSnag.mockRejectedValue(new Error('offline'));
    expect(await seam('shopping')!.addPart(thing, 'RFC-24', '')).toEqual({
      status: 'withoutPart', snag: { id: 's1' }, reason: 'offline',
    });
  });
});

it('files a reported problem about the item and in its room', async () => {
  process.env.EXPO_PUBLIC_SEAM_REPORT_PROBLEM = 'on';
  mock_createSnag.mockResolvedValue({ id: 's1' });
  await seam('reportProblem')!.file(thing, { photoPaths: ['h/p.jpg'], description: 'Leaking' });
  expect(mock_createSnag).toHaveBeenCalledWith({
    propertyId: 'p', room: 'Kitchen', thingId: 't1', photoPaths: ['h/p.jpg'], description: 'Leaking',
  });
});

it('gives each record an address in the app that owns it', () => {
  expect(jobUrl('1')).toBe(`${APPS.issues.url}/snags/1`);
  expect(upkeepUrl('1')).toBe(`${APPS.home.url}/upkeep/1`);
  expect(thingUrl('1')).toBe(`${APPS.home.url}/things/1`);
  expect(projectUrl('1')).toBe(`${APPS.projects.url}/projects/1`);
});
