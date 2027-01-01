import React, { useMemo, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';

import { historyEntries, historyMonths, searchSnags, snagHeadline } from '@snag/supabase-queries';
import EmptyState from '@snag/app-core/components/EmptyState';
import ScreenHeader from '@snag/app-core/components/ScreenHeader';
import { Text } from '@snag/app-core/components/Text';
import { Colors, Spacing } from '@snag/app-core/constants/theme';
import { useEdgeInsets } from '@snag/app-core/hooks/useEdgeInsets';
import { useHousehold } from '@snag/app-core/hooks/useHousehold';

import FieldBox from '../components/FieldBox';
import { GUTTER, RecordRow, Section } from '../components/RecordParts';
import { useJobs } from '../hooks/useJobs';
import { useVehicles } from '../hooks/useVehicles';
import { jobPicture } from '../lib/jobs';
import { dayWords } from '../lib/record';
import type { RootStackParamList } from '../types';

/** Every job that has been done, by the month it was finished. */
export default function FinishedJobsScreen() {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const edge = useEdgeInsets();
  const { activeProperty } = useHousehold();
  const { vehicles } = useVehicles();
  const { jobs, urls, failed, load } = useJobs(activeProperty?.id ?? null, navigation, 'done');
  const [query, setQuery] = useState('');
  const months = useMemo(() => historyMonths(historyEntries(searchSnags(jobs ?? [], query), [])), [jobs, query]);

  return (
    <View style={styles.screen}>
      <ScreenHeader title="Finished jobs" onBack={() => navigation.goBack()} />
      <ScrollView
        contentContainerStyle={[styles.content, { paddingBottom: edge.bottom + Spacing.xl }]}
        keyboardShouldPersistTaps="handled"
      >
        {jobs === null && failed ? (
          <EmptyState
            icon="wrench"
            title="Couldn't load your finished jobs"
            message="Check your connection. Nothing has been lost."
            actionLabel="Try again"
            onAction={load}
          />
        ) : jobs === null ? (
          <ActivityIndicator color={Colors.primary} style={styles.waiting} />
        ) : jobs.length === 0 ? (
          <EmptyState icon="check" title="Nothing finished yet" message="A job moves here when it is marked done." />
        ) : (
          <>
            {/* A short list is read faster than it is searched. */}
            {jobs.length > 8 ? <FieldBox label="Search finished jobs" value={query} onChange={setQuery} /> : null}
            {months.map((month, index) => (
              <Section key={month.key} title={month.label} first={index === 0}>
                {month.entries.map(({ snag, at }) => (
                  <RecordRow
                    key={snag.id}
                    picture={jobPicture(snag, vehicles)}
                    url={urls[snag.photoPaths[0] ?? '']}
                    title={snagHeadline(snag)}
                    detail={[snag.room, `done ${dayWords(at)}`].filter(Boolean).join(', ').replace(/^d/, 'D')}
                    onPress={() => navigation.navigate('Job', { snagId: snag.id })}
                  />
                ))}
              </Section>
            ))}
            {months.length === 0 ? <Text style={styles.words}>Nothing found for “{query.trim()}”.</Text> : null}
          </>
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Colors.background },
  content: { paddingHorizontal: GUTTER, paddingTop: 4, flexGrow: 1 },
  waiting: { marginTop: 48 },
  words: { fontSize: 16, lineHeight: 22, color: Colors.textPrimary, marginTop: 16 },
});
