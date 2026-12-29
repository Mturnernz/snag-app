import React from 'react';
import { Pressable, StyleSheet } from 'react-native';

import Icon from '@snag/app-core/components/Icon';
import { Colors } from '@snag/app-core/constants/theme';

import type { RecordsView } from '../lib/recordsView';

const SIZE = 54;

/**
 * The round button halfway down the right side, by the owner's decision. It
 * shows the view it goes to, never the one on screen.
 */
export default function ViewSwitch({ view, onPress }: { view: RecordsView; onPress: () => void }) {
  const list = view === 'list';
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [styles.button, pressed && styles.pressed]}
      accessibilityRole="button"
      accessibilityLabel={list ? 'Show as cards' : 'Show as a list'}
    >
      <Icon name={list ? 'grid' : 'list'} size={25} color={Colors.textPrimary} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    position: 'absolute', right: 12, top: '50%', marginTop: -SIZE / 2, zIndex: 3,
    width: SIZE, height: SIZE, borderRadius: SIZE / 2, alignItems: 'center', justifyContent: 'center',
    backgroundColor: Colors.white, borderWidth: 1, borderColor: Colors.hairline,
    shadowColor: Colors.black, shadowOpacity: 0.2, shadowRadius: 8, shadowOffset: { width: 0, height: 3 }, elevation: 5,
  },
  pressed: { backgroundColor: '#EEF1F2' },
});
