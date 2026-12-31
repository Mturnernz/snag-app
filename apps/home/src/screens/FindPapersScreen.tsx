import React, { useEffect, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';

import ScreenHeader from '@snag/app-core/components/ScreenHeader';
import Sheet from '@snag/app-core/components/Sheet';
import { Text } from '@snag/app-core/components/Text';
import { Colors, Spacing, Typography } from '@snag/app-core/constants/theme';
import { useToast } from '@snag/app-core/hooks/useToast';
import { copyToClipboard } from '@snag/app-core/lib/clipboard';
import { openUrl } from '@snag/app-core/lib/openUrl';
import { getDocumentInboxAddress, rotateDocumentInbox } from '@snag/app-core/lib/supabase';

import EmailAddressBox from '../components/EmailAddressBox';
import { GUTTER, iconPicture, LinkButton, RecordRow, Section, SolidButton } from '../components/RecordParts';
import { usePapersToCheck } from '../hooks/usePapersToCheck';
import { gmailSearch, onPhone, PAPER_SEARCHES, type PaperSearch } from '../lib/findPapers';
import type { RootStackParamList } from '../types';

/**
 * Papers from somebody's email: the home's own address for new ones, and
 * searches for the ones already there.
 *
 * Snag never sees the inbox: these are searches, run in the person's own email,
 * and only what they send comes here. A computer forwards many at once; a phone
 * one at a time, and cannot be handed the search, so each is told its own steps.
 */
export default function FindPapersScreen() {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { showToast } = useToast();
  const { place, papers, waiting } = usePapersToCheck(navigation);
  const [search, setSearch] = useState<PaperSearch | null>(null);
  const [address, setAddress] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const phone = onPhone();
  const opened = search !== null;

  useEffect(() => {
    if (!place) return undefined;
    let current = true;
    setAddress(null);
    setProblem(null);
    getDocumentInboxAddress(place).then(
      (found) => { if (current) setAddress(found); },
      () => { if (current) setProblem("Couldn't get the address. Go back and try again."); },
    );
    return () => { current = false; };
  }, [place]);

  async function change() {
    if (!place) return;
    try {
      setAddress(await rotateDocumentInbox(place));
      showToast('Address changed. The old one no longer works.');
    } catch {
      setProblem("Couldn't change the address. Try again.");
    }
  }

  const copy = async (text: string) => showToast((await copyToClipboard(text)) ? 'Copied' : "Couldn't copy that");
  const arrived = waiting + papers.reading.length;
  const steps = phone
    ? ['Copy the search words, and paste them into the search in Gmail.', 'Open an email you want and choose Forward.', "Paste your home's address and send."]
    : ["Copy your home's address.", 'Open Gmail. The search is already typed in.', 'Tick the emails you want, then choose Forward as attachment from the menu with three dots.', 'Paste the address and send.'];

  return (
    <View style={styles.screen}>
      <ScreenHeader title="Papers from your email" onBack={() => navigation.goBack()} />
      <ScrollView contentContainerStyle={styles.content}>
        {arrived > 0 ? (
          <RecordRow
            picture={iconPicture('mail')}
            title="Check your papers"
            detail={`${arrived} from your email`}
            onPress={() => navigation.navigate('CheckPapers')}
          />
        ) : null}
        <Section title="Forward new ones" first>
          <View style={styles.block}>
            {problem ? <Text style={styles.problem} accessibilityRole="alert">{problem}</Text> : null}
            {address ? <EmailAddressBox address={address} /> : problem ? null : <ActivityIndicator color={Colors.primary} />}
            <Text style={styles.hint}>
              Forward a receipt, manual or warranty to it, from the address you sign in with. It arrives under To sort.
            </Text>
          </View>
          {address ? <LinkButton label="Change the address" onPress={change} /> : null}
        </Section>
        <Section title="Find old ones">
          <Text style={styles.hint}>{"Snag can't see your email. You search it, and send only what you choose."}</Text>
          {PAPER_SEARCHES.map((one) => (
            <RecordRow
              key={one.id}
              picture={iconPicture(one.icon)}
              title={one.title}
              detail={one.detail}
              onPress={() => setSearch(one)}
            />
          ))}
        </Section>
      </ScrollView>

      <Sheet visible={opened} title={search?.title ?? ''} onClose={() => setSearch(null)}>
        <View>
          {steps.map((step, index) => (
            <View key={step} style={styles.step}>
              <View style={styles.number}><Text style={styles.numberText}>{index + 1}</Text></View>
              <Text style={styles.words}>{step}</Text>
            </View>
          ))}
        </View>
        {phone && search ? (
          <View style={styles.search}>
            <Text style={styles.words} selectable>{search.query}</Text>
            <SolidButton label="Copy" accessibilityLabel="Copy the search words" onPress={() => { void copy(search.query); }} />
          </View>
        ) : null}
        {problem ? <Text style={styles.problem} accessibilityRole="alert">{problem}</Text> : null}
        {address ? <EmailAddressBox address={address} /> : problem ? null : <ActivityIndicator color={Colors.primary} />}
        {phone || !search ? null : (
          <>
            <SolidButton full label="Open Gmail" onPress={() => openUrl(gmailSearch(search.query))} />
            <LinkButton label="Using another email? Copy the search words" onPress={() => { void copy(search.query); }} />
          </>
        )}
        <Text style={styles.hint}>
          {phone
            ? 'Send from the address you sign in to Snag with. On a computer you can send many at once.'
            : 'Send from the address you sign in to Snag with. A home can be sent 150 papers a day, up to 25 MB in one email.'}
        </Text>
      </Sheet>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Colors.background },
  content: { paddingHorizontal: GUTTER, paddingTop: 16, paddingBottom: Spacing.xxl, gap: 4 },
  hint: { fontSize: Typography.subhead, lineHeight: 20, color: Colors.textMuted },
  words: { flexShrink: 1, fontSize: 16, lineHeight: 22, color: Colors.textPrimary },
  problem: { fontSize: Typography.subhead, lineHeight: 20, color: Colors.danger },
  step: { flexDirection: 'row', gap: 12, paddingVertical: 8 },
  number: {
    width: 28, height: 28, borderRadius: 14, backgroundColor: Colors.well, alignItems: 'center', justifyContent: 'center',
  },
  numberText: { fontSize: 15, fontWeight: Typography.bold, color: Colors.textPrimary },
  block: { gap: 12 },
  search: { gap: 12, borderRadius: 18, padding: 16, backgroundColor: Colors.well },
});
