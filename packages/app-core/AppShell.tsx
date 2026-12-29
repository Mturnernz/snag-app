import 'react-native-url-polyfill/auto';
import React, { useEffect, useRef, useState } from 'react';
import { View, ActivityIndicator, StyleSheet } from 'react-native';
import { Text } from './components/Text';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { NavigationContainer, type LinkingOptions } from '@react-navigation/native';
import { Session } from '@supabase/supabase-js';

import { supabase, getMyProfile, getMyHouseholds, getMembers } from './lib/supabase';
import { SchemaNotExposedError } from '@snag/supabase-queries';
import { createAuthEventQueue, planAuthEvent } from './lib/authEvents';
import { resetWebPathIfStale } from './lib/webLocation';
import { clearJoinToken, readJoinToken } from './lib/joinLink';
import { chooseGate } from './lib/gates';
import { nameFromIdentity } from './lib/googleSignIn';
import { pendingSteps } from './setup/steps';
import { Colors } from './constants/theme';
import { Household, PlaceKind, Profile } from './types';
import WelcomeFlow from './setup/WelcomeFlow';
import SetupFlow from './setup/SetupFlow';
import JoinScreen from './screens/JoinScreen';
import { ToastProvider } from './hooks/useToast';
import { HouseholdProvider } from './hooks/useHousehold';
import { FirstCaptureProvider, type FirstAction } from './hooks/useFirstCapture';
import AppErrorBoundary from './components/AppErrorBoundary';
import AppColumn from './components/AppColumn';
import { initMonitoring } from './lib/monitoring';

// Before the first render, so an error during it is reported. A no-op off the
// web build, and on it until EXPO_PUBLIC_SENTRY_DSN is set. See
// src/lib/monitoring.web.ts.
initMonitoring();

/**
 * Three gates, not six.
 *
 * The retired product had to work out which of several organisations you were
 * acting in, whether it was still active, whether you'd seen onboarding, and
 * whether you'd arrived by QR code as an anonymous reporter. A household has
 * none of those questions: you are signed in or you aren't, and you are in a
 * household or you aren't. Which of your households is showing is not a gate
 * either — a home is a household, and the place picker inside the app switches
 * between them (`useHousehold`).
 *
 * A join code is **not** a fourth gate, though it reads like one. It is a
 * question asked of somebody who arrived holding one, and only while they are
 * holding it: no token in the URL, no branch. It sits here rather than on a
 * route because the normal case is somebody who has just scanned a QR, signed
 * up, and has no household yet — so there is no navigator to route them
 * through. `/join/<token>` is deliberately unmapped in linking.ts for the same
 * reason. See src/lib/joinLink.ts.
 */
/**
 * The root, inside the one boundary that keeps a render error from becoming a
 * blank page. See src/components/AppErrorBoundary.tsx.
 */
interface Props {
  /** The app's own tabs and stack. Everything before it is the same in every app. */
  Navigator: React.ComponentType;
  linking: LinkingOptions<any>;
}

export default function AppShell({ Navigator, linking }: Props) {
  return (
    <AppErrorBoundary>
      <AppColumn>
        <AppGates Navigator={Navigator} linking={linking} />
      </AppColumn>
    </AppErrorBoundary>
  );
}

function AppGates({ Navigator, linking }: Props) {
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  // Every household this person is in, the one they joined last first. Setup
  // only ever deals with the first; the app switches between them by place.
  const [households, setHouseholds] = useState<Household[]>([]);
  const household = households[0] ?? null;
  const [loading, setLoading] = useState(true);
  // A configuration failure, not a data one — see loadAccount.
  const [fatal, setFatal] = useState<string | null>(null);
  // People in the household, for the one setup step that depends on it (only
  // somebody alone is asked to bring somebody in). Read only while that step
  // could still be asked — see loadAccount.
  const [memberCount, setMemberCount] = useState(0);
  // Setup finished in this session. The steps it showed are recorded as seen
  // as they are left, but that write is never awaited, so the gate must not
  // wait on it either: a write that failed would otherwise put the whole run
  // back on screen. They are asked again on the next launch instead.
  const [setupDone, setSetupDone] = useState(false);
  // A setup run is on screen and has not finished. It keeps the screen until it
  // calls onFinish: making a house can leave nothing pending, and letting the
  // app in on that re-read is how a new house came out with no rooms step and
  // landed on the Household screen. See gates.ts.
  const [setupRunning, setSetupRunning] = useState(false);
  // A home just made with *Add another home*, waiting for its own setup run —
  // the rooms, the invite, *You're all set* — as a house made in setup gets.
  // Only once the account re-read holds it, so the run is never handed the
  // wrong house in between.
  const [newHomeId, setNewHomeId] = useState<string | null>(null);
  const [newHomeKind, setNewHomeKind] = useState<PlaceKind | undefined>();
  const newHome = newHomeId ? households.find((h) => h.id === newHomeId) ?? null : null;
  // The photograph from setup's *Snap your first job*, for the list to file.
  const [firstPhoto, setFirstPhoto] = useState<string | null>(null);
  /** What the tour's *Try it* asked the app to open, held until the screen that does it takes it. */
  const [firstAction, setFirstAction] = useState<FirstAction | null>(null);

  // Anything touching Supabase from the auth callback goes through here.
  const queueAuthWork = useRef(createAuthEventQueue()).current;

  // Who the last auth event was about. A ref, not state: the subscription below
  // is set up once with `[]` deps, so it closes over the first render's values
  // and can never read `session`.
  const userIdRef = useRef<string | null>(null);

  // A `/join/<token>` code in the address bar. Read once on mount, because
  // resetWebPathIfStale preserves it across the sign-in round trip and the
  // question has to survive that trip too — signing up IS the journey for
  // somebody who just scanned a QR.
  const [joinToken, setJoinToken] = useState<string | null>(() => readJoinToken());

  async function loadAccount() {
    try {
      const [nextProfile, nextHouseholds] = await Promise.all([
        getMyProfile(),
        getMyHouseholds(),
      ]);
      const nextHousehold = nextHouseholds[0] ?? null;
      // Only somebody who has not been shown the invite step needs a head
      // count, so a year-old account does not pay a read on every launch for
      // a question it answered long ago. A failed count reads as "not alone":
      // asking the second person to invite the first is the worse mistake.
      let count = 0;
      if (nextHousehold && !nextProfile?.setupSeen.includes('invite')) {
        count = await getMembers(nextHousehold.id).then((m) => m.length).catch(() => 2);
      }
      setProfile(nextProfile);
      setHouseholds(nextHouseholds);
      setMemberCount(count);
      setFatal(null);
    } catch (err) {
      console.error('Failed to load account:', err);
      // Everything else can retry on the next pull-to-refresh. This one can't:
      // if the `home` schema isn't exposed, no call will ever succeed, and the
      // app would otherwise render as a working account with nothing in it.
      if (err instanceof SchemaNotExposedError) setFatal(err.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session);
      // Claim the user here too, so the INITIAL_SESSION that follows is
      // recognised as the same person and doesn't load the account twice.
      userIdRef.current = data.session?.user.id ?? null;
      if (data.session) queueAuthWork(loadAccount);
      else setLoading(false);
    });

    // This callback MUST stay synchronous. auth-js runs it inside its own lock
    // and awaits it, so awaiting any Supabase call here deadlocks the client
    // for the life of the page: no request is ever issued again, nothing
    // rejects, nothing is logged, and the per-request deadlines never fire
    // because it never reaches fetch. A hidden tab becoming visible is enough
    // to trigger it. Set state here; put anything touching Supabase through
    // the queue. See src/lib/authEvents.ts.
    const { data: sub } = supabase.auth.onAuthStateChange((event, nextSession) => {
      const nextUserId = nextSession?.user.id ?? null;
      const plan = planAuthEvent(event, userIdRef.current, nextUserId);
      userIdRef.current = nextUserId;

      if (plan.resetPath) resetWebPathIfStale();

      if (plan.clearAccount) {
        setSession(null);
        setProfile(null);
        setHouseholds([]);
        setMemberCount(0);
        setSetupDone(false);
        setSetupRunning(false);
        setNewHomeId(null);
        setFirstPhoto(null);
        setLoading(false);
        return;
      }

      // The session we already hold, announced again — a tab coming back from
      // the camera, a token refresh. Reloading here would unmount the navigator
      // and every open sheet with it, which is how a photo taken on step three
      // of the walkthrough became a trip back to the list with nothing saved.
      // See planAuthEvent.
      if (!plan.reloadAccount) return;

      setSession(nextSession);
      setLoading(true);
      queueAuthWork(loadAccount);
    });

    return () => sub.subscription.unsubscribe();
  }, []);

  // One decision, made in one place and asserted in gates.test.ts. The order
  // used to live in the ladder below, where nothing could see it — which is how
  // the join branch shipped behind the Setup branch and behind a profile that a
  // brand-new scanner does not have.
  // A setup step nobody has shown this person yet — including one added after
  // they set up, which is how a new question reaches existing accounts. The
  // same function the flow walks, so the gate and the flow cannot disagree
  // about whether there is anything to ask.
  const hasPendingSteps =
    !setupDone &&
    pendingSteps({ profile, household, memberCount }, new Set(profile?.setupSeen ?? [])).length > 0;

  const gate = chooseGate({
    loading,
    fatal: !!fatal,
    signedIn: !!session,
    hasJoinToken: !!joinToken,
    hasProfile: !!profile,
    hasHousehold: !!household,
    hasPendingSteps,
    setupRunning,
    homeAdded: !!newHome,
  });

  if (gate === 'loading') {
    return (
      <View style={styles.loading}>
        <ActivityIndicator size="large" color={Colors.primary} />
      </View>
    );
  }

  if (gate === 'fatal') {
    return (
      <SafeAreaProvider>
        <StatusBar style="dark" />
        <View style={styles.fatal}>
          <Text style={styles.fatalTitle}>Can't reach your data</Text>
          <Text style={styles.fatalBody}>{fatal}</Text>
        </View>
      </SafeAreaProvider>
    );
  }

  if (gate === 'auth') {
    return (
      <SafeAreaProvider>
        <StatusBar style="dark" />
        {/* A scanner arrives here first, with no account: the code opens the
            email path on Create account and rides through the confirmation
            link, and through Google's round trip too. */}
        <ToastProvider>
          <WelcomeFlow joinToken={joinToken} />
        </ToastProvider>
      </SafeAreaProvider>
    );
  }

  // Holding a code. **Signed in is enough — a profile is NOT required**, and
  // that distinction is the whole bug this branch once had.
  //
  // It read `joinToken && profile`, on the assumption that somebody who scanned
  // before signing up would pass through Setup and come back. They don't. A
  // brand-new scanner has no profile, so this was skipped, and Setup's first
  // offer is *Create it* with nothing on the screen mentioning the code they
  // just scanned. Alyssa scanned 32 Le Roy's code, was shown Setup, and created
  // a second household also called 32 Le Roy — alone in it, while the real one
  // sat two taps away. That is the exact journey this feature exists for, and
  // it was the one path that didn't work.
  //
  // So the gate comes BEFORE the Setup gate and asks for the name itself. A
  // scanner should never see "Set up your house": they are not setting one up.
  if (gate === 'join' && joinToken) {
    return (
      <SafeAreaProvider>
        <StatusBar style="dark" />
        <ToastProvider>
          <JoinScreen
            token={joinToken}
            profile={profile}
            onJoined={loadAccount}
            onDismiss={() => {
              clearJoinToken();
              setJoinToken(null);
            }}
          />
        </ToastProvider>
      </SafeAreaProvider>
    );
  }

  // Signed in, but not yet in a household — a brand new account, or the second
  // person waiting to be invited by the first — or somebody with a setup step
  // they have not been shown. One flow for all three, kept mounted across the
  // account re-reads its own writes cause, so making the house half way
  // through carries on to the rooms rather than starting again.
  // `gate === 'app'` already means profile and household are present — this
  // narrows it for the compiler, which cannot read chooseGate, and it is the
  // same condition rather than a second opinion about it.
  if (gate === 'setup' || !profile || !household) {
    return (
      <SafeAreaProvider>
        <StatusBar style="dark" />
        <ToastProvider>
          <SetupFlow
            profile={profile}
            household={newHome ?? household}
            // A home made a moment ago has one person in it: whoever made it.
            memberCount={newHome ? 1 : memberCount}
            newHouse={!!newHome}
            placeKind={newHome ? newHomeKind : undefined}
            suggestedName={nameFromIdentity(session?.user.user_metadata)}
            onReady={loadAccount}
            onStart={() => setSetupRunning(true)}
            onJoinToken={setJoinToken}
            onFinish={(photo, action) => {
              // Setup ends on the list. The address bar can still hold the
              // screen the run began from (a household deleted from
              // /household), and the navigator about to mount would open
              // there — past the list, which is what files the first photo.
              resetWebPathIfStale();
              setFirstPhoto(photo);
              setFirstAction(action ?? null);
              setSetupDone(true);
              setSetupRunning(false);
              setNewHomeId(null);
              loadAccount();
            }}
          />
        </ToastProvider>
      </SafeAreaProvider>
    );
  }

  return (
    <SafeAreaProvider>
      <StatusBar style="dark" />
      <HouseholdProvider
        households={households}
        profile={profile}
        onReload={loadAccount}
        onHomeAdded={async (id, kind) => {
          setNewHomeId(id);
          setNewHomeKind(kind);
          await loadAccount();
        }}
      >
        <ToastProvider>
          <FirstCaptureProvider uri={firstPhoto} action={firstAction}>
            <NavigationContainer linking={linking}>
              <Navigator />
            </NavigationContainer>
          </FirstCaptureProvider>
        </ToastProvider>
      </HouseholdProvider>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  loading: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: Colors.background,
  },
  fatal: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
    gap: 12,
    backgroundColor: Colors.background,
  },
  fatalTitle: { fontSize: 22, fontWeight: '700', color: Colors.textPrimary },
  fatalBody: {
    fontSize: 15,
    color: Colors.textSecondary,
    textAlign: 'center',
    lineHeight: 22,
  },
});
