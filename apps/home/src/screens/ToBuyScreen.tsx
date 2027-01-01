import React, { useMemo, useRef } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';

import { areaWord, shoppingCount, shoppingList, snagHeadline, unboughtParts } from '@snag/supabase-queries';
import EmptyState from '@snag/app-core/components/EmptyState';
import ScreenHeader from '@snag/app-core/components/ScreenHeader';
import { Text } from '@snag/app-core/components/Text';
import { Colors, Spacing } from '@snag/app-core/constants/theme';
import { useEdgeInsets } from '@snag/app-core/hooks/useEdgeInsets';
import { useHousehold } from '@snag/app-core/hooks/useHousehold';

import { GUTTER, RecordRow, Section, Tick } from '../components/RecordParts';
import { useJobs } from '../hooks/useJobs';
import { jobsByRoom } from '../lib/jobs';
import type { RootStackParamList } from '../types';

/**
 * Everything the jobs are waiting on, by room, for one trip to the shop. A
 * ticked one stays, struck through, until the page is opened again: a tap in an
 * aisle lands on the wrong row often enough.
 */
export default function ToBuyScreen() {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const edge = useEdgeInsets();
  const { activeProperty, locations } = useHousehold();
  const { jobs, failed, load, got } = useJobs(activeProperty?.id ?? null, navigation);

  const wanted = useRef(new Set<string>());
  const waiting = useMemo(() => (jobs ?? []).filter((job) => {
    if (unboughtParts(job).length > 0) wanted.current.add(job.id);
    return wanted.current.has(job.id);
  }), [jobs]);
  const left = shoppingCount(waiting);

  return (
    <View style={styles.screen}>
      <ScreenHeader title="To buy" onBack={() => navigation.goBack()} />
      <ScrollView contentContainerStyle={[styles.content, { paddingBottom: edge.bottom + Spacing.xl }]}>
        {jobs === null && failed ? (
          <EmptyState
            icon="cart"
            title="Couldn't load your list"
            message="Check your connection. Nothing has been lost."
            actionLabel="Try again"
            onAction={load}
          />
        ) : jobs === null ? (
          <ActivityIndicator color={Colors.primary} style={styles.waiting} />
        ) : waiting.length === 0 ? (
          <EmptyState icon="cart" title="Nothing to buy" message="What a job needs is added on its own page." />
        ) : (
          <>
            <Text style={styles.count}>{left > 0 ? `${left} left to get` : 'Everything bought'}</Text>
            {jobsByRoom(waiting, locations).map(({ key, room, jobs: here }, index) => (
              <Section
                key={key}
                title={room ?? `Not in ${areaWord(activeProperty?.kind) === 'area' ? 'an area' : 'a room'}`}
                first={index === 0}
              >
                {shoppingList(here).map(({ item, snag, bought }) => (
                  <RecordRow
                    key={`${snag.id} ${item}`}
                    title={item}
                    struck={bought}
                    detail={snagHeadline(snag)}
                    accessibilityLabel={`${item}, for ${snagHeadline(snag)}`}
                    onPress={() => navigation.navigate('Job', { snagId: snag.id })}
                    accessory={(
                      <Tick on={bought} onPress={() => { void got(snag, item, !bought); }} accessibilityLabel={`Got ${item}`} />
                    )}
                  />
                ))}
              </Section>
            ))}
          </>
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Colors.background },
  content: { paddingHorizontal: GUTTER, flexGrow: 1 },
  waiting: { marginTop: 48 },
  count: { fontSize: 16, lineHeight: 22, color: Colors.textMuted, marginTop: 4, marginBottom: 14 },
});
