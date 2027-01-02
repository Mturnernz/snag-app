import React, { useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';

import { snagHeadline } from '@snag/supabase-queries';
import EmptyState from '@snag/app-core/components/EmptyState';
import ScreenHeader from '@snag/app-core/components/ScreenHeader';
import { Text } from '@snag/app-core/components/Text';
import { Colors, Spacing } from '@snag/app-core/constants/theme';
import { useHousehold } from '@snag/app-core/hooks/useHousehold';
import { useShareJobs } from '@snag/app-core/hooks/useShareJobs';

import { Foot, GUTTER, RecordRow, SolidButton } from '../components/RecordParts';
import { useJobs } from '../hooks/useJobs';
import { useVehicles } from '../hooks/useVehicles';
import { countJobs, jobPicture } from '../lib/jobs';
import type { RootStackParamList } from '../types';

/** Jobs chosen for somebody to price, as a PDF with no name or address in it. */
export default function SendJobsScreen() {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { activeProperty } = useHousehold();
  const { vehicles } = useVehicles();
  const { jobs, urls, failed, load } = useJobs(activeProperty?.id ?? null, navigation);
  const [chosen, setChosen] = useState<string[]>([]);
  const picked = (jobs ?? []).filter((job) => chosen.includes(job.id));
  const share = useShareJobs({ jobs: picked, place: activeProperty, onSent: () => navigation.goBack() });

  return (
    <View style={styles.screen}>
      <ScreenHeader title="Send for a quote" onBack={() => navigation.goBack()} />
      <ScrollView contentContainerStyle={styles.content}>
        {jobs === null && failed ? (
          <EmptyState
            icon="wrench"
            title="Couldn't load your jobs"
            message="Check your connection. Nothing has been lost."
            actionLabel="Try again"
            onAction={load}
          />
        ) : jobs === null ? (
          <ActivityIndicator color={Colors.primary} style={styles.waiting} />
        ) : (
          <>
            <Text style={styles.words}>A PDF with the photos and model numbers. It leaves out your name and address.</Text>
            {jobs.map((job) => (
              <RecordRow
                key={job.id}
                picture={jobPicture(job, vehicles)}
                url={urls[job.photoPaths[0] ?? '']}
                title={snagHeadline(job)}
                detail={job.room}
                selected={chosen.includes(job.id)}
                onPress={() => setChosen((now) => (now.includes(job.id) ? now.filter((id) => id !== job.id) : [...now, job.id]))}
              />
            ))}
          </>
        )}
      </ScrollView>
      <Foot hint={picked.length === 0 ? 'Choose the jobs' : undefined}>
        <SolidButton
          label={picked.length === 0 ? 'Share' : `Share ${countJobs(picked.length)}`}
          disabled={picked.length === 0}
          onPress={share.open}
        />
      </Foot>
      {share.sheet}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Colors.background },
  content: { paddingHorizontal: GUTTER, paddingBottom: Spacing.xl, flexGrow: 1 },
  waiting: { marginTop: 48 },
  words: { fontSize: 16, lineHeight: 22, color: Colors.textMuted, marginTop: 4, marginBottom: 10 },
});
