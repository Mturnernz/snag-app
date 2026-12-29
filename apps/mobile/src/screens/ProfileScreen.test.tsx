import React from 'react';
import TestRenderer from 'react-test-renderer';
import { render } from '@snag/app-core/test/render';
import ProfileScreen from './ProfileScreen';

// Deleting an account is the one action here that can take a whole household
// with it, and it has the same two failure modes as deleting a place:
//
//   - doing it on a mis-tap, which is why it asks for the name to be typed,
//   - and clearing the files after the membership that authorises clearing
//     them, which orphans every byte in silence because deleteStoredFiles
//     deliberately never throws. Same rule as deleting a household.

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
jest.mock('@react-navigation/native', () => ({
  useNavigation: () => ({ navigate: (...a: unknown[]) => mock_navigate(...a) }),
  useFocusEffect: (cb: () => void) => require('react').useEffect(cb, [cb]),
}));

const mock_navigate = jest.fn();
const mock_getMyInvitations = jest.fn().mockResolvedValue([]);
const mock_createHousehold = jest.fn();
const mock_rememberHousehold = jest.fn().mockResolvedValue(undefined);
jest.mock('@snag/app-core/lib/currentHome', () => ({
  rememberHousehold: (...a: unknown[]) => mock_rememberHousehold(...a),
}));
const mock_deleteMyAccount = jest.fn().mockResolvedValue(undefined);
const mock_getMyOrphanFilePaths = jest.fn().mockResolvedValue([]);
const mock_deleteStoredFiles = jest.fn().mockResolvedValue(undefined);
const mock_getMyAccountDeletions = jest.fn().mockResolvedValue([]);
const mock_signOut = jest.fn().mockResolvedValue({ forced: false });
const mock_getSnags = jest.fn().mockResolvedValue([]);

const mock_getMyData = jest.fn();
const mock_saveFile = jest.fn().mockResolvedValue({ path: null });
jest.mock('@snag/app-core/lib/download', () => ({ saveFile: (...a: unknown[]) => mock_saveFile(...a) }));
jest.mock('@snag/app-core/lib/supabase', () => ({
  getMyInvitations: (...a: unknown[]) => mock_getMyInvitations(...a),
  createHousehold: (...a: unknown[]) => mock_createHousehold(...a),
  getMyData: (...a: unknown[]) => mock_getMyData(...a),
  deleteMyAccount: (...a: unknown[]) => mock_deleteMyAccount(...a),
  getMyOrphanFilePaths: (...a: unknown[]) => mock_getMyOrphanFilePaths(...a),
  deleteStoredFiles: (...a: unknown[]) => mock_deleteStoredFiles(...a),
  getMyAccountDeletions: (...a: unknown[]) => mock_getMyAccountDeletions(...a),
  signOut: (...a: unknown[]) => mock_signOut(...a),
  upsertProfile: jest.fn().mockResolvedValue(undefined),
  getSnags: (...a: unknown[]) => mock_getSnags(...a),
}));
jest.mock('@snag/app-core/hooks/useToast', () => ({ useToast: () => ({ showToast: jest.fn() }) }));
const mock_showAlert = jest.fn();
jest.mock('@snag/app-core/lib/alert', () => ({ showAlert: (...a: unknown[]) => mock_showAlert(...a) }));
const mock_openUrl = jest.fn();
jest.mock('@snag/app-core/lib/openUrl', () => ({ openUrl: (...a: unknown[]) => mock_openUrl(...a) }));
jest.mock('@snag/app-core/hooks/useHousehold', () => ({ useHousehold: () => (global as any).__household }));

function arrange() {
  (global as any).__household = {
    household: { id: 'h', name: 'Home', createdAt: '2026-01-01T00:00:00Z' },
    profile: { id: 'me', displayName: 'Mike', createdAt: '2026-01-01T00:00:00Z', projectsEnabled: true },
    members: [{ householdId: 'h', profileId: 'me', displayName: 'Mike', role: 'owner' }],
    properties: [],
    activeProperty: null,
    setActiveProperty: jest.fn(),
    locations: [],
    reloadLocations: jest.fn().mockResolvedValue(undefined),
    refresh: jest.fn().mockResolvedValue(undefined),
    reloadAccount: jest.fn().mockResolvedValue(undefined),
    setUpNewHome: jest.fn().mockResolvedValue(undefined),
  };
}

const settle = () => TestRenderer.act(async () => {});

/** Render and let the loose-ends reads land before anything is asserted. */
async function renderProfile() {
  const r = render(<ProfileScreen />);
  await settle();
  return r;
}

const pressableAround = (r: ReturnType<typeof render>, text: string) => {
  let node: any = r.getByText(text);
  while (node) {
    if (typeof node.props?.onPress === 'function') return node;
    node = node.parent;
  }
  throw new Error(`Nothing pressable around "${text}"`);
};

const press = async (node: any) => {
  await TestRenderer.act(async () => {
    await node.props.onPress();
  });
};

beforeEach(() => {
  jest.clearAllMocks();
  arrange();
  mock_getMyInvitations.mockResolvedValue([]);
  mock_getMyOrphanFilePaths.mockResolvedValue([]);
  mock_deleteStoredFiles.mockResolvedValue(undefined);
  mock_deleteMyAccount.mockResolvedValue(undefined);
  mock_getMyAccountDeletions.mockResolvedValue([]);
  mock_signOut.mockResolvedValue({ forced: false });
  mock_getSnags.mockResolvedValue([]);
  mock_getMyData.mockResolvedValue({ exported_at: '2026-09-28T01:00:00Z', snags: [{ id: 's1' }] });
  mock_saveFile.mockResolvedValue({ path: null });
});

describe('deleting your account', () => {
  // A joiner deleting their account on 4 October 2026 took a household with
  // them. The confirmation now names what would actually go, read from the
  // server, rather than warning in general.
  it('names the household that would actually be deleted', async () => {
    mock_getMyAccountDeletions.mockResolvedValue([
      { householdId: 'h', householdName: '32 Le Roy', propertyNames: ['32 Le Roy', "Martin's Bay"] },
    ]);
    const r = render(<ProfileScreen />);
    await settle();
    await press(pressableAround(r, 'Delete my account'));

    const dialog = r.root.findAll(
      (n: any) => n.props?.confirmText === 'Mike' && typeof n.props?.onConfirm === 'function'
    )[0];
    expect(dialog.props.message).toMatch(/32 Le Roy \(Martin's Bay\)/);
    expect(dialog.props.message).toMatch(/is deleted/);
  });

  it('says nothing is deleted when every household is shared', async () => {
    const r = render(<ProfileScreen />);
    await settle();
    await press(pressableAround(r, 'Delete my account'));

    const dialog = r.root.findAll(
      (n: any) => n.props?.confirmText === 'Mike' && typeof n.props?.onConfirm === 'function'
    )[0];
    expect(dialog.props.message).toMatch(/Nothing is deleted with you/);
  });

  it('will not go through until the name is typed', async () => {
    const r = render(<ProfileScreen />);
    await settle();
    await press(pressableAround(r, 'Delete my account'));

    const dialog = r.root.findAll(
      (n: any) => n.props?.confirmText === 'Mike' && typeof n.props?.onConfirm === 'function'
    )[0];
    expect(dialog).toBeDefined();
    expect(mock_deleteMyAccount).not.toHaveBeenCalled();
  });

  it('clears the files before the account that authorises clearing them', async () => {
    mock_getMyOrphanFilePaths.mockResolvedValue(['h/one.jpg', 'h/docs/manual.pdf']);
    const order: string[] = [];
    mock_deleteStoredFiles.mockImplementation(async () => { order.push('files'); });
    mock_deleteMyAccount.mockImplementation(async () => { order.push('account'); });
    mock_signOut.mockImplementation(async () => { order.push('signout'); return { forced: false }; });

    const r = render(<ProfileScreen />);
    await settle();
    await press(pressableAround(r, 'Delete my account'));

    const dialog = r.root.findAll(
      (n: any) => n.props?.confirmText === 'Mike' && typeof n.props?.onConfirm === 'function'
    )[0];
    await TestRenderer.act(async () => dialog.props.onConfirm());

    expect(mock_deleteStoredFiles).toHaveBeenCalledWith(['h/one.jpg', 'h/docs/manual.pdf']);
    expect(order).toEqual(['files', 'account', 'signout']);
  });

  // The session now belongs to an account that doesn't exist, so staying signed
  // in renders a navigator over data every read will refuse.
  it('signs out afterwards', async () => {
    const r = render(<ProfileScreen />);
    await settle();
    await press(pressableAround(r, 'Delete my account'));

    const dialog = r.root.findAll(
      (n: any) => n.props?.confirmText === 'Mike' && typeof n.props?.onConfirm === 'function'
    )[0];
    await TestRenderer.act(async () => dialog.props.onConfirm());

    expect(mock_signOut).toHaveBeenCalled();
  });

  // Signing out is the everyday door; this is the other one. Both being equally
  // loud is how somebody ends their account meaning to close the tab.
  it('sits quieter than signing out', async () => {
    const r = render(<ProfileScreen />);
    await settle();

    // The Button component itself, not the Pressable it renders through: the
    // variant is the thing being asserted and it only exists up there.
    const button = (label: string) =>
      r.root.findAll(
        (n: any) => typeof n.type !== 'string' && n.props?.label === label
      )[0];

    expect(button('Sign out').props.variant).toBe('outline');
    // Quiet, and clay: it used to be the action colour, like Download my data.
    expect(button('Delete my account').props.variant).toBe('dangerGhost');
  });
});

/**
 * The quiet list, and the rule it exists under.
 *
 * *A global completeness meter is the shaming number that gets an app closed
 * and not reopened.* These pin the four ways this section would become one.
 */
// Seeing and correcting what is kept is not only for the moment of signing
// up, so the statement Create account links to is reachable from here too.
describe('privacy', () => {
  it('opens the privacy statement', async () => {
    const r = await renderProfile();
    await TestRenderer.act(async () => pressableAround(r, 'Privacy statement').props.onPress());
    expect(mock_openUrl).toHaveBeenCalledWith('https://www.snaghq.co.nz/privacy');
  });

  it('opens the terms beside it', async () => {
    const r = await renderProfile();
    await TestRenderer.act(async () => pressableAround(r, 'Terms').props.onPress());
    expect(mock_openUrl).toHaveBeenCalledWith('https://www.snaghq.co.nz/terms');
  });
});

// A copy of what is kept is the Privacy Act's own ask, so it is one press
// here rather than an email to somebody who runs queries by hand.
describe('downloading your data', () => {
  it('reads it once and hands over one JSON file named for the day', async () => {
    const r = await renderProfile();
    await press(pressableAround(r, 'Download my data'));

    expect(mock_getMyData).toHaveBeenCalledTimes(1);
    expect(mock_saveFile).toHaveBeenCalledTimes(1);
    const [fileName, contents, mime] = mock_saveFile.mock.calls[0];
    expect(fileName).toMatch(/^snag-data-\d{4}-\d{2}-\d{2}\.json$/);
    expect(mime).toBe('application/json');
    expect(JSON.parse(contents)).toEqual({ exported_at: '2026-09-28T01:00:00Z', snags: [{ id: 's1' }] });
  });

  it('says why in words when the read is refused, and saves nothing', async () => {
    mock_getMyData.mockRejectedValueOnce(new Error('Sign in to download your data'));
    const r = await renderProfile();
    await press(pressableAround(r, 'Download my data'));

    expect(mock_saveFile).not.toHaveBeenCalled();
    expect(mock_showAlert).toHaveBeenCalledWith("Couldn't gather your data", 'Sign in to download your data');
    // Still on screen, still signing out: a failed copy is not a broken page.
    expect(r.getByText('Sign out')).toBeTruthy();
  });
});

describe('worth finishing', () => {
  // A photo with no words and no room: the weakest thing the list can hold.
  const bare = (over: Record<string, unknown> = {}) => ({
    id: 's1', reference: 'SNAG-0001', propertyId: 'prop', room: null, description: null,
    photoPaths: ['h/p.jpg'], status: 'open', parts: [], bought: [], linkedThings: [],
    createdAt: '2026-09-01T00:00:00Z', ...over,
  });

  const open = (r: ReturnType<typeof render>, label: string) =>
    r.root.findAll(
      (n: any) => typeof n.type !== 'string' && n.props?.accessibilityLabel === label
        && !!n.props?.onPress,
      { deep: true }
    )[0];

  it('draws nothing at all when there is nothing outstanding', async () => {
    mock_getSnags.mockResolvedValue([]);
    const r = await renderProfile();
    // A control at zero is a control dressed as a choice — the same rule as the
    // shopping pill and *Fit* in the photo viewer.
    expect(r.queryByText('1 thing worth finishing')).toBeNull();
    const text = r.getAllByType('Text').map((n) => n.children.join('')).join(' ');
    expect(text).not.toContain('worth finishing');
  });

  it('is one muted line, collapsed, until it is asked to open', async () => {
    mock_getSnags.mockResolvedValue([bare()]);
    const r = await renderProfile();
    r.getByText('1 thing worth finishing');
    // The detail is behind the line: somebody opening the You tab came to
    // change their name or sign out.
    expect(r.queryByText('A line about it, or the room it’s in, keeps the list readable in a fortnight.'))
      .toBeNull();
  });

  it('names the outstanding work and its payoff once opened', async () => {
    mock_getSnags.mockResolvedValue([bare()]);
    const r = await renderProfile();
    await TestRenderer.act(async () => open(r, '1 thing worth finishing').props.onPress());
    r.getByText('SNAG-0001 is a photo with no words');
    r.getByText('A line about it, or the room it’s in, keeps the list readable in a fortnight.');
  });

  it('shows no percentage, meter or total of everything', async () => {
    mock_getSnags.mockResolvedValue([bare(), bare({ id: 's2' })]);
    const r = await renderProfile();
    await TestRenderer.act(async () => open(r, '2 things worth finishing').props.onPress());
    const text = r.getAllByType('Text').map((n) => n.children.join('')).join(' ');
    expect(text).not.toContain('%');
    expect(text).not.toMatch(/\b\d+\s+of\s+\d+\b/);
    expect(text.toLowerCase()).not.toContain('complete');
  });

  it('never stops somebody signing out when the reads fail', async () => {
    // This screen is also the escape hatch from a broken session. A list of
    // optional tidying must not be what takes it down.
    mock_getSnags.mockRejectedValue(new Error('offline'));
    const r = await renderProfile();
    expect(r.getByText('Sign out')).toBeTruthy();
  });
});

describe('what belongs to the other apps', () => {
  it('asks for issues alone, and offers no renovation', async () => {
    await renderProfile();
    expect(mock_getSnags.mock.calls).toEqual([[{ kind: 'issue' }]]);
  });
});

describe('How Snag works', () => {
  it('opens the tour again, with no Try it', async () => {
    const r = await renderProfile();
    await TestRenderer.act(async () => { pressableAround(r, 'How Snag works').props.onPress(); });
    expect(r.queryByText('Say what it needs')).not.toBeNull();
    expect(r.queryByText('Log a job')).toBeNull();
  });
});

// A boat added from the house's own page read as part of the house. Every
// home, vehicle and boat is the account's, so they are listed and added here.
describe('what is on the account', () => {
  const both = () => {
    const h = (global as any).__household;
    h.households = [h.household, { id: 'boat', name: 'Sea Biscuit', createdAt: '' }];
    h.members = [...h.members, { householdId: 'h', profileId: 'al', displayName: 'Alyssa', role: 'member' }];
    h.properties = [
      { id: 'p1', householdId: 'h', name: '32 Le Roy', kind: 'home', suburb: 'Mt Eden', memberCount: 2 },
      { id: 'p2', householdId: 'boat', name: 'Sea Biscuit', kind: 'boat', memberCount: 1 },
    ];
  };

  it('lists each, and suggests inviting somebody to one with nobody else on it', async () => {
    both();
    const r = await renderProfile();
    expect(r.queryByText('2 people')).not.toBeNull();
    expect(r.queryByText('Just you · invite someone')).not.toBeNull();
    // A boat is wherever it is moored: no nag about its suburb.
    expect(r.queryByText('1 thing worth finishing')).toBeNull();

    await press(pressableAround(r, 'Sea Biscuit'));
    expect(mock_navigate).toHaveBeenCalledWith('Household', { householdId: 'boat' });
  });

  it('adds a vehicle as a household of its own, then hands it to setup', async () => {
    mock_createHousehold.mockResolvedValue({ id: 'ute', name: 'The ute', createdAt: '' });
    const r = await renderProfile();
    await press(pressableAround(r, 'Add a home, vehicle or boat'));
    await press(pressableAround(r, 'Vehicle'));
    const box = r.root.findAll((n: any) => n.props?.accessibilityLabel === 'Its name' && n.props?.onChangeText)[0];
    await TestRenderer.act(async () => box.props.onChangeText(' The ute '));
    await press(pressableAround(r, 'Add it'));

    expect(mock_createHousehold).toHaveBeenCalledWith('The ute', 'The ute', 'vehicle');
    const { setUpNewHome } = (global as any).__household;
    expect(setUpNewHome).toHaveBeenCalledWith('ute', 'vehicle');
    // Remembered first, so the app opens on it at the end of its setup.
    expect(mock_rememberHousehold.mock.invocationCallOrder[0])
      .toBeLessThan(setUpNewHome.mock.invocationCallOrder[0]);
  });

  it('says why when it cannot be made, keeps the name, and starts no setup', async () => {
    mock_createHousehold.mockRejectedValue(new Error('No connection'));
    const r = await renderProfile();
    await press(pressableAround(r, 'Add a home, vehicle or boat'));
    const box = () => r.root.findAll((n: any) => n.props?.accessibilityLabel === 'Its name' && n.props?.onChangeText)[0];
    await TestRenderer.act(async () => box().props.onChangeText('The bach'));
    await press(pressableAround(r, 'Add it'));

    expect(mock_showAlert).toHaveBeenCalledWith("Couldn't add that home", 'No connection');
    expect(box().props.value).toBe('The bach');
    expect((global as any).__household.setUpNewHome).not.toHaveBeenCalled();
  });

  it('shows an invitation to somebody who already has a home', async () => {
    mock_getMyInvitations.mockResolvedValue([
      { id: 'i', householdId: 'boat', householdName: 'Sea Biscuit', propertyNames: ['Sea Biscuit'], invitedByName: 'Alyssa' },
    ]);
    const r = await renderProfile();
    expect(r.queryByText('Join Sea Biscuit?')).not.toBeNull();
    expect(r.queryByText('Alyssa invited you')).not.toBeNull();
  });
});
