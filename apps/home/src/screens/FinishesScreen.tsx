import React, { useMemo } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';

import EmptyState from '@snag/app-core/components/EmptyState';
import ScreenHeader from '@snag/app-core/components/ScreenHeader';
import { Colors, Spacing } from '@snag/app-core/constants/theme';

import { AddFoot, GUTTER, HomeChips, RecordRow, Section } from '../components/RecordParts';
import { useAdd } from '../hooks/useAdd';
import { usePlace } from '../hooks/usePlace';
import {
  FINISH_HEADINGS, FINISH_TYPES, finishesOf, finishPicture, finishRooms, finishTitle, isFinish,
} from '../lib/finishes';
import { itemsOf } from '../lib/record';
import type { RootStackParamList } from '../types';

/** Every paint, tile and floor in the home, each once, with the rooms it is in. */
export default function FinishesScreen() {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { things, urls, failed, reload } = usePlace(navigation, { cover: isFinish });
  const adding = useAdd({ things, onAdded: reload });
  const items = useMemo(() => itemsOf(things ?? []), [things]);
  const finishes = useMemo(() => finishesOf(items), [items]);
  const sections = FINISH_TYPES
    .map((type) => ({ type, rows: finishes.filter((one) => one.type === type) }))
    .filter((section) => section.rows.length > 0);

  return (
    <View style={styles.screen}>
      <ScreenHeader title="Finishes" onBack={() => navigation.goBack()} />
      <ScrollView contentContainerStyle={styles.content}>
        <HomeChips flush homesOnly />
        {things === null && failed ? (
          <EmptyState
            icon="alert-circle-outline"
            title="Couldn't load the finishes"
            message="Check your connection. Nothing has been lost."
            actionLabel="Try again"
            onAction={reload}
          />
        ) : things === null ? (
          <ActivityIndicator color={Colors.primary} style={styles.waiting} />
        ) : sections.length === 0 ? (
          <EmptyState
            icon="paint"
            title="No finishes recorded"
            message="Such as paint, tiles, flooring or a benchtop."
            actionLabel="Add a finish"
            onAction={() => adding.openItem(null)}
          />
        ) : sections.map(({ type, rows }, index) => (
          <Section key={type} title={FINISH_HEADINGS[type]} first={index === 0}>
            {rows.map((one) => {
              const picture = finishPicture(one);
              return (
                <RecordRow
                  key={one.id}
                  picture={picture}
                  url={urls[picture.path ?? '']}
                  title={finishTitle(one)}
                  detail={finishRooms(one)}
                  accessibilityLabel={`${finishTitle(one)}: ${finishRooms(one)}`}
                  onPress={() => navigation.navigate('Finish', { thingId: one.id })}
                />
              );
            })}
          </Section>
        ))}
      </ScrollView>
      <AddFoot onPress={adding.menu} />
      {adding.sheets}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Colors.background },
  content: { paddingHorizontal: GUTTER, paddingBottom: Spacing.xl, flexGrow: 1 },
  waiting: { marginTop: Spacing.xxxl },
});
