import React, { createContext, useCallback, useContext, useMemo, useState } from 'react';
import { Platform, Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import { BlurView } from 'expo-blur';
import * as Navigation from '@react-navigation/native';
import type { BottomTabBarProps } from '@react-navigation/bottom-tabs';

import Icon, { type IconName } from '../components/Icon';
import { Text } from '../components/Text';
import { Colors, MIN_TOUCH_TARGET, Radius, Shadow, Spacing, Typography } from '../constants/theme';
import { useEdgeInsets } from '../hooks/useEdgeInsets';
import { useKeyboardInset } from '../hooks/useKeyboardInset';
import { appConfig } from '../config';

/**
 * The tab bar, as a floating glass dock — and the capture + beside it.
 *
 * **Glass floats; it never stacks.** The dock sits 26pt above the foot of the
 * screen with 16pt gutters, over the content rather than under it, so a list
 * scrolls on underneath and its photographs show through the blur. That is
 * what glass is for in Bone & Glass, and it is the only glass on a tab: a
 * sheet over the dock covers it rather than adding a second pane.
 *
 * **The dock is the same on every tab.** Full width between the gutters, five
 * (or four) tabs at one size, whatever the tab showing does. It used to give up
 * the + 's width on the two tabs that have one, so the dock was a different
 * size on List and House from Projects, Schedule and You, and its labels ran
 * into each other ("ProjectsSchedule") on exactly the tabs used most. The
 * navigation is the one thing on screen that must not move when the tab does.
 *
 * **The + is the dock's centre item, on every tab** (November 2026, by the
 * owner's decision, reversing *above the right end, on List and House only*).
 * Floating over the list it sat on the rows' tick column, so one job's *done*
 * was always under it. In the dock's row it covers nothing, the dock is still
 * one width and one arrangement everywhere, and capture is one press from any
 * tab. The List's *Capture a new job* and the House tab's *Add something to
 * the house* are each a `Fab` in their own screen, and a `Fab` inside the
 * dock's provider hands itself to the dock rather than drawing itself. A tab
 * with no `Fab` of its own (Schedule, You, Projects) gets *New job*, which
 * goes to the list and opens its capture sheet. A screen with no provider
 * around it — every screen test — draws its own.
 *
 * **Nothing ends under the glass.** A tab's scroll pads its foot by
 * `useDockClearance()`: the dock's height and its gap, and nothing on a screen
 * with no dock.
 *
 * **It gets out of the way of the keyboard.** A floating bar over a box being
 * typed into is a bar in front of the words, so it goes while the keyboard is
 * up.
 */

export const DOCK_HEIGHT = 64;
const FAB = 56;
/** How far the + stands proud of the dock's top edge. */
const FAB_LIFT = 14;

interface DockAction {
  onPress: () => void;
  onLongPress?: () => void;
  label: string;
  icon: IconName;
  disabled: boolean;
}

interface DockApi {
  register: (routeKey: string, action: DockAction | null) => void;
  bottom: number;
}

const DockContext = createContext<DockApi | null>(null);
const DockActions = createContext<Record<string, DockAction>>({});

/**
 * The route a screen is rendered for. A screen test that mocks the navigation
 * library has no route context; it then reads as "not inside a tab", and the +
 * draws itself.
 */
const NoRoute = createContext<{ key: string } | undefined>(undefined);
export const RouteContext =
  (Navigation as { NavigationRouteContext?: typeof NoRoute }).NavigationRouteContext ?? NoRoute;

/** Whether this screen is inside the dock — `Fab` hands itself over when it is. */
export function useDock(): DockApi | null {
  return useContext(DockContext);
}

/** How far a tab's scroll must pad its foot so its last row clears the dock. */
export function useDockClearance(): number {
  const dock = useContext(DockContext);
  if (!dock) return 0;
  return dock.bottom + DOCK_HEIGHT + Spacing.lg;
}

/** Holds what each tab's + does, so the dock can draw the focused one's. */
export function DockProvider({ children }: { children: React.ReactNode }) {
  const edge = useEdgeInsets();
  const [actions, setActions] = useState<Record<string, DockAction>>({});
  const register = useCallback((routeKey: string, action: DockAction | null) => {
    setActions((now) => {
      const before = now[routeKey];
      if (!action) {
        if (!before) return now;
        const next = { ...now };
        delete next[routeKey];
        return next;
      }
      if (before && before.label === action.label && before.icon === action.icon
        && before.disabled === action.disabled && before.onPress === action.onPress
        && before.onLongPress === action.onLongPress) return now;
      return { ...now, [routeKey]: action };
    });
  }, []);
  // 26pt above the foot where the safe area is the 16pt floor, and the same
  // 10pt above a home indicator.
  const bottom = edge.bottom + 10;
  const api = useMemo(() => ({ register, bottom }), [register, bottom]);
  return (
    <DockContext.Provider value={api}>
      <DockActions.Provider value={actions}>{children}</DockActions.Provider>
    </DockContext.Provider>
  );
}

interface Props extends BottomTabBarProps {
  /** False where there is nothing to add: a + that does nothing is worse than none. */
  plus?: boolean;
}

export default function Dock({ state, descriptors, navigation, plus = true }: Props) {
  const dock = useContext(DockContext);
  const actions = useContext(DockActions);
  const keyboard = useKeyboardInset();
  const { width } = useWindowDimensions();
  if (keyboard > 0) return null;

  const focused = state.routes[state.index];
  // A tab with no + of its own still offers one: the app's own fallback.
  const { tabGlyphs, dockFallback } = appConfig();
  const action: DockAction = actions[focused.key] ?? {
    label: dockFallback.label,
    icon: 'add',
    disabled: false,
    onPress: () => navigation.navigate(dockFallback.route, dockFallback.params()),
  };
  // Five tabs, or a phone narrow enough that a long label would reach the next one.
  const crowded = state.routes.length > 4 || width < 360;
  const bottom = dock?.bottom ?? Spacing.xxl;
  // The + sits between the tabs: after the second of four, the third of five.
  const plusAfter = Math.ceil(state.routes.length / 2) - 1;

  return (
    <>
      <View style={[styles.dock, { bottom }]}>
        {Platform.OS === 'web' ? (
          <View style={[StyleSheet.absoluteFill, styles.webGlass]} />
        ) : (
          <BlurView intensity={40} tint="light" style={StyleSheet.absoluteFill} />
        )}
        <View style={[StyleSheet.absoluteFill, styles.tint]} />
        {state.routes.map((route, index) => {
          const isFocused = state.index === index;
          const { options } = descriptors[route.key];
          const label = typeof options.tabBarLabel === 'string' ? options.tabBarLabel : route.name;
          const [inactive, active] = tabGlyphs[route.name] ?? ['list', 'list-fill'];
          const onPress = () => {
            const event = navigation.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
            if (!isFocused && !event.defaultPrevented) navigation.navigate(route.name, route.params);
          };
          return (
            <React.Fragment key={route.key}>
            <Pressable
              onPress={onPress}
              style={styles.tab}
              accessibilityRole="tab"
              accessibilityState={{ selected: isFocused }}
              accessibilityLabel={label}
            >
              <View style={[styles.capsule, crowded && styles.capsuleCrowded, isFocused && styles.capsuleOn]}>
                <Icon
                  name={isFocused ? active : inactive}
                  size="lg"
                  color={isFocused ? Colors.primary : Colors.chevron}
                />
                <Text
                  style={[styles.label, crowded && styles.labelCrowded, isFocused && styles.labelOn]}
                  numberOfLines={1}
                >
                  {label}
                </Text>
              </View>
            </Pressable>
            {plus && index === plusAfter ? <View style={styles.plusSlot} /> : null}
            </React.Fragment>
          );
        })}
      </View>
      {/* Drawn outside the dock's frame, which clips, so it can stand proud of it. */}
      {plus ? <View style={[styles.plusRow, { bottom }]} pointerEvents="box-none">
        <View style={{ flex: plusAfter + 1 }} pointerEvents="none" />
        <Pressable
          onPress={action.onPress}
          onLongPress={action.onLongPress}
          disabled={action.disabled}
          style={({ pressed }) => [
            styles.fab,
            action.disabled && styles.fabOff,
            pressed && styles.pressed,
          ]}
          accessibilityRole="button"
          accessibilityLabel={action.label}
          accessibilityState={{ disabled: action.disabled }}
        >
          <Icon name={action.icon} size="xl" color={Colors.onPrimary} />
        </Pressable>
        <View style={{ flex: state.routes.length - plusAfter - 1 }} pointerEvents="none" />
      </View> : null}
    </>
  );
}

const styles = StyleSheet.create({
  // The same width on every tab: the gutters and nothing else.
  dock: {
    position: 'absolute',
    left: Spacing.lg,
    right: Spacing.lg,
    height: DOCK_HEIGHT,
    borderRadius: Radius.pill,
    overflow: 'hidden',
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: Spacing.xs,
    borderWidth: 1,
    borderColor: Colors.glassEdge,
    ...Shadow.float,
  },
  // The web build's glass: a real backdrop blur where the browser has one, and
  // paper at 94% where it has not, so the words stay legible either way.
  webGlass: {
    backgroundColor: Colors.glassSolid,
    // @ts-expect-error react-native-web passes these through to CSS.
    backdropFilter: 'blur(18px) saturate(1.6)',
    WebkitBackdropFilter: 'blur(18px) saturate(1.6)',
  },
  tint: { backgroundColor: Platform.OS === 'web' ? 'transparent' : Colors.glass },
  tab: {
    flex: 1,
    height: DOCK_HEIGHT,
    alignItems: 'center',
    justifyContent: 'center',
    minWidth: MIN_TOUCH_TARGET,
  },
  capsule: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
    paddingHorizontal: Spacing.sm,
    paddingVertical: Spacing.xs,
    borderRadius: Radius.pill,
    minWidth: 52,
  },
  capsuleCrowded: { paddingHorizontal: Spacing.xs },
  capsuleOn: { backgroundColor: Colors.primaryLight },
  label: {
    fontSize: Typography.footnote,
    fontWeight: Typography.medium,
    color: Colors.textSecondary,
  },
  labelCrowded: { fontSize: Typography.xs },
  labelOn: { color: Colors.primary, fontWeight: Typography.semibold },
  // The gap the tabs leave for the +.
  plusSlot: { width: FAB + Spacing.sm },
  // Lays the + over that gap: the same flex shares as the tabs either side.
  plusRow: {
    position: 'absolute',
    left: Spacing.lg,
    right: Spacing.lg,
    height: DOCK_HEIGHT + FAB_LIFT,
    flexDirection: 'row',
    alignItems: 'flex-start',
    paddingHorizontal: Spacing.xs + 1,
  },
  fab: {
    marginHorizontal: Spacing.xs,
    width: FAB,
    height: FAB,
    borderRadius: FAB / 2,
    backgroundColor: Colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    ...Shadow.fab,
  },
  fabOff: { backgroundColor: Colors.textMuted },
  pressed: { opacity: 0.85 },
});
