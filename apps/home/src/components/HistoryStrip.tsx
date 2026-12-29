import React from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { formatMoney } from '@snag/supabase-queries';
import { Text } from '@snag/app-core/components/Text';
import { Colors, Typography } from '@snag/app-core/constants/theme';

import { dateWords, type HistoryEntry } from '../lib/record';

/** What has happened, newest first, as cards along one line. One with a document opens it. */
export default function HistoryStrip({ history, onDocument }: {
  history: HistoryEntry[]; onDocument: (documentId: string) => void;
}) {
  if (history.length === 0) return null;
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      style={styles.strip}
      contentContainerStyle={styles.stripRow}
    >
      {history.map((one) => {
        const body = (
          <>
            <Text style={styles.title} numberOfLines={2}>{one.title}</Text>
            <Text style={styles.small}>{dateWords(one.when)}</Text>
            {one.by || one.amount !== null ? (
              <Text style={styles.by} numberOfLines={2}>
                {[one.by, one.amount === null ? null : formatMoney(one.amount)].filter(Boolean).join(', ')}
              </Text>
            ) : null}
          </>
        );
        return one.documentId ? (
          <Pressable
            key={one.key}
            onPress={() => onDocument(one.documentId!)}
            style={styles.event}
            accessibilityRole="button"
            accessibilityLabel={`${one.title}, ${dateWords(one.when)}`}
          >
            {body}
          </Pressable>
        ) : <View key={one.key} style={styles.event}>{body}</View>;
      })}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  strip: { marginHorizontal: -20 },
  stripRow: { gap: 12, paddingHorizontal: 20, paddingTop: 4 },
  event: {
    width: 214, minHeight: 96, padding: 14, borderRadius: 16, borderWidth: 1, borderColor: Colors.hairline,
  },
  title: { fontSize: 16, lineHeight: 21, fontWeight: Typography.semibold, color: Colors.textPrimary },
  small: { fontSize: 14, lineHeight: 19, color: Colors.textMuted },
  by: { fontSize: 15, lineHeight: 20, color: Colors.textPrimary, marginTop: 6 },
});
