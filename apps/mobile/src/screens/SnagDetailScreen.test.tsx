import React from 'react';
import TestRenderer from 'react-test-renderer';
import { render } from '@snag/app-core/test/render';
import SnagDetailScreen from './SnagDetailScreen';

// Ask SnagHQ is off for v1 (lib/askSnagHQ.ts). The page is pinned with it on,
// and the off state has its own block at the end.
const ASK_FLAG = process.env.EXPO_PUBLIC_ASK_SNAGHQ;
beforeAll(() => { process.env.EXPO_PUBLIC_ASK_SNAGHQ = 'on'; });
afterAll(() => {
  if (ASK_FLAG === undefined) delete process.env.EXPO_PUBLIC_ASK_SNAGHQ;
  else process.env.EXPO_PUBLIC_ASK_SNAGHQ = ASK_FLAG;
});

// Finishing something is the one moment this app says well done, and the whole
// risk is saying it about a job that is still on the list: a repeating snag
// never reaches 'done' — `set_snag_status` rolls `due_at` forward and leaves it
// open — so the two outcomes have to stay told apart at the one place that can
// tell them apart, which is the row that came back from the write.

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
const mock_goBack = jest.fn();
// One stable object, because React Navigation's own is stable and `load`
// depends on it: a fresh literal per render changes the callback's identity,
// re-fires the effect, and spins the screen forever. It looks like a hang
// rather than a failure, which is why this is spelled out.
// `beforeRemove` is where leaving the page saves what is still in a box, so the
// listener is kept where a test can fire it the way React Navigation would.
const mock_listeners: Record<string, (e: any) => void> = {};
const mock_dispatch = jest.fn();
const mock_navigation = {
  goBack: mock_goBack,
  navigate: jest.fn(),
  push: jest.fn(),
  dispatch: mock_dispatch,
  addListener: (event: string, fn: (e: any) => void) => {
    mock_listeners[event] = fn;
    return () => { delete mock_listeners[event]; };
  },
};
jest.mock('@react-navigation/native', () => ({
  useNavigation: () => mock_navigation,
  useRoute: () => ({ params: { snagId: 's1' } }),
}));
jest.mock('@snag/app-core/hooks/useKeyboardInset', () => ({ useKeyboardInset: () => 0 }));
jest.mock('@snag/app-core/components/PhotoViewer', () => ({ __esModule: true, default: () => null }));

const mock_getSnag = jest.fn();
const mock_setSnagStatus = jest.fn();
const mock_updateSnag = jest.fn();
const mock_setPartBought = jest.fn().mockResolvedValue(undefined);
const mock_addComment = jest.fn().mockResolvedValue(undefined);
const mock_getThings = jest.fn().mockResolvedValue([]);
const mock_setSnagThings = jest.fn().mockResolvedValue(undefined);
const mock_getThingNotes = jest.fn().mockResolvedValue([]);
const mock_getSupport = jest.fn().mockResolvedValue(null);
const mock_createSupport = jest.fn().mockResolvedValue(undefined);
const mock_deleteStoredFiles = jest.fn().mockResolvedValue(undefined);
const mock_getFileUrls = jest.fn().mockResolvedValue({});
// The file waits for Undo on a timer of its own, pinned in photoEdits.test.ts;
// here it is enough that the page asks for it, and calls it off on Undo.
const mock_deleteFileLater = jest.fn();
const mock_keepFile = jest.fn();
jest.mock('@snag/app-core/lib/photoEdits', () => ({
  ...jest.requireActual('@snag/app-core/lib/photoEdits'),
  deleteFileLater: (...a: unknown[]) => mock_deleteFileLater(...a),
  keepFile: (...a: unknown[]) => mock_keepFile(...a),
}));
const mock_addPhotos = jest.fn();
jest.mock('@snag/app-core/lib/addPhotos', () => ({ addPhotos: (...a: unknown[]) => mock_addPhotos(...a) }));
// When the page reads its photos again is pinned in useKeepCurrent.test.tsx;
// here the read itself is called by hand.
const mock_keepCurrent: { refresh?: () => Promise<void>; everyMs?: number; paused?: boolean } = {};
jest.mock('@snag/app-core/hooks/useKeepCurrent', () => ({
  PHOTO_REFRESH_MS: 30_000,
  useKeepCurrent: (refresh: () => Promise<void>, everyMs: number, paused: boolean) => {
    mock_keepCurrent.refresh = refresh;
    mock_keepCurrent.everyMs = everyMs;
    mock_keepCurrent.paused = paused;
  },
}));
const mock_getComments = jest.fn().mockResolvedValue([]);
const mock_updateComment = jest.fn();
const mock_deleteNoteLater = jest.fn().mockResolvedValue(true);
const mock_keepNote = jest.fn();
jest.mock('@snag/app-core/lib/noteEdits', () => ({
  deleteNoteLater: (...a: unknown[]) => mock_deleteNoteLater(...a),
  keepNote: (...a: unknown[]) => mock_keepNote(...a),
}));
jest.mock('@snag/app-core/lib/supabase', () => ({
  getSnag: (...a: unknown[]) => mock_getSnag(...a),
  getComments: (...a: unknown[]) => mock_getComments(...a),
  updateComment: (...a: unknown[]) => mock_updateComment(...a),
  addComment: (...a: unknown[]) => mock_addComment(...a),
  updateSnag: (...a: unknown[]) => mock_updateSnag(...a),
  setSnagStatus: (...a: unknown[]) => mock_setSnagStatus(...a),
  setPartBought: (...a: unknown[]) => mock_setPartBought(...a),
  deleteSnag: jest.fn(),
  getFileUrls: (...a: unknown[]) => mock_getFileUrls(...a),
  deleteStoredFiles: (...a: unknown[]) => mock_deleteStoredFiles(...a),
  getSnagAdvice: jest.fn().mockResolvedValue(null),
  deleteSnagAdvice: jest.fn(),
  getThingNotes: (...a: unknown[]) => mock_getThingNotes(...a),
  getThings: (...a: unknown[]) => mock_getThings(...a),
  setSnagThings: (...a: unknown[]) => mock_setSnagThings(...a),
  createThing: jest.fn(),
  createLocation: jest.fn(),
  getSupportRequestForSnag: (...a: unknown[]) => mock_getSupport(...a),
  createSupportRequest: (...a: unknown[]) => mock_createSupport(...a),
  addSupportMessage: jest.fn().mockResolvedValue(undefined),
  closeSupportRequest: jest.fn().mockResolvedValue(undefined),
}));
const mock_showToast = jest.fn();
jest.mock('@snag/app-core/hooks/useToast', () => ({ useToast: () => ({ showToast: mock_showToast }) }));
jest.mock('@snag/app-core/lib/alert', () => ({ showAlert: jest.fn() }));
// Prefixed `mock_` so jest's module factory may reference it, and stable so a
// fresh literal per render cannot spin the screen's effects.
const mock_household = {
  members: [{ profileId: 'me', displayName: 'Me' }],
  profile: { id: 'me', displayName: 'Me' },
  locations: [
    { id: 'l1', propertyId: 'p', name: 'Bathroom', sortOrder: 0 },
    { id: 'l2', propertyId: 'p', name: 'Kitchen', sortOrder: 1 },
  ],
  refresh: jest.fn().mockResolvedValue(undefined),
  reloadLocations: jest.fn().mockResolvedValue(undefined),
};
jest.mock('@snag/app-core/hooks/useHousehold', () => ({ useHousehold: () => mock_household }));

const DAY = 86_400_000;
const ahead = (days: number) => new Date(Date.now() + days * DAY).toISOString();

const snag = (over: Partial<any> = {}): any => ({
  id: 's1', reference: 'SNAG-0041', householdId: 'h', propertyId: 'p',
  linkedThings: [],
  room: 'Bathroom', photoPaths: [], description: 'Toilet cistern keeps running',
  status: 'open', parts: [], bought: [], needsParts: false,
  dueAt: null, repeatDays: null, thingId: null,
  thingName: null, thingMake: null, thingModel: null,
  projectId: null, projectName: null,
  reporterId: 'me', reporterName: 'Me', propertyName: 'Home',
  createdAt: '2026-09-01T00:00:00Z', updatedAt: '2026-09-01T00:00:00Z',
  lastDoneAt: null, doneAt: null, commentCount: 0,
  ...over,
});

const settle = () => TestRenderer.act(async () => {});

async function arrange(row = snag()) {
  mock_getSnag.mockResolvedValue(row);
  const r = render(<SnagDetailScreen />);
  await settle();
  return r;
}

const button = (r: ReturnType<typeof render>, label: string) =>
  r.root.findAll((n: any) => typeof n.type !== 'string' && n.props?.label === label)[0];

/**
 * The last button with this label, which is the one in the sheet on top.
 *
 * The page itself now carries a pinned **Save**, and the edit sheet carries its
 * own — two controls with the same word on two surfaces, one of which is a
 * modal covering the other. Only one is ever visible to a person, but both are
 * in the tree, and the sheet renders after the page it sits over.
 */
const topButton = (r: ReturnType<typeof render>, label: string) => {
  const all = r.root.findAll((n: any) => typeof n.type !== 'string' && n.props?.label === label);
  return all[all.length - 1];
};

const press = async (node: any) => {
  await TestRenderer.act(async () => { await node.props.onPress(); });
};

beforeEach(() => {
  jest.clearAllMocks();
  mock_getSupport.mockResolvedValue(null);
  mock_getComments.mockResolvedValue([]);
  mock_deleteNoteLater.mockResolvedValue(true);
});

describe('finishing a snag', () => {
  it('says congratulations, and offers the list back', async () => {
    const r = await arrange();
    mock_setSnagStatus.mockResolvedValue(snag({ status: 'done', doneAt: new Date().toISOString() }));

    await press(button(r, 'Mark done'));

    expect(r.queryByText('Congratulations')).not.toBeNull();
    expect(r.queryByText('Toilet cistern keeps running is done. One less thing.')).not.toBeNull();

    await press(button(r, 'Return to list'));
    expect(mock_goBack).toHaveBeenCalled();
  });

  // The load-bearing case. A repeating job is back on the list before the phone
  // is down, so a dialog saying well done would be the app claiming something
  // the list flatly contradicts.
  it('does not congratulate a repeating job that only rolled forward', async () => {
    const r = await arrange(snag({ repeatDays: 180, dueAt: ahead(1) }));
    mock_setSnagStatus.mockResolvedValue(snag({
      repeatDays: 180, status: 'open', dueAt: ahead(180), lastDoneAt: new Date().toISOString(),
    }));

    await press(button(r, 'Mark done'));

    expect(r.queryByText('Congratulations')).toBeNull();
    // It keeps the toast that says what actually happened.
    expect(mock_showToast).toHaveBeenCalledWith(expect.stringContaining('back on the list'));
    expect(mock_goBack).not.toHaveBeenCalled();
  });

  it('says nothing when a done snag is reopened', async () => {
    const r = await arrange(snag({ status: 'done', doneAt: '2026-09-10T00:00:00Z' }));
    mock_setSnagStatus.mockResolvedValue(snag({ status: 'open' }));

    await press(button(r, 'Reopen'));

    expect(r.queryByText('Congratulations')).toBeNull();
    expect(mock_showToast).not.toHaveBeenCalled();
  });
});

// ─── editing what a job says, and what it is about ────────────────────────────

const byLabel = (r: ReturnType<typeof render>, label: string) =>
  r.root.findAll(
    (n: any) => typeof n.type !== 'string' && n.props?.accessibilityLabel === label
      && !!n.props?.onPress,
    { deep: true },
  )[0];

describe('editing a job after it was filed', () => {
  it('offers the words and the room back, and writes both in one go', async () => {
    // Both were answerable for ten seconds after the photo and never again.
    const r = await arrange();
    mock_getSnag.mockResolvedValue(snag({ description: 'The cistern drips', room: 'Kitchen' }));

    await press(byLabel(r, 'Edit this job'));
    await TestRenderer.act(async () => {
      byLabel(r, "What's wrong?") ?? null;
    });

    const input = r.root.findAll((n: any) => typeof n.type !== 'string'
      && n.props?.accessibilityLabel === "What's wrong?")[0];
    await TestRenderer.act(async () => { input.props.onChangeText('The cistern drips'); });

    // The room rail became a searchable picker, which is closed until asked
    // for: the field says the answer, and opening it is what turns it into a
    // question. The snag is in the Bathroom, so that is what the field reads.
    await press(byLabel(r, 'Room: Bathroom. Change it'));
    await press(byLabel(r, 'Kitchen'));
    await press(topButton(r, 'Done'));

    expect(mock_updateSnag).toHaveBeenCalledWith('s1', {
      description: 'The cistern drips',
      room: 'Kitchen',
    });
  });

  it('will not let a photo-less job be left with no words at all', async () => {
    // `snags_has_something` would refuse it, and a constraint name surfacing
    // from Postgres is not an answer anybody can act on.
    const r = await arrange(snag({ description: 'Gutters', photoPaths: [] }));
    await press(byLabel(r, 'Edit this job'));

    const input = r.root.findAll((n: any) => typeof n.type !== 'string'
      && n.props?.accessibilityLabel === "What's wrong?")[0];
    await TestRenderer.act(async () => { input.props.onChangeText('   '); });

    expect(topButton(r, 'Done').props.disabled).toBe(true);
    expect(r.queryByText(
      'This one has no photo, so it needs a few words — otherwise there is nothing to go on.',
    )).not.toBeNull();
  });
});

// ---------------------------------------------------------------- linked assets
//
// It replaced two controls that both *wrote* — *Part of a bigger job*, which
// set `project_id`, and *Say what it's about*, which set `thing_id` through a
// picker over the whole house record. Neither question is one somebody standing
// on this page arrives wanting to answer.
//
// The payoff was never the tag, it was the model number. The room is already on
// the job, so the things in that room are the shortlist a human would have
// picked from — offered as a list to read, writing nothing.

const thing = (over: Partial<any> = {}): any => ({
  id: 't1', householdId: 'h', propertyId: 'p', kind: 'appliance',
  name: 'Heat pump', room: 'Bathroom', photoPaths: [], make: 'Mitsubishi',
  model: 'MSZ-AP50VGK', serial: null, consumables: [], documentPaths: [],
  installedAt: null, warrantyUntil: null, serviceDays: null, spec: {}, notes: null,
  createdBy: 'me', createdAt: '', updatedAt: '',
  propertyName: 'Home', snagCount: 0, openSnagCount: 0,
  ...over,
});

// ---------------------------------------------------------------- linked assets
//
// The card printed the whole room's record inline — nine appliances, a screen
// of vertical rent — which read as nine things already attached to this snag
// when it was really the inventory answering a question nobody asked. A list of
// what is *selected* belongs on the page; a list of what *could be* belongs
// behind a control.

describe('linked assets', () => {
  const linked = (over: Partial<any> = {}): any => ({
    id: 't1', name: 'Heat pump', room: 'Bathroom',
    make: 'Mitsubishi', model: 'MSZ-AP50VGK', kind: 'appliance', ...over,
  });

  it('says who services a linked item, and nothing when nobody said', async () => {
    const said = (r: ReturnType<typeof render>) => r.getAllByType('Text')
      .map((n: any) => [].concat(n.props.children ?? []).join(''));
    const r = await arrange(snag({ linkedThings: [linked({ servicedBy: 'Aircon Experts' })] }));
    expect(said(r)).toContain('Serviced by Aircon Experts');

    const none = await arrange(snag({ linkedThings: [linked({ servicedBy: null })] }));
    expect(said(none).some((t) => t.startsWith('Serviced by'))).toBe(false);
  });

  it('offers to link, and reads nothing, when the job has no room', async () => {
    mock_getThings.mockClear();
    const r = await arrange(snag({ linkedThings: [], room: null }));

    expect(byLabel(r, 'Link an item from the house')).toBeDefined();
    // With no room there is no shortlist to offer, so nothing to read.
    expect(mock_getThings).not.toHaveBeenCalled();
  });

  // The room is already on the job, so the things recorded in it are the
  // shortlist a person would pick from — one tap each rather than a sheet.
  it('suggests what is in the room, and one tap links it', async () => {
    mock_getThings.mockClear();
    mock_getThings.mockResolvedValue([
      thing({ id: 't1', name: 'Heat pump', room: 'Bathroom' }),
      thing({ id: 't2', name: 'Extractor fan', room: 'Bathroom' }),
      thing({ id: 't3', name: 'Dishwasher', room: 'Kitchen' }),
    ]);
    mock_setSnagThings.mockClear();
    const r = await arrange(snag({ linkedThings: [linked({ id: 't1' })], room: 'Bathroom' }));

    expect(mock_getThings).toHaveBeenCalledTimes(1);
    // Already linked, and in another room: neither is offered.
    expect(byLabel(r, 'Link Heat pump')).toBeUndefined();
    expect(byLabel(r, 'Link Dishwasher')).toBeUndefined();

    await press(byLabel(r, 'Link Extractor fan'));
    expect(mock_setSnagThings).toHaveBeenCalledWith('s1', ['t1', 't2']);
    expect(mock_updateSnag).not.toHaveBeenCalled();
    mock_getThings.mockResolvedValue([]);
  });

  it('keeps the page when the room cannot be read', async () => {
    mock_getThings.mockRejectedValueOnce(new Error('Network'));
    const r = await arrange(snag({ room: 'Bathroom' }));
    expect(r.queryByText('Toilet cistern keeps running')).not.toBeNull();
  });

  it('shows what is linked, counted, with the number somebody came for', async () => {
    const r = await arrange(snag({
      linkedThings: [linked(), linked({ id: 't2', name: 'Extractor fan', model: 'XF12' })],
    }));

    expect(r.queryByText('Linked items (2)')).not.toBeNull();
    expect(r.queryByText('Mitsubishi MSZ-AP50VGK')).not.toBeNull();
    expect(byLabel(r, 'Open Heat pump')).toBeDefined();
    // Never the whole inventory: only what the job says it is about.
    expect(byLabel(r, 'Link an item from the house')).toBeUndefined();
  });

  it('opens the record only when the picker is asked for', async () => {
    mock_getThings.mockClear();
    mock_getThings.mockResolvedValue([]);
    const r = await arrange(snag({ linkedThings: [] }));

    await press(byLabel(r, 'Link an item from the house'));
    expect(mock_getThings).toHaveBeenCalledWith('p');
  });

  it('opens the asset rather than writing to the job', async () => {
    mock_updateSnag.mockClear();
    const r = await arrange(snag({ linkedThings: [linked({ id: 't9' })] }));

    await press(byLabel(r, 'Open Heat pump'));
    expect(mock_navigation.navigate).toHaveBeenCalledWith('ThingDetail', { thingId: 't9' });
    expect(mock_updateSnag).not.toHaveBeenCalled();
  });

  // The × is the same call one short, never a second RPC: the server replaces
  // the whole set, so a half-finished answer can never reach the row.
  it('unlinks through the one call that replaces the set', async () => {
    mock_setSnagThings.mockClear();
    const r = await arrange(snag({
      linkedThings: [linked(), linked({ id: 't2', name: 'Extractor fan' })],
    }));

    await press(byLabel(r, 'Unlink Heat pump'));
    expect(mock_setSnagThings).toHaveBeenCalledWith('s1', ['t2']);
    // Saying what a job is about is the tail of capture, not deciding to do it.
    expect(mock_updateSnag).not.toHaveBeenCalled();
  });
});

describe("the asset's own history", () => {
  const note = (over: Partial<any> = {}): any => ({
    id: 'n1',
    body: 'Filter was stiff, took a wiggle',
    createdAt: '2026-03-01T00:00:00Z',
    authorName: 'Sam',
    snagId: 's9',
    snagReference: 'SNAG-0009',
    ...over,
  });

  it('pulls through what was said on the asset\u2019s other jobs', async () => {
    // The payoff for linking, arriving where it is useful: what somebody wrote
    // the last time this appliance played up.
    mock_getThingNotes.mockResolvedValue([note()]);
    const r = await arrange(snag({ thingId: 't1', thingName: 'Heat pump' }));

    expect(mock_getThingNotes).toHaveBeenCalledWith('t1', 's1');
    expect(r.queryByText('Also said about Heat pump')).not.toBeNull();
    expect(r.queryByText('Filter was stiff, took a wiggle')).not.toBeNull();
    // Each row names the job it came from and is a door back to it.
    expect(byLabel(r, 'Open SNAG-0009')).toBeDefined();
  });

  it('asks for nothing when the job is about nothing', async () => {
    mock_getThingNotes.mockClear();
    await arrange(snag({ thingId: null, thingName: null }));
    expect(mock_getThingNotes).not.toHaveBeenCalled();
  });

  it('renders the page even when that history cannot be read', async () => {
    // History nobody can fetch must not take the page down with it.
    mock_getThingNotes.mockRejectedValue(new Error('Network'));
    const r = await arrange(snag({ thingId: 't1', thingName: 'Heat pump' }));

    expect(r.queryByText('Toilet cistern keeps running')).not.toBeNull();
    expect(r.queryByText('Also said about Heat pump')).toBeNull();
  });
});

// ------------------------------------------------------------ what came away
//
// *Sort it out* held three unrelated controls: how urgent, what to pick up, and
// who is doing it. Two of them have gone — priority because a household list is
// a dozen small jobs none of which is an emergency, an assignee because two
// people in one house tell each other out loud — and the one that remains is
// the one that actually moves work, so it is its own card under the notes.

describe('what the page no longer asks', () => {
  it('has no Sort it out card, no urgency and nobody to assign it to', async () => {
    const r = await arrange();
    expect(r.queryByText('Sort it out')).toBeNull();
    expect(r.queryByText('How urgent?')).toBeNull();
    expect(r.queryByText("Who's doing it?")).toBeNull();
    expect(r.queryByText('Me')).toBeNull();
  });

  it('keeps the shopping list, as its own half of the items card', async () => {
    const r = await arrange(snag({ parts: ['Hinge'], bought: [] }));
    expect(r.queryByText('Add to shopping list')).not.toBeNull();
    expect(r.queryByText('Hinge')).not.toBeNull();
  });
});

// ─── one card for items and shopping ──────────────────────────────────────────
//
// Two facts that behave differently — linking never starts the job, adding
// something to pick up does — in one card with a heading each, rather than
// two cards with a bulky add control each.

describe('items and shopping', () => {
  const field = (r: ReturnType<typeof render>, label: string) =>
    r.root.findAll(
      (n: any) => typeof n.type !== 'string' && !!n.props?.onChangeText
        && n.props?.accessibilityLabel === label,
      { deep: true },
    )[0];

  // The shopping first and the linked items last, by the owner's decision.
  it('is one card with a heading for each half, the shopping list first', async () => {
    const r = await arrange();
    const order = r.getAllByType('Text').map((n: any) => String(n.props.children ?? ''));
    expect(order.indexOf('Items and shopping')).toBeGreaterThan(-1);
    expect(order.indexOf('Add to shopping list')).toBeGreaterThan(order.indexOf('Items and shopping'));
    expect(order.indexOf('Linked items')).toBeGreaterThan(order.indexOf('Add to shopping list'));
    expect(order).not.toContain('Anything to pick up?');
  });

  // The room's things sit on a line of their own under the words that say
  // where they came from — inline, they wrapped half under the label.
  it('puts the room’s pills on their own line, under the label', async () => {
    mock_getThings.mockResolvedValue([thing({ id: 't2', name: 'Extractor fan', room: 'Bathroom' })]);
    const r = await arrange(snag({ room: 'Bathroom' }));

    const label = r.root.findAll((n: any) => n.type === 'Text'
      && n.props.children === 'In the bathroom:', { deep: true })[0];
    const pill = byLabel(r, 'Link Extractor fan');
    const row = (node: any): any => {
      let at = node.parent;
      while (at && !(at.type === 'View' && at.props?.style?.flexDirection === 'row')) at = at.parent;
      return at;
    };
    expect(label).toBeDefined();
    expect(pill).toBeDefined();
    expect(row(pill)).not.toBe(row(label));
    mock_getThings.mockResolvedValue([]);
  });

  // No box and Add button: the list's last row is the box, and it adds on
  // Return and when it is left — once, even though both land in one gesture.
  it('adds on Return and on leaving the box, once, with no Add button', async () => {
    mock_updateSnag.mockClear();
    mock_updateSnag.mockResolvedValue(snag({ parts: ['Hinge'] }));
    const r = await arrange(snag({ parts: [] }));
    expect(byLabel(r, 'Add to the shopping list')).toBeUndefined();

    const box = field(r, 'Something to pick up');
    expect(box.props.placeholder).toBe('Add something to pick up');
    await TestRenderer.act(async () => { box.props.onChangeText('Hinge'); });
    await TestRenderer.act(async () => {
      await field(r, 'Something to pick up').props.onSubmitEditing();
      await field(r, 'Something to pick up').props.onBlur();
    });

    expect(mock_updateSnag).toHaveBeenCalledTimes(1);
    expect(mock_updateSnag).toHaveBeenCalledWith('s1', { parts: ['Hinge'] });
  });

  it('adds when the box is left with a word in it', async () => {
    mock_updateSnag.mockClear();
    mock_updateSnag.mockResolvedValue(snag({ parts: ['Seal'] }));
    const r = await arrange(snag({ parts: [] }));

    await TestRenderer.act(async () => { field(r, 'Something to pick up').props.onChangeText('Seal'); });
    await TestRenderer.act(async () => { await field(r, 'Something to pick up').props.onBlur(); });
    expect(mock_updateSnag).toHaveBeenCalledWith('s1', { parts: ['Seal'] });
  });
});

// ─── the photos, and the top of the page ─────────────────────────────────────

describe('the top of the page', () => {
  const pressables = (r: ReturnType<typeof render>, label: string) => r.root.findAll(
    (n: any) => typeof n.type !== 'string' && n.props?.accessibilityLabel === label
      && !!n.props?.onPress,
    { deep: true },
  );

  // Both ways in sit under the headline as pills, never on the photo.
  // One pill, which then asks camera or library (November 2026): two pills on
  // a row of their own under every headline was a line of chrome.
  it('offers one Add a photo button that asks camera or library, never over the photo', async () => {
    const r = await arrange(snag({ photoPaths: ['h/a.jpg', 'h/b.jpg'] }));
    expect(r.queryByText('Take photo')).toBeNull();
    await press(byLabel(r, 'Add a photo'));
    expect(r.queryByText('Take photo')).not.toBeNull();
    expect(r.queryByText('Choose photos')).not.toBeNull();
    const doors = pressables(r, 'Open this photo');
    expect(doors.length).toBeGreaterThan(0);
    for (const door of doors) {
      expect(door.findAll((n: any) => n.props?.accessibilityLabel === 'Take a photo', { deep: true }))
        .toEqual([]);
    }
  });

  it('offers the same pill when there is no photo', async () => {
    const r = await arrange(snag({ photoPaths: [] }));
    await press(byLabel(r, 'Add a photo'));
    expect(r.queryByText('Take photo')).not.toBeNull();
    expect(r.queryByText('Choose photos')).not.toBeNull();
  });

  // The header names the room; the reference is small print, and deleting is
  // behind More rather than a bin in the corner.
  it('keeps the reference in the small print and Delete behind More', async () => {
    const r = await arrange(snag({ room: 'Kitchen' }));
    expect(r.queryByText('SNAG-0041')).not.toBeNull();
    expect(byLabel(r, 'Delete')).toBeUndefined();
    await press(byLabel(r, 'More'));
    expect(byLabel(r, 'Delete')).toBeDefined();
  });

  // Your own job filed by you tells you nothing; somebody else filing it is
  // the only way you would know, with no notifications.
  it('says who filed it only when it was somebody else', async () => {
    const mine = await arrange(snag({ reporterId: 'me', reporterName: 'Me' }));
    expect(mine.queryByText('Added by you')).toBeNull();

    const theirs = await arrange(snag({ reporterId: 'sam', reporterName: 'Sam' }));
    expect(theirs.queryByText('Added by Sam')).not.toBeNull();
  });

  it('keeps when a repeat was last done', async () => {
    const r = await arrange(snag({ repeatDays: 30, dueAt: ahead(20), lastDoneAt: '2026-09-01T00:00:00Z' }));
    const said = r.getAllByType('Text').map((n: any) => String(n.props.children ?? '')).join(' ');
    expect(said).toContain('Last done');
  });

  it('shows the room as a pill that says it opens', async () => {
    const r = await arrange(snag({ room: 'Kitchen' }));
    const door = byLabel(r, 'In the Kitchen — change it');
    expect(door.findAll((n: any) => n.props?.name === 'chevron-down', { deep: true }).length)
      .toBeGreaterThan(0);
  });
});

// ─── taking a photo off, and keeping the strip current ──────────────────────
//
// A blurry shot, or a photo filed on the wrong job, had no way off. Now the ×
// removes it at once, the thing page's way, and the toast offers Undo: the row
// is written now so it is gone for everyone, and the file waits until Undo can
// no longer want it. It never leaves a job with neither a photo nor words
// (`snags_has_something`).

describe('removing a photo', () => {
  const removers = (r: ReturnType<typeof render>) => r.root.findAll(
    (n: any) => typeof n.type !== 'string' && n.props?.accessibilityLabel === 'Remove this photo'
      && !!n.props?.onPress,
  );
  /** The Undo the last toast offered. */
  const undo = () => {
    const call = mock_showToast.mock.calls[mock_showToast.mock.calls.length - 1];
    expect(call[1]).toEqual({ label: 'Undo', onPress: expect.any(Function) });
    return call[1].onPress as () => void;
  };

  it('puts a × on each photo, beside its door and never inside it', async () => {
    const r = await arrange(snag({ photoPaths: ['h/a.jpg', 'h/b.jpg'] }));
    expect(removers(r)).toHaveLength(2);
    const doors = r.root.findAll(
      (n: any) => typeof n.type !== 'string' && n.props?.accessibilityLabel === 'Open this photo'
        && !!n.props?.onPress,
    );
    for (const door of doors) {
      expect(door.findAll((n: any) => n.props?.accessibilityLabel === 'Remove this photo', { deep: true }))
        .toEqual([]);
    }
  });

  it('removes at once, with Undo, and lets the file go only after the row', async () => {
    const r = await arrange(snag({ photoPaths: ['h/a.jpg', 'h/b.jpg'] }));
    mock_updateSnag.mockResolvedValue(snag({ photoPaths: ['h/b.jpg'] }));

    await press(removers(r)[0]);

    // No question first: a mis-tap is what Undo is for.
    expect(r.queryByText('Remove this photo?')).toBeNull();
    expect(mock_updateSnag).toHaveBeenCalledWith('s1', { photoPaths: ['h/b.jpg'] });
    expect(mock_deleteFileLater).toHaveBeenCalledWith('h/a.jpg');
    expect(mock_updateSnag.mock.invocationCallOrder[0])
      .toBeLessThan(mock_deleteFileLater.mock.invocationCallOrder[0]);
    // Never the file straight away: Undo needs it.
    expect(mock_deleteStoredFiles).not.toHaveBeenCalled();
    expect(mock_showToast).toHaveBeenCalledWith('Photo removed', expect.objectContaining({ label: 'Undo' }));
    expect(removers(r)).toHaveLength(1);
  });

  it('puts it back where it was on Undo, keeping the file first', async () => {
    const r = await arrange(snag({ photoPaths: ['h/a.jpg', 'h/b.jpg', 'h/c.jpg'] }));
    mock_updateSnag.mockResolvedValue(snag({ photoPaths: ['h/a.jpg', 'h/c.jpg'] }));
    await press(removers(r)[1]);

    mock_getSnag.mockResolvedValue(snag({ photoPaths: ['h/a.jpg', 'h/c.jpg'] }));
    mock_updateSnag.mockResolvedValue(snag({ photoPaths: ['h/a.jpg', 'h/b.jpg', 'h/c.jpg'] }));
    await TestRenderer.act(async () => { await undo()(); });

    expect(mock_keepFile).toHaveBeenCalledWith('h/b.jpg');
    expect(mock_keepFile.mock.invocationCallOrder[0])
      .toBeLessThan(mock_updateSnag.mock.invocationCallOrder[1]);
    expect(mock_updateSnag).toHaveBeenLastCalledWith('s1', { photoPaths: ['h/a.jpg', 'h/b.jpg', 'h/c.jpg'] });
    expect(removers(r)).toHaveLength(3);
  });

  // The other phone may have added one while the toast was up.
  it('puts it back among what is there now, not what was there then', async () => {
    const r = await arrange(snag({ photoPaths: ['h/a.jpg', 'h/b.jpg'] }));
    mock_updateSnag.mockResolvedValue(snag({ photoPaths: ['h/b.jpg'] }));
    await press(removers(r)[0]);

    mock_getSnag.mockResolvedValue(snag({ photoPaths: ['h/b.jpg', 'h/theirs.jpg'] }));
    await TestRenderer.act(async () => { await undo()(); });

    expect(mock_updateSnag).toHaveBeenLastCalledWith('s1', {
      photoPaths: ['h/a.jpg', 'h/b.jpg', 'h/theirs.jpg'],
    });
  });

  it('lets the file go after all when Undo cannot write', async () => {
    const r = await arrange(snag({ photoPaths: ['h/a.jpg', 'h/b.jpg'] }));
    mock_updateSnag.mockResolvedValueOnce(snag({ photoPaths: ['h/b.jpg'] }));
    await press(removers(r)[0]);

    mock_updateSnag.mockRejectedValueOnce(new Error('No'));
    await TestRenderer.act(async () => { await undo()(); });

    expect(mock_keepFile).toHaveBeenCalledWith('h/a.jpg');
    expect(mock_deleteFileLater).toHaveBeenCalledTimes(2);
  });

  // The strip is what was there when the page last read it, and a list
  // filtered from that copy would drop a photo the other phone added since.
  it('filters the paths as they are now, not as the page last read them', async () => {
    const r = await arrange(snag({ photoPaths: ['h/a.jpg'], description: 'Gutters' }));
    mock_getSnag.mockResolvedValue(snag({ photoPaths: ['h/a.jpg', 'h/new.jpg'] }));
    mock_updateSnag.mockResolvedValue(snag({ photoPaths: ['h/new.jpg'] }));

    await press(removers(r)[0]);

    expect(mock_updateSnag).toHaveBeenCalledWith('s1', { photoPaths: ['h/new.jpg'] });
  });

  it('writes nothing, and keeps the file, when the other phone already took it off', async () => {
    const r = await arrange(snag({ photoPaths: ['h/a.jpg', 'h/b.jpg'] }));
    mock_getSnag.mockResolvedValue(snag({ photoPaths: ['h/b.jpg'] }));

    await press(removers(r)[0]);

    expect(mock_updateSnag).not.toHaveBeenCalled();
    expect(mock_deleteFileLater).not.toHaveBeenCalled();
    expect(removers(r)).toHaveLength(1);
  });

  it('keeps the file, and offers no Undo, when the row write is refused', async () => {
    const r = await arrange(snag({ photoPaths: ['h/a.jpg', 'h/b.jpg'] }));
    mock_updateSnag.mockRejectedValueOnce(new Error('No'));

    await press(removers(r)[0]);

    expect(mock_deleteFileLater).not.toHaveBeenCalled();
    expect(mock_showToast).not.toHaveBeenCalled();
  });

  // The server would refuse it with a constraint name. The dialog offers the
  // words that would let the photo go instead of a removal that cannot work.
  it('offers to say what is wrong when the photo is all the job has', async () => {
    const r = await arrange(snag({ photoPaths: ['h/a.jpg'], description: null }));

    await press(removers(r)[0]);
    expect(r.queryByText('This photo is all the job has')).not.toBeNull();

    await press(button(r, "Say what's wrong"));
    expect(mock_updateSnag).not.toHaveBeenCalled();
    expect(mock_deleteFileLater).not.toHaveBeenCalled();
    // The edit sheet, where the words go.
    expect(r.root.findAll((n: any) => typeof n.type !== 'string'
      && n.props?.accessibilityLabel === "What's wrong?").length).toBeGreaterThan(0);
  });

  it('lets the only photo go once the job has words', async () => {
    const r = await arrange(snag({ photoPaths: ['h/a.jpg'], description: 'Gutters' }));
    mock_updateSnag.mockResolvedValue(snag({ photoPaths: [], description: 'Gutters' }));

    await press(removers(r)[0]);

    expect(mock_updateSnag).toHaveBeenCalledWith('s1', { photoPaths: [] });
    expect(mock_deleteFileLater).toHaveBeenCalledWith('h/a.jpg');
  });
});

describe('photos added on this phone or the other one', () => {
  // A photo added here is written into the paths as they are now, so one the
  // other phone took off meanwhile stays off.
  it('adds to the paths as they are now', async () => {
    mock_addPhotos.mockImplementation(async (_prefix: string, save: (p: string[]) => Promise<void>) => {
      await save(['h/mine.jpg']);
    });
    const r = await arrange(snag({ photoPaths: ['h/a.jpg', 'h/gone.jpg'] }));
    mock_getSnag.mockResolvedValue(snag({ photoPaths: ['h/a.jpg'] }));
    mock_updateSnag.mockResolvedValue(snag({ photoPaths: ['h/a.jpg', 'h/mine.jpg'] }));

    await press(byLabel(r, 'Add a photo'));
    await press(byLabel(r, 'Choose photos'));

    expect(mock_updateSnag).toHaveBeenCalledWith('s1', { photoPaths: ['h/a.jpg', 'h/mine.jpg'] });
  });

  // It used to be signed only when the page loaded, so a photo added here sat
  // as an empty frame until the job was opened again.
  it('signs a photo the moment it is on the strip', async () => {
    mock_addPhotos.mockImplementation(async (_prefix: string, save: (p: string[]) => Promise<void>) => {
      await save(['h/mine.jpg']);
    });
    const r = await arrange(snag({ photoPaths: [] }));
    mock_getFileUrls.mockClear();
    mock_updateSnag.mockResolvedValue(snag({ photoPaths: ['h/mine.jpg'] }));

    await press(byLabel(r, 'Add a photo'));
    await press(byLabel(r, 'Choose photos'));

    expect(mock_getFileUrls).toHaveBeenCalledWith(['h/mine.jpg']);
  });

  it('keeps itself current while the page is open', async () => {
    await arrange(snag({ photoPaths: ['h/a.jpg'] }));
    expect(mock_keepCurrent.everyMs).toBe(30_000);
    expect(mock_keepCurrent.paused).toBe(false);
  });

  it('shows what the other phone added or took off, and nothing else', async () => {
    const r = await arrange(snag({ photoPaths: ['h/a.jpg', 'h/b.jpg'] }));
    // A note half typed here must survive the re-read.
    const note = r.root.findAll((n: any) => typeof n.type !== 'string'
      && n.props?.accessibilityLabel === 'Add a note' && 'onChangeText' in n.props)[0];
    await TestRenderer.act(async () => { note.props.onChangeText('Ordered the part'); });

    mock_getSnag.mockResolvedValue(snag({
      photoPaths: ['h/b.jpg', 'h/theirs.jpg'], description: 'Somebody else changed this',
    }));
    await TestRenderer.act(async () => { await mock_keepCurrent.refresh!(); });

    expect(removers(r)).toHaveLength(2);
    expect(mock_getFileUrls).toHaveBeenLastCalledWith(['h/b.jpg', 'h/theirs.jpg']);
    // Only the photos: the rest of the page is left as it was.
    expect(r.queryByText('Toilet cistern keeps running')).not.toBeNull();
    const after = r.root.findAll((n: any) => typeof n.type !== 'string'
      && n.props?.accessibilityLabel === 'Add a note' && 'onChangeText' in n.props)[0];
    expect(after.props.value).toBe('Ordered the part');
    // A typed note is kept on the device (lib/noteDrafts.ts); forget it, or
    // the next test opens this job with it in the box.
    await TestRenderer.act(async () => { after.props.onChangeText(''); });
  });

  it('pauses while a photo is open full screen', async () => {
    const r = await arrange(snag({ photoPaths: ['h/a.jpg'] }));
    mock_getFileUrls.mockResolvedValue({ 'h/a.jpg': 'https://x/a.jpg' });
    await TestRenderer.act(async () => { await mock_keepCurrent.refresh!(); });
    await press(byLabel(r, 'Open this photo'));
    expect(mock_keepCurrent.paused).toBe(true);
    mock_getFileUrls.mockResolvedValue({});
  });

  const removers = (r: ReturnType<typeof render>) => r.root.findAll(
    (n: any) => typeof n.type !== 'string' && n.props?.accessibilityLabel === 'Remove this photo'
      && !!n.props?.onPress,
  );
});

// ---------------------------------------------------------------- repeats
//
// A one-off job has no due date any more: the date box and its two quick dates
// came off the page by the owner's decision (September 2026). What still has a
// date is a job that comes round, and the Repeats row — the page's last thing —
// is what sets it: one row stating the answer, opening a sheet that is *Never*
// or *Every [n] [days · weeks · months · years]*. Taps write when pressed, the
// number when it is left, and there is no line of prose under it.

describe('repeats, and no due date', () => {
  const texts = (r: ReturnType<typeof render>) =>
    r.getAllByType('Text').map((n: any) => String(n.props.children ?? ''));

  /** The Repeats row on the page — its label carries the answer. */
  const repeatsRow = (r: ReturnType<typeof render>) => r.root.findAll(
    (n: any) => typeof n.type !== 'string' && !!n.props?.onPress
      && typeof n.props?.accessibilityLabel === 'string'
      && n.props.accessibilityLabel.startsWith('Repeats:'),
    { deep: true },
  )[0];

  /** A radio in the sheet — Never, Every, or a unit — by its words. Absent while the sheet is shut. */
  const radio = (r: ReturnType<typeof render>, label: string) => r.root.findAll(
    (n: any) => typeof n.type !== 'string' && n.props?.accessibilityRole === 'radio'
      && n.props?.accessibilityLabel === label && !!n.props?.onPress,
    { deep: true },
  )[0];
  const lit = (node: any) => node.props.accessibilityState.selected;

  /** The number box, looked up fresh each time because every keystroke re-renders it. */
  const box = (r: ReturnType<typeof render>) => r.root.findAll(
    (n: any) => typeof n.type !== 'string' && !!n.props?.onChangeText
      && n.props?.accessibilityLabel === 'How many',
    { deep: true },
  )[0];

  const openRepeats = async (r: ReturnType<typeof render>) => { await press(repeatsRow(r)); };
  const typeIn = async (r: ReturnType<typeof render>, text: string) => {
    await TestRenderer.act(async () => { box(r).props.onChangeText(text); });
  };
  const leave = async (r: ReturnType<typeof render>) => {
    await TestRenderer.act(async () => { await box(r).props.onBlur(); });
  };
  const done = async (r: ReturnType<typeof render>) => {
    const all = r.root.findAll((n: any) => typeof n.type !== 'string'
      && n.props?.accessibilityLabel === 'Done' && !!n.props?.onPress, { deep: true });
    await press(all[all.length - 1]);
  };

  it('has no date box and no quick dates, repeating or not', async () => {
    for (const row of [snag({ repeatDays: null, dueAt: null }), snag({ repeatDays: 180, dueAt: ahead(30) })]) {
      const r = await arrange(row);
      expect(r.queryByText("When's it due?")).toBeNull();
      expect(button(r, 'This weekend')).toBeUndefined();
      expect(button(r, 'Next week')).toBeUndefined();
      const dateBoxes = r.root.findAll((n: any) => typeof n.type !== 'string'
        && n.props?.accessibilityLabel === 'Date' && !!n.props?.onChangeText, { deep: true });
      expect(dateBoxes).toEqual([]);
    }
  });

  // The four common answers are one tap each above the box (November 2026):
  // *monthly* had become three presses and a keyboard.
  it('sets a common repeat in one tap, and closes', async () => {
    mock_updateSnag.mockClear();
    mock_updateSnag.mockResolvedValue(snag({ repeatDays: 30, dueAt: ahead(30) }));
    const r = await arrange(snag({ repeatDays: null, dueAt: null }));
    await openRepeats(r);
    await press(byLabel(r, 'Monthly'));
    expect(mock_updateSnag).toHaveBeenCalledTimes(1);
    expect(mock_updateSnag.mock.calls[0][1]).toEqual(expect.objectContaining({ repeatDays: 30 }));
    expect(byLabel(r, 'Monthly')).toBeUndefined();
  });

  // One pill saying the answer, and nothing behind a Yes: the sheet is the
  // common answers as chips, then Never, or every so many of a unit.
  it('is one row stating the answer, with Never or every so many behind it', async () => {
    const r = await arrange(snag({ repeatDays: null }));

    expect(repeatsRow(r).props.accessibilityLabel).toBe('Repeats: Never');
    expect(box(r)).toBeUndefined();
    expect(button(r, 'Yes')).toBeUndefined();

    await openRepeats(r);
    expect(lit(radio(r, 'Never'))).toBe(true);
    expect(lit(radio(r, 'Every'))).toBe(false);
    expect(box(r).props.value).toBe('1');
    expect(lit(radio(r, 'month'))).toBe(true);
    expect(radio(r, 'Every 6 months')).toBeUndefined();
    expect(r.queryByText("When's the next one due?")).toBeNull();
  });

  it('sets a repeat when the box is left, not per keystroke, dating it a cycle out', async () => {
    mock_updateSnag.mockClear();
    mock_updateSnag.mockResolvedValue(snag({ repeatDays: 180, dueAt: ahead(180) }));
    const r = await arrange(snag({ repeatDays: null, dueAt: null }));

    await openRepeats(r);
    await typeIn(r, '6');
    expect(mock_updateSnag).not.toHaveBeenCalled();
    expect(lit(radio(r, 'Every'))).toBe(true);

    await leave(r);
    expect(mock_updateSnag).toHaveBeenCalledTimes(1);
    const [, update] = mock_updateSnag.mock.calls[0];
    expect(update.repeatDays).toBe(180);
    expect(Math.round((new Date(update.dueAt).getTime() - Date.now()) / DAY)).toBe(180);
    // The sheet stays open, because the unit may be next.
    expect(box(r)).toBeDefined();
    expect(repeatsRow(r).props.accessibilityLabel).toBe('Repeats: Every 6 months');
  });

  // Return and the blur after it land in one gesture.
  it('writes once when Return and the blur land together', async () => {
    mock_updateSnag.mockClear();
    mock_updateSnag.mockResolvedValue(snag({ repeatDays: 60, dueAt: ahead(60) }));
    const r = await arrange(snag({ repeatDays: null, dueAt: null }));

    await openRepeats(r);
    await typeIn(r, '2');
    await TestRenderer.act(async () => {
      await box(r).props.onSubmitEditing();
      await box(r).props.onBlur();
    });
    expect(mock_updateSnag).toHaveBeenCalledTimes(1);
    expect(mock_updateSnag.mock.calls[0][1].repeatDays).toBe(60);
  });

  it('writes the unit as soon as it is picked, and leaves a set date alone', async () => {
    const due = ahead(30);
    mock_updateSnag.mockClear();
    mock_updateSnag.mockResolvedValue(snag({ repeatDays: 42, dueAt: due }));
    const r = await arrange(snag({ repeatDays: 180, dueAt: due }));

    await openRepeats(r);
    expect(box(r).props.value).toBe('6');
    expect(lit(radio(r, 'months'))).toBe(true);
    await press(radio(r, 'weeks'));
    expect(mock_updateSnag).toHaveBeenCalledWith('s1', { repeatDays: 42, dueAt: due });
  });

  it('leaves a date already set alone when a repeat is chosen', async () => {
    const due = ahead(10);
    mock_updateSnag.mockResolvedValue(snag({ repeatDays: 30, dueAt: due }));
    const r = await arrange(snag({ repeatDays: null, dueAt: due }));

    await openRepeats(r);
    await press(radio(r, 'Every'));
    expect(mock_updateSnag).toHaveBeenCalledWith('s1', { repeatDays: 30, dueAt: due });
  });

  // Tabbing through the box must not start a repeat, and a number that says
  // what is already there is not a change.
  it('writes nothing when the box is left saying what it said', async () => {
    mock_updateSnag.mockClear();
    const r = await arrange(snag({ repeatDays: 180, dueAt: ahead(30) }));

    await openRepeats(r);
    await leave(r);
    await typeIn(r, '6');
    await leave(r);
    await done(r);
    expect(mock_updateSnag).not.toHaveBeenCalled();
    expect(box(r)).toBeUndefined();
  });

  it('writes nothing when a sheet opened on Never is closed untouched', async () => {
    mock_updateSnag.mockClear();
    const r = await arrange(snag({ repeatDays: null, dueAt: null }));

    await openRepeats(r);
    await leave(r);
    await done(r);
    expect(mock_updateSnag).not.toHaveBeenCalled();
  });

  // A repeat with no date never comes round, and with no date box pressing
  // Every is the only way such a row can be given one.
  it('dates a repeat that has no date when Every is pressed', async () => {
    mock_updateSnag.mockResolvedValue(snag({ repeatDays: 180, dueAt: ahead(180) }));
    const r = await arrange(snag({ repeatDays: 180, dueAt: null }));
    expect(texts(r)).toContain('No date yet');

    await openRepeats(r);
    await press(radio(r, 'Every'));
    const [, update] = mock_updateSnag.mock.calls[0];
    expect(update.repeatDays).toBe(180);
    expect(Math.round((new Date(update.dueAt).getTime() - Date.now()) / DAY)).toBe(180);
  });

  // With no box to clear it from, a date a stopped repeat left behind would
  // sit under Due soon and go overdue for ever.
  it('clears the date as well as the repeat on Never, and closes', async () => {
    mock_updateSnag.mockResolvedValue(snag({ repeatDays: null, dueAt: null }));
    const r = await arrange(snag({ repeatDays: 180, dueAt: ahead(30) }));

    await openRepeats(r);
    await press(radio(r, 'Never'));
    expect(mock_updateSnag).toHaveBeenCalledWith('s1', { repeatDays: null, dueAt: null });
    expect(box(r)).toBeUndefined();
  });

  it('writes nothing on Never when there is neither a repeat nor a date', async () => {
    mock_updateSnag.mockClear();
    const r = await arrange(snag({ repeatDays: null, dueAt: null }));

    await openRepeats(r);
    await press(radio(r, 'Never'));
    expect(mock_updateSnag).not.toHaveBeenCalled();
  });

  // A heat pump serviced every two years arrives from the thing page with 730
  // days; the sheet says it the way the row does.
  it('opens on the cycle the job carries, said the way the row says it', async () => {
    const r = await arrange(snag({ repeatDays: 730, dueAt: ahead(30) }));
    expect(repeatsRow(r).props.accessibilityLabel).toBe('Repeats: Every 2 years');

    await openRepeats(r);
    expect(lit(radio(r, 'Every'))).toBe(true);
    expect(lit(radio(r, 'Never'))).toBe(false);
    expect(box(r).props.value).toBe('2');
    expect(lit(radio(r, 'years'))).toBe(true);
  });

  it('keeps weeks as weeks', async () => {
    const r = await arrange(snag({ repeatDays: 56, dueAt: ahead(30) }));
    expect(repeatsRow(r).props.accessibilityLabel).toBe('Repeats: Every 8 weeks');

    await openRepeats(r);
    expect(box(r).props.value).toBe('8');
    expect(lit(radio(r, 'weeks'))).toBe(true);
  });

  // Nothing else on the page shows the day any more, so the row does — the
  // local day, day first, never just the month. And the sheet carries no line
  // of prose, by the owner's decision.
  it('states the day it is next due on the row, and nothing under the choices', async () => {
    const r = await arrange(snag({ repeatDays: 180, dueAt: '2026-11-08T00:00:00.000' }));
    expect(texts(r)).toContain('Next due 08/11/2026');

    await openRepeats(r);
    const said = texts(r).join(' ');
    expect(said).not.toContain('Due soon');
    expect(said).not.toContain('reminders');
  });

  // Leaving writes what is still in a box — the sheet's Done included, since a
  // press does not reliably blur a box on native.
  it('writes a number still in the box when the sheet is closed', async () => {
    mock_updateSnag.mockClear();
    mock_updateSnag.mockResolvedValue(snag({ repeatDays: 90, dueAt: ahead(90) }));
    const r = await arrange(snag({ repeatDays: null, dueAt: null }));

    await openRepeats(r);
    await typeIn(r, '3');
    await done(r);
    expect(mock_updateSnag).toHaveBeenCalledTimes(1);
    expect(mock_updateSnag.mock.calls[0][1].repeatDays).toBe(90);
    expect(box(r)).toBeUndefined();
  });

  it('refuses a number that cannot be a repeat, in words, and stays open', async () => {
    mock_updateSnag.mockClear();
    const r = await arrange(snag({ repeatDays: null, dueAt: null }));

    await openRepeats(r);
    await typeIn(r, '');
    await leave(r);
    expect(texts(r)).toContain('Type how many');
    await done(r);
    expect(box(r)).toBeDefined();

    await typeIn(r, '11');
    await press(radio(r, 'years'));
    expect(texts(r)).toContain('Ten years is the longest');
    expect(mock_updateSnag).not.toHaveBeenCalled();
  });

  // A refusal is a fact about the press, so it is said where the press was,
  // with the sheet still open.
  it('keeps the sheet open and says why when the write is refused', async () => {
    mock_updateSnag.mockRejectedValueOnce(new Error('Could not save that'));
    const r = await arrange(snag({ repeatDays: null, dueAt: null }));

    await openRepeats(r);
    await press(radio(r, 'Every'));
    expect(box(r)).toBeDefined();
    expect(texts(r)).toContain('Could not save that');
  });
});

// ------------------------------------------------------------------ leaving
//
// Leaving saves. The page had a Save that mostly read Close, beside a back
// arrow that already did the same; every control here writes when pressed, so
// the only thing it could be waiting on is the shopping box — and the page now
// commits that itself on the way out, and before Mark done.

describe('leaving the page', () => {
  const texts = (r: ReturnType<typeof render>) =>
    r.getAllByType('Text').map((n: any) => String(n.props.children ?? ''));

  const field = (r: ReturnType<typeof render>, label: string) =>
    r.root.findAll(
      (n: any) => typeof n.type !== 'string' && !!n.props?.onChangeText
        && n.props?.accessibilityLabel === label,
      { deep: true },
    )[0];

  /** What React Navigation does on a back press: ask first, then go. */
  async function leave() {
    const action = { type: 'GO_BACK' };
    const e = { preventDefault: jest.fn(), data: { action } };
    await TestRenderer.act(async () => { mock_listeners.beforeRemove?.(e); });
    await settle();
    return { prevented: e.preventDefault.mock.calls.length > 0, action };
  }

  it('has no Save or Close — the footer holds Mark done', async () => {
    const r = await arrange();
    expect(button(r, 'Save')).toBeUndefined();
    expect(button(r, 'Close')).toBeUndefined();
    expect(button(r, 'Mark done')).toBeDefined();
    // Nothing waiting is the resting state: the footer says nothing about it.
    expect(texts(r)).not.toContain('All changes saved');
  });

  it('lets the page go without a write when nothing is in a box', async () => {
    mock_updateSnag.mockClear();
    await arrange();
    const { prevented } = await leave();
    expect(prevented).toBe(false);
    expect(mock_updateSnag).not.toHaveBeenCalled();
  });

  it('says a typed item will be kept on the way out', async () => {
    const r = await arrange(snag({ parts: [] }));
    await TestRenderer.act(async () => {
      field(r, 'Something to pick up').props.onChangeText('Hinge');
    });
    expect(texts(r)).toContain('1 unsaved change — kept when you leave');
  });

  it('writes a pending item in one call, then goes', async () => {
    mock_updateSnag.mockClear();
    mock_updateSnag.mockResolvedValue(snag());
    const r = await arrange(snag({ parts: [] }));

    await TestRenderer.act(async () => {
      field(r, 'Something to pick up').props.onChangeText('Hinge');
    });
    const { prevented, action } = await leave();

    expect(prevented).toBe(true);
    expect(mock_updateSnag).toHaveBeenCalledTimes(1);
    expect(mock_updateSnag).toHaveBeenCalledWith('s1', { parts: ['Hinge'] });
    expect(mock_dispatch).toHaveBeenCalledWith(action);
  });

  it('stays put when the write fails', async () => {
    mock_updateSnag.mockClear();
    mock_updateSnag.mockRejectedValue(new Error('Network'));
    const r = await arrange(snag({ parts: [] }));

    await TestRenderer.act(async () => {
      field(r, 'Something to pick up').props.onChangeText('Hinge');
    });
    await leave();
    expect(mock_dispatch).not.toHaveBeenCalled();
  });

  // Finishing a job with a part still typed in the box is finishing the job
  // that includes it.
  it('commits what is in a box before Mark done', async () => {
    mock_updateSnag.mockClear();
    mock_updateSnag.mockResolvedValue(snag({ parts: ['Hinge'] }));
    mock_setSnagStatus.mockResolvedValue(snag({ status: 'done', doneAt: new Date().toISOString() }));
    const r = await arrange(snag({ parts: [] }));

    await TestRenderer.act(async () => {
      field(r, 'Something to pick up').props.onChangeText('Hinge');
    });
    await press(button(r, 'Mark done'));

    expect(mock_updateSnag.mock.calls[0][1].parts).toEqual(['Hinge']);
    expect(mock_setSnagStatus).toHaveBeenCalledWith('s1', 'done');
  });
});

// ------------------------------------------------------------- what reads first
//
// The conversation first — the notes, and asking SnagHQ directly under them —
// then what to get and what it is about, then whether it comes round, then the
// one state change a person makes by hand. The owner's order, from the preview.
describe('the order down the page', () => {
  it('reads the talk, then what to get, then what it is about, then the repeat', async () => {
    const r = await arrange(snag({ room: 'Bathroom', repeatDays: null }));

    // Flattened, in case a heading renders as an array of children and
    // `String(children)` would come back with a comma in it.
    const flat = (node: any): string =>
      (node.children ?? []).map((c: any) => (typeof c === 'string' ? c : flat(c))).join('');

    // The repeat is a pill beside the room now, above the talk.
    const wanted = ["Doesn't repeat", 'Notes', 'Ask SnagHQ about this', 'Items and shopping',
      'Add to shopping list', 'Linked items'];
    const seen = r.getAllByType('Text')
      .map((n: any) => flat(n).trim())
      .filter((t: string) => wanted.includes(t));

    expect(seen).toEqual(wanted);
  });

  // Finishing is the most common thing done to a job that exists, so it is in
  // the footer where a thumb finds it without scrolling past every card.
  it('puts Mark done in the footer, after all the content', async () => {
    const r = await arrange(snag({ repeatDays: null }));
    const order = r.getAllByType('Text')
      .map((n: any) => String(n.props.children ?? ''));

    expect(order.indexOf('Mark done')).toBeGreaterThan(order.indexOf('Linked items'));
    expect(button(r, 'Mark done').props.variant).toBeUndefined();
  });
});


// ─── the three facts at the top, and the way in to each ───────────────────────

describe('the meta row', () => {
  // The room is named, and says so when it is missing. The date is stated only
  // when there is one — a repeat's — and never asked for: nothing on the page
  // gives a one-off job a date, so a *No date* chip would be a door to nowhere.
  it('names the room, and the date only when there is one', async () => {
    const dated = await arrange(snag({ dueAt: ahead(3), repeatDays: 30, room: 'Bathroom' }));
    expect(dated.queryByText('Bathroom')).not.toBeNull();
    expect(dated.queryByText('Due in 3 days')).not.toBeNull();

    const bare = await arrange(snag({ dueAt: null, room: null }));
    expect(bare.queryByText('No date')).toBeNull();
    expect(bare.queryByText('No room')).not.toBeNull();
  });

  // Stated, never offered: the badge is not a control, and nothing up here
  // asks for a date.
  it('offers no way to date the job from the top', async () => {
    const r = await arrange(snag({ dueAt: ahead(3), repeatDays: 30 }));
    expect(byLabel(r, 'Give it a date')).toBeUndefined();
    expect(byLabel(r, "Change when it's due")).toBeUndefined();
  });

  // The room's one writer is the edit sheet, which is what the pencil opens.
  // The chip is a second door to it, never a second sheet.
  it('opens the edit sheet for the room, writing nothing on the way', async () => {
    const r = await arrange(snag({ room: 'Kitchen' }));
    await press(byLabel(r, 'In the Kitchen — change it'));

    expect(mock_updateSnag).not.toHaveBeenCalled();
    expect(r.queryByText('Edit this job')).not.toBeNull();
  });

  // Status is derived, and the one state change made by hand is at the foot
  // deliberately. A tappable status chip would be Mark done arriving at the
  // top by another door.
  it('leaves status alone — it is stated, not offered', async () => {
    const r = await arrange(snag({ status: 'open' }));
    const pressables = r.root.findAll(
      (n: any) => typeof n.type !== 'string'
        && !!n.props?.onPress
        && typeof n.props?.accessibilityLabel === 'string'
        && /status|mark.*(done|open)|start/i.test(n.props.accessibilityLabel),
      { deep: true },
    );
    // `Mark done` at the foot is the one control that changes the status, and
    // it is found here because a Button now names itself to a screen reader.
    // Compared as labels: a failure printing whole instances runs out of heap.
    const labels = [...new Set(pressables.map((n: any) => n.props.accessibilityLabel))];
    expect(labels).toEqual(['Mark done']);
    expect(mock_setSnagStatus).not.toHaveBeenCalled();
  });
});

// ─── the notes box ────────────────────────────────────────────────────────────

describe('the notes box', () => {
  // With no notifications anywhere in this product a note is the only way one
  // person tells the other anything, so the placeholder says what the box is
  // for. An example message would read as something already sent — the same
  // rule that keeps `7A204871` out of the SERIAL box, on the one box where
  // being believed matters most.
  it('names what the box is for rather than showing a message', async () => {
    const r = await arrange();
    const box = r.root.findAll(
      (n: any) => typeof n.type !== 'string' && n.props?.accessibilityLabel === 'Add a note',
      { deep: true },
    )[0];

    expect(box.props.placeholder).toBe('Add a note, or what you did');
    expect(box.props.multiline).toBe(true);
  });

  const noteBox = (r: ReturnType<typeof render>) => r.root.findAll(
    (n: any) => typeof n.type !== 'string' && n.props?.accessibilityLabel === 'Add a note'
      && !!n.props?.onChangeText,
    { deep: true },
  )[0];

  // One line at rest, four the moment it is used — the card was mostly empty
  // box on a page that is mostly read.
  it('rests as one line and opens to four when tapped', async () => {
    const r = await arrange();
    expect(r.queryByText('Add note')).toBeNull();
    expect(noteBox(r).props.numberOfLines).toBe(1);

    await TestRenderer.act(async () => { noteBox(r).props.onFocus(); });
    expect(noteBox(r).props.numberOfLines).toBe(4);
    expect(r.queryByText('Add note')).not.toBeNull();
  });

  it('stays open while it holds words, and never sends on leaving the box', async () => {
    const r = await arrange();
    await TestRenderer.act(async () => { noteBox(r).props.onFocus(); });
    await TestRenderer.act(async () => { noteBox(r).props.onChangeText('Ordered the seal'); });
    await TestRenderer.act(async () => { noteBox(r).props.onBlur(); });

    expect(r.queryByText('Add note')).not.toBeNull();
    expect(mock_addComment).not.toHaveBeenCalled();
  });

  // A word, not a glyph. A 48px square centred against a four-line box is a
  // chat affordance, and this is not a chat.
  it('commits with a labelled control under the box, not a send arrow', async () => {
    const r = await arrange();
    await TestRenderer.act(async () => { noteBox(r).props.onFocus(); });

    const send = byLabel(r, 'Add note');
    const arrows = send.findAll(
      (n: any) => typeof n.type !== 'string' && n.props?.name === 'arrow-up',
      { deep: true },
    );
    expect(arrows).toEqual([]);
  });

  // The question the job page review left open: a half-typed note used to be
  // dropped on leaving. It is kept on this device instead — never sent, since a
  // note is a message and `add_comment` starts the job.
  describe('a note not yet added', () => {
    const AsyncStorage = require('@react-native-async-storage/async-storage').default;
    beforeEach(async () => { await AsyncStorage.clear(); });

    const type = async (r: ReturnType<typeof render>, text: string) => {
      await TestRenderer.act(async () => { noteBox(r).props.onFocus(); });
      await TestRenderer.act(async () => { noteBox(r).props.onChangeText(text); });
      await TestRenderer.act(async () => { noteBox(r).props.onBlur(); });
    };

    it('is kept on the device and put back when the job is opened again', async () => {
      const first = await arrange();
      await type(first, 'Ordered the seal from');
      first.unmount();

      const again = await arrange();
      expect(noteBox(again).props.value).toBe('Ordered the seal from');
      expect(mock_addComment).not.toHaveBeenCalled();
    });

    it('is forgotten once it is added', async () => {
      const first = await arrange();
      await type(first, 'Ordered the seal');
      await TestRenderer.act(async () => { await byLabel(first, 'Add note').props.onPress(); });
      expect(mock_addComment).toHaveBeenCalledWith(snag().id, 'Ordered the seal');
      first.unmount();

      const again = await arrange();
      expect(noteBox(again).props.value).toBe('');
    });

    it('is named in the footer rather than claimed as saved', async () => {
      const r = await arrange();
      await type(r, 'Ordered the seal');
      expect(r.queryByText('Note not added yet — kept on this device')).not.toBeNull();
      expect(r.queryByText('All changes saved')).toBeNull();
    });
  });
});

describe('asking SnagHQ', () => {
  const asked = (over: Partial<any> = {}): any => ({
    id: 'r1', snagId: 's1', status: 'waiting', question: 'Why does it run?',
    createdAt: new Date().toISOString(), waitingSince: new Date().toISOString(),
    firstSeenAt: null, lastStaffReplyAt: null, closedAt: null, closedBy: null,
    messages: [],
    ...over,
  });

  // One outlined button, never a card of suggested questions — and outlined
  // because Mark done is the one filled button on the page.
  it('offers one outlined button, under the notes, when nobody has asked', async () => {
    const r = await arrange();
    const ask = button(r, 'Ask SnagHQ about this');
    expect(ask).toBeDefined();
    expect(ask.props.variant).toBe('outline');
    expect(r.queryByText('Asked SnagHQ')).toBeNull();

    const order = r.getAllByType('Text').map((n: any) => String(n.props.children ?? ''));
    expect(order.indexOf('Notes')).toBeGreaterThan(-1);
    expect(order.indexOf('Ask SnagHQ about this')).toBeGreaterThan(order.indexOf('Notes'));
    expect(order.indexOf('Ask SnagHQ about this')).toBeLessThan(order.indexOf('Items and shopping'));
  });

  it('shows the question and its state once asked, instead of the row', async () => {
    mock_getSupport.mockResolvedValue(asked());
    const r = await arrange();
    expect(r.queryByText('Asked SnagHQ')).not.toBeNull();
    expect(r.queryByText('Why does it run?')).not.toBeNull();
    expect(r.queryByText('Ask SnagHQ about this')).toBeNull();
  });

  it('survives a question it cannot read', async () => {
    mock_getSupport.mockRejectedValue(new Error('offline'));
    const r = await arrange();
    expect(r.queryByText('Toilet cistern keeps running')).not.toBeNull();
    expect(r.queryByText('Ask SnagHQ about this')).not.toBeNull();
  });

  it('sends the question without touching the job', async () => {
    const r = await arrange();
    await press(button(r, 'Ask SnagHQ about this'));
    const box = r.root.findAll((n: any) => n.props?.accessibilityLabel === 'What do you want to know?'
      && typeof n.props?.onChangeText === 'function')[0];
    await TestRenderer.act(async () => { box.props.onChangeText('  Can I fix it?  '); });
    mock_getSupport.mockResolvedValue(asked({ question: 'Can I fix it?' }));
    await press(topButton(r, 'Send to SnagHQ'));

    expect(mock_createSupport).toHaveBeenCalledWith('s1', 'Can I fix it?');
    expect(mock_updateSnag).not.toHaveBeenCalled();
    expect(mock_setSnagStatus).not.toHaveBeenCalled();
    expect(mock_showToast).toHaveBeenCalledWith('Sent to SnagHQ');
    expect(r.queryByText('Can I fix it?')).not.toBeNull();
  });
});

describe('asking SnagHQ, switched off', () => {
  beforeEach(() => { process.env.EXPO_PUBLIC_ASK_SNAGHQ = 'off'; });
  afterEach(() => { process.env.EXPO_PUBLIC_ASK_SNAGHQ = 'on'; });

  it('offers no button, shows no question and never reads one', async () => {
    mock_getSupport.mockClear();
    mock_getSupport.mockResolvedValue({
      id: 'r1', snagId: 's1', status: 'waiting', question: 'Why does it run?',
      createdAt: new Date().toISOString(), waitingSince: new Date().toISOString(),
      firstSeenAt: null, lastStaffReplyAt: null, closedAt: null, closedBy: null, messages: [],
    });
    const r = await arrange();
    expect(r.queryByText('Ask SnagHQ about this')).toBeNull();
    expect(r.queryByText('Asked SnagHQ')).toBeNull();
    expect(mock_getSupport).not.toHaveBeenCalled();
    expect(r.queryByText('Notes')).not.toBeNull();
  });
});

// A note can be corrected or taken back by the person who wrote it, and by
// nobody else. Neither starts the job, and a changed note says so.
describe('your own note', () => {
  const note = (over: Partial<any> = {}) => ({
    id: 'n1', snagId: 's1', authorId: 'me', authorName: 'Me', body: 'Ordered the part',
    createdAt: '2026-10-10T00:00:00Z', editedAt: null, ...over,
  });
  const byLabel = (r: ReturnType<typeof render>, label: string) =>
    r.root.findAll((n: any) => n.props?.accessibilityLabel === label && (n.props?.onPress || n.props?.onChangeText))[0];
  const words = (r: ReturnType<typeof render>) => r.getAllByType('Text').map((n: any) =>
    (n.children ?? []).map((c: any) => (typeof c === 'string' ? c : '')).join(''));

  it('can be changed, in one write, and says it was edited', async () => {
    mock_getComments.mockResolvedValue([note()]);
    mock_updateComment.mockResolvedValue(note({ body: 'Ordered the part, arriving Tuesday', editedAt: '2026-10-11T00:00:00Z' }));
    const r = await arrange();
    await press(byLabel(r, 'Change this note'));
    await TestRenderer.act(async () => { byLabel(r, 'Change the note').props.onChangeText('Ordered the part, arriving Tuesday'); });
    await press(byLabel(r, 'Save the note'));

    expect(mock_updateComment).toHaveBeenCalledWith('n1', 'Ordered the part, arriving Tuesday');
    expect(mock_updateSnag).not.toHaveBeenCalled();
    expect(r.queryByText('Ordered the part, arriving Tuesday')).not.toBeNull();
    expect(words(r).some((t) => t.includes('edited'))).toBe(true);
  });

  it('writes nothing when the words did not change', async () => {
    mock_getComments.mockResolvedValue([note()]);
    const r = await arrange();
    await press(byLabel(r, 'Change this note'));
    await press(byLabel(r, 'Save the note'));
    expect(mock_updateComment).not.toHaveBeenCalled();
  });

  it('is taken back with an Undo, and the Undo calls the delete off', async () => {
    mock_getComments.mockResolvedValue([note()]);
    mock_deleteNoteLater.mockReturnValue(new Promise(() => {}));
    const r = await arrange();
    await press(byLabel(r, 'Change this note'));
    await press(byLabel(r, 'Delete this note'));

    expect(mock_deleteNoteLater).toHaveBeenCalledWith('n1');
    expect(r.queryByText('Ordered the part')).toBeNull();
    const [message, action] = mock_showToast.mock.calls[mock_showToast.mock.calls.length - 1];
    expect(message).toBe('Note deleted');
    await TestRenderer.act(async () => { action.onPress(); });
    expect(mock_keepNote).toHaveBeenCalledWith('n1');
    expect(r.queryByText('Ordered the part')).not.toBeNull();
  });

  it("offers nothing on the other person's note", async () => {
    mock_getComments.mockResolvedValue([note({ authorId: 'sam', authorName: 'Sam' })]);
    const r = await arrange();
    expect(byLabel(r, 'Change this note')).toBeUndefined();
  });
});

// What a linked item takes is offered under the shopping box, one tap each:
// the dishwasher's page already knows its tablets. An offer a person presses,
// never a copy, because adding a part starts the job.
describe('parts a linked item takes', () => {
  const linkedTo = (over: Partial<any> = {}) => snag({
    room: 'Kitchen', parts: [],
    linkedThings: [{ id: 't1', name: 'Dishwasher', room: 'Kitchen', make: 'Bosch', model: 'SMS', kind: 'appliance' }],
    ...over,
  });

  it('offers them, and adds one through the same write a typed part uses', async () => {
    mock_getThings.mockResolvedValue([thing({ id: 't1', name: 'Dishwasher', room: 'Kitchen', consumables: ['Finish Quantum tablets'] })]);
    mock_updateSnag.mockClear();
    mock_updateSnag.mockResolvedValue(linkedTo({ parts: ['Finish Quantum tablets'] }));
    const r = await arrange(linkedTo());
    await TestRenderer.act(async () => {});
    await press(byLabel(r, 'Add Finish Quantum tablets to the shopping list'));
    expect(mock_updateSnag).toHaveBeenCalledWith('s1', { parts: ['Finish Quantum tablets'] });
  });

  it('offers nothing already on the list, and nothing from an item that is not linked', async () => {
    mock_getThings.mockResolvedValue([
      thing({ id: 't1', name: 'Dishwasher', room: 'Kitchen', consumables: ['Finish Quantum tablets'] }),
      thing({ id: 't2', name: 'Fridge', room: 'Kitchen', consumables: ['Water filter'] }),
    ]);
    const r = await arrange(linkedTo({ parts: ['finish quantum tablets'] }));
    await TestRenderer.act(async () => {});
    expect(byLabel(r, 'Add Finish Quantum tablets to the shopping list')).toBeUndefined();
    expect(byLabel(r, 'Add Water filter to the shopping list')).toBeUndefined();
  });
});

// Removing a photo is in the viewer, where it has just been looked at. A photo
// that will not open has no viewer, so only that one keeps a × on the page.
describe('removing a photo from the viewer', () => {
  const viewer = (r: ReturnType<typeof render>) => r.root.findAll(
    (n: any) => typeof n.props?.onRemove === 'function' && Array.isArray(n.props?.photos),
  )[0];
  const crosses = (r: ReturnType<typeof render>) => r.root.findAll(
    (n: any) => typeof n.type !== 'string' && n.props?.accessibilityLabel === 'Remove this photo' && !!n.props?.onPress,
  );

  it('puts no × on a photo that opens, and removes the one the viewer is showing', async () => {
    mock_getFileUrls.mockResolvedValue({ 'h/a.jpg': 'https://x/a.jpg', 'h/b.jpg': 'https://x/b.jpg' });
    mock_getSnag.mockResolvedValue(snag({ photoPaths: ['h/a.jpg', 'h/b.jpg'] }));
    mock_updateSnag.mockClear();
    mock_updateSnag.mockResolvedValue(snag({ photoPaths: ['h/a.jpg'] }));
    const r = await arrange(snag({ photoPaths: ['h/a.jpg', 'h/b.jpg'] }));
    await TestRenderer.act(async () => {});
    expect(crosses(r)).toEqual([]);

    await TestRenderer.act(async () => { await viewer(r).props.onRemove(1); });
    expect(mock_updateSnag).toHaveBeenCalledWith('s1', { photoPaths: ['h/a.jpg'] });
    mock_getFileUrls.mockResolvedValue({});
  });

  it('keeps the × on a photo that has no link to open', async () => {
    mock_getFileUrls.mockResolvedValue({ 'h/a.jpg': 'https://x/a.jpg' });
    const r = await arrange(snag({ photoPaths: ['h/a.jpg', 'h/broken.jpg'] }));
    await TestRenderer.act(async () => {});
    expect(crosses(r)).toHaveLength(1);
    mock_getFileUrls.mockResolvedValue({});
  });
});
