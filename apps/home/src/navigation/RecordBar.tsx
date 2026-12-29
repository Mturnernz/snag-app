import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import type { BottomTabBarProps } from '@react-navigation/bottom-tabs';

import { appConfig } from '@snag/app-core/config';
import Icon from '@snag/app-core/components/Icon';
import { Text } from '@snag/app-core/components/Text';
import { Colors, Typography } from '@snag/app-core/constants/theme';
import { useKeyboardInset } from '@snag/app-core/hooks/useKeyboardInset';
import { useDock } from '@snag/app-core/navigation/Dock';

/**
 * The bar at the foot: Records, Documents, and Shut-offs apart from them in
 * black, because it is the one thing somebody opens in a hurry.
 *
 * No +: each page's Add button is on the page. It goes while the keyboard is up.
 */
export default function RecordBar({ state, descriptors, navigation, onShutOffs }: BottomTabBarProps & {
  /** Absent for a boat, car or caravan, which has none. */
  onShutOffs?: () => void;
}) {
  const dock = useDock();
  const keyboard = useKeyboardInset();
  if (keyboard > 0) return null;
  const { tabGlyphs } = appConfig();
  return (
    <View style={[styles.wrap, { bottom: dock?.bottom ?? 24 }]} pointerEvents="box-none">
      <View style={styles.bar}>
        {state.routes.map((route, index) => {
          const on = state.index === index;
          const { options } = descriptors[route.key];
          const label = typeof options.tabBarLabel === 'string' ? options.tabBarLabel : route.name;
          return (
            <Pressable
              key={route.key}
              onPress={() => {
                const event = navigation.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
                if (!on && !event.defaultPrevented) navigation.navigate(route.name, route.params);
              }}
              style={[styles.tab, on && styles.tabOn]}
              accessibilityRole="tab"
              accessibilityState={{ selected: on }}
              accessibilityLabel={label}
            >
              <Icon name={tabGlyphs[route.name]?.[0] ?? 'list'} size={23} color={on ? ON : Colors.textPrimary} />
              <Text style={[styles.label, on && { color: ON }]} numberOfLines={1}>{label}</Text>
            </Pressable>
          );
        })}
      </View>
      {onShutOffs ? (
        <Pressable onPress={onShutOffs} style={styles.shut} accessibilityRole="button" accessibilityLabel="Shut-offs">
          <Icon name="bolt" size={23} color={Colors.white} />
          <Text style={[styles.label, { color: Colors.white }]} numberOfLines={1}>Shut-offs</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const ON = '#1D5A3F';
const lift = {
  shadowColor: Colors.black, shadowOpacity: 0.26, shadowRadius: 13, shadowOffset: { width: 0, height: 5 }, elevation: 8,
};

const styles = StyleSheet.create({
  wrap: { position: 'absolute', left: 14, right: 14, flexDirection: 'row', gap: 9 },
  bar: {
    flex: 1, minWidth: 0, flexDirection: 'row', height: 66, padding: 4, borderRadius: 33,
    backgroundColor: Colors.white, ...lift,
  },
  tab: { flex: 1, minWidth: 0, alignItems: 'center', justifyContent: 'center', gap: 2, borderRadius: 29 },
  tabOn: { backgroundColor: Colors.primaryLight },
  label: { fontSize: 13, lineHeight: 17, fontWeight: Typography.semibold, color: Colors.textPrimary },
  shut: {
    width: 82, height: 66, borderRadius: 33, alignItems: 'center', justifyContent: 'center', gap: 2,
    backgroundColor: Colors.selected, ...lift,
  },
});
