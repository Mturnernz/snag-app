import React from 'react';
import { StyleSheet, View } from 'react-native';

import EmptyState from '@snag/app-core/components/EmptyState';
import { Colors, Spacing } from '@snag/app-core/constants/theme';
import { useEdgeInsets } from '@snag/app-core/hooks/useEdgeInsets';

/** What the Projects tab is for an account it has not been turned on for. */
export default function NotOpenYetScreen() {
  const insets = useEdgeInsets();
  return (
    <View style={[styles.container, { paddingTop: insets.top }]}>
      <EmptyState
        icon="construct-outline"
        title="Projects isn't open yet"
        message="It isn't turned on for your account. Nothing is wrong with your sign-in, and everything you keep in Snag is still there."
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1, justifyContent: 'center', paddingHorizontal: Spacing.lg, backgroundColor: Colors.background,
  },
});
