import React, { useCallback, useEffect, useState } from 'react';
import { View, ScrollView, Pressable, StyleSheet } from 'react-native';
import { Text, TextInput } from '../components/Text';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useEdgeInsets } from '../hooks/useEdgeInsets';

import AddPlaceSheet from '../components/AddPlaceSheet';
import Card from '../components/Card';
import { AddRow, Group, Row, SectionTitle } from '../components/Grouped';
import Button from '../components/Button';
import Avatar from '../components/Avatar';
import Icon from '../components/Icon';
import ConfirmDialog from '../components/ConfirmDialog';
import InstallCard from '../components/InstallCard';
import Sheet from '../components/Sheet';
import { SCHEMES } from '../constants/schemes';
import TourCards from '../components/TourCards';
import SchemePicker from '../components/SchemePicker';
import ChangePasswordSheet from '../components/ChangePasswordSheet';
import { activeSchemeId, chooseScheme } from '../lib/colourScheme';
import type { SchemeId } from '../constants/schemes';
import { useDockClearance } from '../navigation/Dock';
import { Colors, Radius, Spacing, Typography, MIN_TOUCH_TARGET, ROW_INSET } from '../constants/theme';
import { useHousehold } from '../hooks/useHousehold';
import { useToast } from '../hooks/useToast';
import {
  deleteMyAccount, deleteStoredFiles, getMyAccountDeletions, getMyData,
  getMyInvitations, getMyOrphanFilePaths,
  signOut, upsertProfile,
} from '../lib/supabase';
import { describePlaces, exportDateStamp, type LooseEnd } from '@snag/supabase-queries';
import { saveFile } from '../lib/download';
import { showAlert } from '../lib/alert';
import { placeIcon } from '../lib/placeIcon';
import { openUrl } from '../lib/openUrl';
import { PORTAL_URL } from '../lib/appUrl';
import { appConfig } from '../config';
import { AccountDeletion, InvitationToMe, RootStackParamList } from '../types';

type Nav = NativeStackNavigationProp<RootStackParamList>;

/**
 * How many loose ends are ever drawn at once.
 *
 * Five is a sitting's worth. The count above the list stays honest about the
 * total, but a scrolling wall of them is precisely the completeness meter this
 * whole section is built not to become.
 */
const LOOSE_END_LIMIT = 5;

interface Props {
  /**
   * What this app knows is half-finished. Each app names only what it can open,
   * so the list is asked for here rather than read by the shared screen. Absent
   * is an app with nothing to say.
   */
  loadEnds?: () => Promise<LooseEnd[]>;
  /** Opens one of them. A place with no town is this screen's own. */
  onOpenEnd?: (end: LooseEnd) => void;
  /** A page with a header of its own rather than a tab, so it pads no status bar. */
  pushed?: boolean;
}

export default function AccountScreen({ loadEnds: readEnds, onOpenEnd, pushed = false }: Props) {
  const navigation = useNavigation<Nav>();
  const insets = useEdgeInsets();
  const {
    profile, household, households, members, properties, reloadAccount, setUpNewHome,
  } = useHousehold();
  const { showToast } = useToast();

  const [name, setName] = useState(profile.displayName);
  const [nameOpen, setNameOpen] = useState(false);
  const [addOpen, setAddOpen] = useState(false);
  /** Homes, vehicles and boats somebody has asked this account into. */
  const [invitations, setInvitations] = useState<InvitationToMe[]>([]);
  const [schemeOpen, setSchemeOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [ends, setEnds] = useState<LooseEnd[]>([]);
  const [endsOpen, setEndsOpen] = useState(false);
  const [gathering, setGathering] = useState(false);
  /** *How Snag works*: the setup tour, again, in a sheet. */
  const [tourOpen, setTourOpen] = useState(false);
  const [tourIndex, setTourIndex] = useState(0);
  const [passwordOpen, setPasswordOpen] = useState(false);
  /** The scheme this device draws; chosen ones wait for the next open on a phone. */
  const [scheme, setScheme] = useState<SchemeId>(activeSchemeId());
  const clearance = useDockClearance();

  /**
   * A colour scheme, for this device. The web build reloads to draw it — every
   * stylesheet reads its colours once, when it loads — and a phone draws it
   * the next time the app opens, which the toast says rather than pretending.
   */
  async function pickScheme(id: SchemeId) {
    setScheme(id);
    const how = await chooseScheme(id);
    if (how === 'next-open') showToast('The new colours show next time the app opens');
  }

  /**
   * What the app knows is half-finished and can name the next move for.
   *
   * **Never fatal.** A list of optional tidying must never be the thing that
   * stops somebody signing out — this screen is also the escape hatch from a
   * broken session.
   */
  const loadEnds = useCallback(async () => {
    try {
      setEnds(readEnds ? await readEnds() : []);
    } catch {
      setEnds([]);
    }
  }, [readEnds]);

  useFocusEffect(useCallback(() => { loadEnds(); }, [loadEnds]));

  // Never fatal, for the loose ends' reason: this is also where people sign out.
  useFocusEffect(useCallback(() => {
    getMyInvitations().then(setInvitations).catch(() => setInvitations([]));
  }, []));

  const [confirmDelete, setConfirmDelete] = useState(false);
  /** What deleting would actually delete, read when Delete is pressed. Null when it couldn't be read. */
  const [deletes, setDeletes] = useState<AccountDeletion[] | null>(null);

  /**
   * Asks the server what would go before asking the person. A household goes
   * only if this account owns it and nobody else is in it (20261004100000), and
   * the confirmation names it rather than warning in general.
   */
  async function askDeleteAccount() {
    try {
      setDeletes(await getMyAccountDeletions());
    } catch (err) {
      console.error('Failed to read what deleting would delete:', err);
      setDeletes(null);
    }
    setConfirmDelete(true);
  }

  const dirty = name.trim() !== profile.displayName && name.trim().length > 0;

  async function handleSave() {
    setSaving(true);
    try {
      await upsertProfile(name.trim());
      await reloadAccount();
      showToast('Saved');
    } catch (err: any) {
      showAlert("Couldn't save that", err?.message ?? 'Please try again.');
    } finally {
      setSaving(false);
    }
  }

  /**
   * Everything Snag holds that this account can see, as one JSON file.
   *
   * One read, one file. The server decides what is in it (RLS, as the
   * caller), so nothing here filters. It is a single JSON document rather
   * than a zip, because a zip would be a dependency for a button pressed once
   * a year. A refusal is a sentence rather than a thrown screen, because this
   * is also the screen people sign out from.
   */
  async function handleDownloadData() {
    if (gathering) return;
    setGathering(true);
    try {
      const data = await getMyData();
      const fileName = `snag-data-${exportDateStamp()}.json`;
      const saved = await saveFile(fileName, JSON.stringify(data, null, 2), 'application/json');
      showToast(saved.path ? `Saved to ${saved.path}` : 'Your data is downloading');
    } catch (err: any) {
      showAlert("Couldn't gather your data", err?.message ?? 'Please try again.');
    } finally {
      setGathering(false);
    }
  }

  async function handleDeleteAccount() {
    setConfirmDelete(false);
    try {
      // Files first. The storage delete policy asks whether you are a member of
      // the household a file's folder names, so an account that has just deleted
      // itself can no longer clear up after itself — and deleteStoredFiles never
      // throws, so every refusal would pass in silence. Same rule as deleting a
      // household, for the same reason. See 20260914161000.
      await deleteStoredFiles(await getMyOrphanFilePaths());
      await deleteMyAccount();
      // The session now belongs to an account that doesn't exist. signOut is
      // bounded and falls back to dropping the stored session, so it gets out
      // even though nothing it asks the server can succeed.
      await signOut();
    } catch (err: any) {
      showAlert("Couldn't delete your account", err?.message ?? 'Please try again.');
    }
  }

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={[
        styles.content,
        { paddingTop: pushed ? Spacing.lg : insets.top + Spacing.md, paddingBottom: Math.max(clearance, Spacing.xxxl) + Spacing.lg },
      ]}
      keyboardShouldPersistTaps="handled"
    >
      <View style={styles.header}>
        {PLAIN ? null : <Avatar name={profile.displayName} size={64} ring />}
        <Text style={styles.name}>{profile.displayName}</Text>
        {/* The name was said twice: this heading, and a box under it always
            open on the same word. The pencil opens the box (November 2026). */}
        <Pressable
          onPress={() => setNameOpen((open) => !open)}
          style={styles.nameEdit}
          accessibilityRole="button"
          accessibilityLabel="Change your name"
          accessibilityState={{ expanded: nameOpen }}
        >
          <Icon name="create-outline" size={PLAIN ? 24 : 'sm'} color={PLAIN ? Colors.textPrimary : Colors.textMuted} />
        </Pressable>
      </View>

      {nameOpen ? (
      <Card elevation={PLAIN ? undefined : 'md'} style={styles.section}>
        <Text style={styles.sectionTitle}>Your name</Text>
        <TextInput
          autoFocus
          style={styles.input}
          value={name}
          onChangeText={setName}
          maxLength={80}
          autoCapitalize="words"
        />
        {dirty ? (
          <Button label="Save" onPress={handleSave} loading={saving} fullWidth />
        ) : null}
      </Card>
      ) : null}

      {/* ── Worth finishing ───────────────────────────────────────────
          **Quiet, and absent at zero.** One muted line that expands, sitting
          below the name card rather than above it, in no colour and on no
          elevated surface — everything else on this screen is a white card, and
          this deliberately is not one.

          The rule it is built against is the House tab's, one screen further
          on: *a global completeness meter is the shaming number that gets an
          app closed and not reopened.* So there is no percentage, no progress
          bar and no denominator of everything — only a count of concrete things
          somebody could do, the same shape as the shopping pill's "2 things to
          get". Each entry has to be a fact from a column, have one obvious next
          action, and have a payoff nameable in a sentence; anything that fails
          one of those is left out, which is why the list is short and usually
          empty.

          Collapsed by default, because the person opening the You tab came to
          change their name or sign out. */}
      {ends.length > 0 ? (
        <View style={styles.ends}>
          <Pressable
            onPress={() => setEndsOpen((open) => !open)}
            style={styles.endsHead}
            accessibilityRole="button"
            accessibilityState={{ expanded: endsOpen }}
            accessibilityLabel={
              ends.length === 1 ? '1 thing worth finishing' : `${ends.length} things worth finishing`
            }
          >
            <Text style={styles.endsTitle}>
              {ends.length === 1 ? '1 thing worth finishing' : `${ends.length} things worth finishing`}
            </Text>
            <Icon
              name={endsOpen ? 'chevron-up' : 'chevron-down'}
              size="sm"
              color={Colors.textMuted}
            />
          </Pressable>

          {endsOpen ? (
            <View style={styles.endsList}>
              {/* Capped, and the cap is the point: a wall of them would be the
                  meter this is built not to be. The count above stays honest;
                  the line below says why the rest are not drawn. */}
              {ends.slice(0, LOOSE_END_LIMIT).map((end, i) => (
                <Pressable
                  key={`${end.kind}-${end.projectId ?? end.snagId ?? i}`}
                  onPress={() => {
                    if (end.projectId || end.snagId) onOpenEnd?.(end);
                    else navigation.navigate('Household', { householdId: end.householdId });
                  }}
                  style={styles.end}
                  accessibilityRole="button"
                  accessibilityLabel={end.title}
                >
                  <View style={styles.endBody}>
                    <Text style={styles.endTitle}>{end.title}</Text>
                    <Text style={styles.endDetail}>{end.detail}</Text>
                  </View>
                  <Icon name="chevron-forward" size="sm" color={Colors.textMuted} />
                </Pressable>
              ))}
              {ends.length > LOOSE_END_LIMIT ? (
                <Text style={styles.endsMore}>More once these are done.</Text>
              ) : null}
            </View>
          ) : null}
        </View>
      ) : null}

      {/* ── What is on this account ──
          Every home, vehicle and boat, each a household of its own, and adding
          another. It is here rather than on a home's own page because it is the
          account's: added there, a boat read as part of the house. One with
          nobody else on it says so and where to change that. */}
      <View style={styles.account}>
        <SectionTitle title={PLAIN ? 'Homes and vehicles' : 'On your account'} />
        <Group>
          {invitations.map((one) => (
            <Row
              key={one.id}
              leading={<Icon name="mail-outline" size="md" color={Colors.primary} />}
              title={`Join ${describePlaces(one.propertyNames ?? [], one.householdName)}?`}
              subtitle={`${one.invitedByName} invited you`}
              onPress={() => navigation.navigate('Household')}
            />
          ))}
          {(households ?? [household]).map((one) => {
            const place = properties.find((p) => p.householdId === one.id);
            const people = one.id === household.id ? members.length : place?.memberCount ?? 0;
            return (
              <Row
                key={one.id}
                leading={<Icon name={placeIcon(place?.kind)} size="md" color={Colors.primary} />}
                title={place?.name ?? one.name}
                subtitle={people === 1 ? (PLAIN ? 'Just you, invite someone' : 'Just you · invite someone') : people > 1 ? `${people} people` : null}
                onPress={() => navigation.navigate('Household', { householdId: one.id })}
              />
            );
          })}
          <AddRow label="Add a home, vehicle or boat" onPress={() => setAddOpen(true)} />
        </Group>
      </View>
      <AddPlaceSheet visible={addOpen} onClose={() => setAddOpen(false)} onAdded={setUpNewHome} />

      {PLAIN ? <View style={styles.rule}><SectionTitle title="Help and security" /></View> : null}
      {/* The tour from setup, for anybody who skipped it or wants it again.
          No *Try it* here: every one of its doors is a tab away already. */}
      <Pressable
        onPress={() => { setTourIndex(0); setTourOpen(true); }}
        accessibilityRole="button"
        accessibilityLabel={`How ${appConfig().name} works`}
      >
        <Card elevation={PLAIN ? undefined : 'md'} style={styles.linkRow}>
          <Icon name="help-circle-outline" size="md" color={Colors.primary} />
          <View style={styles.linkBody}>
            <Text style={styles.linkTitle}>How {appConfig().name} works</Text>
            <Text style={styles.linkHint}>{appConfig().tour.hint}</Text>
          </View>
          <Icon name="chevron-forward" size="md" color={Colors.textMuted} />
        </Card>
      </Pressable>
      <Sheet
        visible={tourOpen}
        title={`How ${appConfig().name} works`}
        onClose={() => setTourOpen(false)}
        closeLabel="Done"
      >
        <TourCards index={tourIndex} onIndex={setTourIndex} />
      </Sheet>

      {/* ── Colour ──
          Per device, like the list's folds: it is about one person's screen,
          not the house. Six schemes, each measured to the same contrast floors
          as fern (constants/schemes.ts). */}
      {appConfig().look ? null : (<>
      {/* One row saying which, opening the six: the picker was the largest
          block on a page somebody opens to sign out or change a password. */}
      <Pressable
        onPress={() => setSchemeOpen(true)}
        accessibilityRole="button"
        accessibilityLabel={`Colour scheme: ${SCHEMES[scheme].label}`}
      >
        <Card elevation={PLAIN ? undefined : 'md'} style={styles.linkRow}>
          <View style={[styles.swatch, { backgroundColor: SCHEMES[scheme].primary }]} />
          <View style={styles.linkBody}>
            <Text style={styles.linkTitle}>Colour</Text>
            <Text style={styles.linkHint}>{SCHEMES[scheme].label}</Text>
          </View>
          <Icon name="chevron-forward" size="md" color={Colors.textMuted} />
        </Card>
      </Pressable>
      <Sheet visible={schemeOpen} title="Colour scheme" onClose={() => setSchemeOpen(false)}>
        <SchemePicker current={scheme} onChoose={pickScheme} />
      </Sheet>
      </>)}

      {/* Changing the password without asking for an email: the reset link on
          the website was the only way, for something you already know. */}
      <Pressable
        onPress={() => setPasswordOpen(true)}
        accessibilityRole="button"
        accessibilityLabel="Change password"
      >
        <Card elevation={PLAIN ? undefined : 'md'} style={styles.linkRow}>
          <Icon name="key-outline" size="md" color={Colors.primary} />
          <View style={styles.linkBody}>
            <Text style={styles.linkTitle}>Change password</Text>
            <Text style={styles.linkHint}>For signing in with your email</Text>
          </View>
          <Icon name="chevron-forward" size="md" color={Colors.textMuted} />
        </Card>
      </Pressable>
      <ChangePasswordSheet
        visible={passwordOpen}
        onClose={() => setPasswordOpen(false)}
        onChanged={() => showToast('Password changed')}
      />

      {/* No Projects switch here for v1. The tab is off by default, and on only
          for the accounts it was turned on for in SQL
          (20260929214206_projects_are_off_for_v1). A switch that offered it to
          everybody would be offering a renovation tab the launch does not
          include. `profiles.projects_enabled` still decides the tab. */}

      {/* The list's card asks once; this stays for as long as Snag is open
          in a browser tab, for somebody who closed the card and wants it
          back. Absent everywhere else. */}
      <InstallCard variant="row" />

      <Button
        label="Sign out"
        variant="outline"
        onPress={async () => {
          const { forced } = await signOut();
          if (forced) showToast('Signed out');
        }}
        fullWidth
        style={styles.signOut}
      />

      {/* A copy of what is kept, which the Privacy Act says a person may ask
          for. Quiet, beside the account's other rare doors. */}
      <Button
        label="Download my data"
        variant="ghost"
        onPress={handleDownloadData}
        loading={gathering}
        fullWidth
      />

      {/* Signing out is the everyday door and deleting is the other one, so it
          sits below, quieter, and asks for the name to be typed — the same gate
          deleting a place uses, for the same reason: this one takes other
          people's work with it if you are the only one in the house. */}
      {/* Clay, where it was the action colour: it read exactly like *Download
          my data* above it. What goes with the account is said by the
          confirmation, which names it, rather than in a paragraph here. */}
      <Button
        label="Delete my account"
        variant="dangerGhost"
        onPress={askDeleteAccount}
        fullWidth
      />

      {/* The statement Create account links to, reachable again once signed
          in — the right to see and correct what is kept is not only for the
          moment of signing up. */}
      <View style={styles.legalLinks}>
        <Pressable
          onPress={() => openUrl(`${PORTAL_URL}/privacy`)}
          style={styles.privacyLink}
          accessibilityRole="link"
        >
          <Text style={styles.privacyText}>Privacy statement</Text>
        </Pressable>
        <Pressable
          onPress={() => openUrl(`${PORTAL_URL}/terms`)}
          style={styles.privacyLink}
          accessibilityRole="link"
        >
          <Text style={styles.privacyText}>Terms</Text>
        </Pressable>
      </View>

      <ConfirmDialog
        visible={confirmDelete}
        title="Delete your account?"
        message={describeAccountDeletion(deletes)}
        confirmLabel="Delete"
        confirmText={profile.displayName}
        destructive
        onConfirm={handleDeleteAccount}
        onCancel={() => setConfirmDelete(false)}
      />
    </ScrollView>
  );
}

/**
 * The confirmation's words: what would actually be deleted, by name. Unread
 * (null) says the rule rather than guessing at the answer.
 */
export function describeAccountDeletion(deletes: AccountDeletion[] | null): string {
  const end = 'This cannot be undone.';
  if (deletes === null) {
    return "You'll be signed out for good. A household you made and nobody else is in is deleted " +
      `with every job, item, project and photo in it. That is your account in every Snag app, not only this one. Everything you share stays. ${end}`;
  }
  if (deletes.length === 0) {
    return "You'll be signed out for good. Nothing is deleted with you: you leave each household, " +
      `and a place you own that somebody else is on is handed to them. That is your account in every Snag app, not only this one. ${end}`;
  }
  const named = deletes.map((d) => {
    const places = d.propertyNames.filter((n) => n !== d.householdName);
    return places.length > 0 ? `${d.householdName} (${describePlaces(places, '')})` : d.householdName;
  });
  return `You'll be signed out for good, and ${describePlaces(named, '')} — nobody else is in ` +
    `${deletes.length === 1 ? 'it' : 'them'} — ${deletes.length === 1 ? 'is' : 'are'} deleted with ` +
    `every job, item, project and photo. That is your account in every Snag app, not only this one. Everything you share stays. ${end}`;
}

/**
 * An app with a look of its own (Snag Home) has a white page and no cards, so
 * this page is a name, headings and lines there. Null of this moves in the others.
 */
const PLAIN = ROW_INSET === 0;

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  content: { padding: PLAIN ? 20 : Spacing.lg, gap: PLAIN ? 6 : Spacing.lg, paddingBottom: Spacing.xxxl },
  header: PLAIN
    ? { minHeight: MIN_TOUCH_TARGET, justifyContent: 'center', paddingRight: 56 }
    : { alignItems: 'center', gap: Spacing.sm, marginBottom: Spacing.sm },
  name: {
    fontSize: PLAIN ? 30 : Typography.xl,
    fontWeight: Typography.bold,
    color: Colors.textPrimary,
    ...(PLAIN ? { lineHeight: 35, letterSpacing: -0.6 } : null),
  },
  rule: { borderTopWidth: 1, borderTopColor: Colors.hairline, marginTop: 14, paddingTop: 20 },
  section: { gap: Spacing.sm, ...(PLAIN ? { padding: 0 } : null) },
  account: PLAIN
    ? { gap: Spacing.sm, borderTopWidth: 1, borderTopColor: Colors.hairline, marginTop: 14, paddingTop: 20 }
    : { gap: Spacing.sm },
  sectionTitle: {
    fontSize: Typography.sm,
    fontWeight: Typography.semibold,
    color: Colors.textSecondary,
  },
  // The app's one field: a sunken well, no border (November 2026). It was a
  // bordered box here and a well elsewhere.
  input: {
    backgroundColor: Colors.well,
    borderRadius: Radius.input,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.md,
    fontSize: Typography.base,
    color: Colors.textPrimary,
    minHeight: MIN_TOUCH_TARGET,
  },
  linkRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md, ...(PLAIN ? { padding: 0, minHeight: 64 } : null) },
  linkBody: { flex: 1 },
  linkTitle: {
    fontSize: PLAIN ? 16 : Typography.base,
    fontWeight: Typography.semibold,
    color: Colors.textPrimary,
  },
  linkHint: { fontSize: PLAIN ? 14 : Typography.sm, color: Colors.textMuted },
  // The app's one chip: a sunken well when off, solid fern when on, no border
  // either way. Never `primaryLight` — that is the tint behind fern *text*, and
  // using it for one rail and solid fern for another made two controls doing
  // the same job look like two different controls.
  signOut: { marginTop: PLAIN ? 20 : Spacing.md },
  nameEdit: {
    position: 'absolute',
    right: 0,
    top: 0,
    width: MIN_TOUCH_TARGET,
    height: MIN_TOUCH_TARGET,
    alignItems: 'center',
    justifyContent: 'center',
  },
  swatch: { width: 24, height: 24, borderRadius: Radius.pill },
  // No card, no elevation, no hue. Everything else on this screen is a white
  // card on the plaster ground; this is deliberately quieter than all of it.
  ends: { marginBottom: Spacing.md },
  endsHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: MIN_TOUCH_TARGET,
    paddingHorizontal: Spacing.xs,
  },
  endsTitle: { fontSize: Typography.sm, color: Colors.textMuted },
  endsList: { paddingHorizontal: Spacing.xs },
  end: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    paddingVertical: Spacing.sm,
    borderTopWidth: 1,
    borderTopColor: Colors.border,
    minHeight: MIN_TOUCH_TARGET,
  },
  endBody: { flex: 1, minWidth: 0 },
  endTitle: { fontSize: Typography.sm, color: Colors.textPrimary },
  endDetail: { fontSize: Typography.xs, color: Colors.textMuted, marginTop: 1 },
  endsMore: {
    fontSize: Typography.xs,
    color: Colors.textMuted,
    paddingTop: Spacing.sm,
    borderTopWidth: 1,
    borderTopColor: Colors.border,
  },
  legalLinks: { flexDirection: 'row', justifyContent: 'center', gap: Spacing.xl },
  privacyLink: {
    minHeight: MIN_TOUCH_TARGET,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: Spacing.sm,
  },
  privacyText: { fontSize: Typography.sm, color: Colors.textMuted },
});
