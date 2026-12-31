import React, { useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';

import type { PaperToCheck } from '@snag/supabase-queries';
import { formatExactDate, formatMoney } from '@snag/supabase-queries';
import EmptyState from '@snag/app-core/components/EmptyState';
import Icon from '@snag/app-core/components/Icon';
import ScreenHeader from '@snag/app-core/components/ScreenHeader';
import { Text } from '@snag/app-core/components/Text';
import { Colors, MIN_TOUCH_TARGET, Spacing, Typography } from '@snag/app-core/constants/theme';
import { useToast } from '@snag/app-core/hooks/useToast';
import { sortDocuments } from '@snag/app-core/lib/supabase';

import CheckPaperSheet from '../components/CheckPaperSheet';
import { documentIcon } from '../components/DocumentRow';
import { Foot, GUTTER, iconPicture, OutlineButton, RecordRow, Section, SolidButton } from '../components/RecordParts';
import { missedWords, usePapersToCheck } from '../hooks/usePapersToCheck';
import { DOCUMENT_KIND_LABELS, type RootStackParamList } from '../types';

/**
 * Papers that came by email, each with what it looks to be for.
 *
 * The ones Snag could match are ticked and saved together. One it could not has
 * no tick, because there is nothing yet to save, and a copy of something here
 * already starts unticked. Whatever is left stays here and under *All documents*.
 */
export default function CheckPapersScreen() {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { showToast } = useToast();
  const { place, documents, subjects, locations, papers, waiting, missed, failed, load } = usePapersToCheck(navigation);
  /** Only what somebody has pressed: a paper that lands later has its own start. */
  const [pressed, setPressed] = useState<Record<string, boolean>>({});
  const [open, setOpen] = useState<PaperToCheck | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const ticked = (paper: PaperToCheck) => paper.target !== null && (pressed[paper.document.id] ?? paper.copyOf === null);
  const chosen = [...papers.ready, ...papers.copies].filter(ticked);
  const missedLine = missedWords(missed);

  async function saveAll() {
    if (!place || busy || chosen.length === 0) return;
    setBusy(true);
    setProblem(null);
    try {
      const saved = await sortDocuments(place, chosen.map((p) => ({ id: p.document.id, ...p.target! })));
      showToast(`Saved ${saved} document${saved === 1 ? '' : 's'}`);
      if (waiting === chosen.length && papers.reading.length === 0) navigation.navigate('Main', { screen: 'Documents' });
      else await load();
    } catch (err) {
      setProblem(err instanceof Error ? err.message : "Couldn't save those. Try again.");
    } finally {
      setBusy(false);
    }
  }

  const row = (paper: PaperToCheck) => {
    const { document } = paper;
    const on = ticked(paper);
    return (
      <RecordRow
        key={document.id}
        picture={iconPicture(documentIcon(document.kind))}
        title={document.name}
        detail={[
          paper.about, DOCUMENT_KIND_LABELS[document.kind], formatExactDate(document.dated), formatMoney(document.amount),
        ].filter(Boolean).join(', ')}
        onPress={() => setOpen(paper)}
        accessory={paper.target ? (
          <Pressable
            onPress={() => setPressed((now) => ({ ...now, [document.id]: !on }))}
            style={styles.tick}
            accessibilityRole="checkbox"
            accessibilityLabel={`Save ${document.name}`}
            accessibilityState={{ checked: on }}
          >
            <View style={[styles.mark, on && styles.markOn]}>
              {on ? <Icon name="check" size={18} color={Colors.white} /> : null}
            </View>
          </Pressable>
        ) : (
          <OutlineButton label="Choose" accessibilityLabel={`Choose what ${document.name} is for`} onPress={() => setOpen(paper)} />
        )}
      />
    );
  };

  const groups = [
    { title: papers.unsure.length === 1 ? 'What is this one for?' : 'What are these for?', rows: papers.unsure },
    { title: 'Ready to save', rows: papers.ready },
    { title: 'Already in your documents', rows: papers.copies },
  ].filter((group) => group.rows.length > 0);
  const reading = papers.reading.length;

  return (
    <View style={styles.screen}>
      <ScreenHeader title="Check your papers" onBack={() => navigation.goBack()} />
      <ScrollView contentContainerStyle={styles.content}>
        {missedLine ? <Text style={styles.problem}>{missedLine}</Text> : null}
        {problem ? <Text style={styles.problem} accessibilityRole="alert">{problem}</Text> : null}
        {documents === null ? (
          failed ? (
            <EmptyState
              icon="document"
              title="Couldn't load your papers"
              message="Check your connection. Nothing has been lost."
              actionLabel="Try again"
              onAction={load}
            />
          ) : <ActivityIndicator color={Colors.primary} style={styles.waiting} />
        ) : waiting + reading === 0 ? (
          <EmptyState
            icon="document"
            title="Nothing to check"
            message="Papers you send to your home's address appear here."
            actionLabel="Find my house papers"
            onAction={() => navigation.navigate('FindPapers')}
          />
        ) : null}
        {reading > 0 ? (
          <View style={styles.reading} accessibilityRole="text">
            <ActivityIndicator color={Colors.primary} />
            <Text style={styles.words}>
              {`Reading ${reading} paper${reading === 1 ? '' : 's'}. You can leave this page.`}
            </Text>
          </View>
        ) : null}
        {groups.map((group, index) => (
          <Section key={group.title} title={group.title} first={index === 0}>{group.rows.map(row)}</Section>
        ))}
      </ScrollView>
      {papers.ready.length + papers.copies.length > 0 ? (
        <Foot hint={waiting > chosen.length ? 'The rest stay here' : undefined}>
          <SolidButton
            label={chosen.length === 0 ? 'Save' : `Save ${chosen.length} document${chosen.length === 1 ? '' : 's'}`}
            disabled={chosen.length === 0 || busy}
            onPress={() => { void saveAll(); }}
          />
        </Foot>
      ) : null}
      <CheckPaperSheet
        paper={open}
        things={subjects}
        locations={locations}
        onClose={() => setOpen(null)}
        onOpen={(documentId) => {
          setOpen(null);
          navigation.navigate('DocumentDetail', { documentId });
        }}
        onDone={(said) => {
          setOpen(null);
          showToast(said);
          void load();
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Colors.background },
  content: { paddingHorizontal: GUTTER, paddingTop: 16, paddingBottom: Spacing.xl, flexGrow: 1 },
  waiting: { marginTop: Spacing.xxxl },
  reading: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: MIN_TOUCH_TARGET, marginBottom: 12 },
  words: { flexShrink: 1, fontSize: 16, lineHeight: 22, color: Colors.textPrimary },
  problem: { fontSize: Typography.subhead, lineHeight: 20, color: Colors.danger, marginBottom: 12 },
  tick: { width: MIN_TOUCH_TARGET, height: MIN_TOUCH_TARGET, alignItems: 'center', justifyContent: 'center' },
  mark: {
    width: 30, height: 30, borderRadius: 15, borderWidth: 2, borderColor: '#7C868A', alignItems: 'center', justifyContent: 'center',
  },
  markOn: { backgroundColor: Colors.primary, borderColor: Colors.primary },
});
