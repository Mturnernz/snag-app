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
 * The bar at the foot: Records, Jobs, Renovations, All documents, and Shut-offs apart from
 * them in black, because it is the one thing somebody opens in a hurry.
 *
 * **Names fold away** (the owner's decision): only the page being looked at says
 * its name, beside its icon, and Shut-offs is its bolt. Every name did not fit
 * across a phone. A screen reader still hears every one.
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
              {on ? <Text style={styles.label} numberOfLines={1}>{label}</Text> : null}
            </Pressable>
          );
        })}
      </View>
      {onShutOffs ? (
        <Pressable onPress={onShutOffs} style={styles.shut} accessibilityRole="button" accessibilityLabel="Shut-offs">
          <Icon name="bolt" size={23} color={Colors.white} />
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
  wrap: { position: 'absolute', left: 8, right: 8, flexDirection: 'row', gap: 8 },
  bar: {
    flex: 1, minWidth: 0, flexDirection: 'row', height: 66, padding: 4, borderRadius: 33,
    backgroundColor: Colors.white, ...lift,
  },
  tab: {
    flex: 1, minWidth: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5, borderRadius: 29,
  },
  // As wide as its name needs, before the others share what is left.
  tabOn: { flexGrow: 1.6, flexShrink: 0, flexBasis: 'auto', paddingHorizontal: 9, backgroundColor: Colors.primaryLight },
  label: { flexShrink: 1, fontSize: 14, lineHeight: 19, fontWeight: Typography.semibold, color: ON },
  shut: {
    width: 66, height: 66, borderRadius: 33, alignItems: 'center', justifyContent: 'center',
    backgroundColor: Colors.selected, ...lift,
  },
});
