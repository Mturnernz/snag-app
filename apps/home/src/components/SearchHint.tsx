import React, { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, StyleSheet } from 'react-native';

import { Text } from '@snag/app-core/components/Text';
import { Colors, Typography } from '@snag/app-core/constants/theme';

const EACH_MS = 2600;
const FADE_MS = 320;
const RISE = 12;

/**
 * Example searches, one after another, where the search box's own words would
 * be. Just *Search* while there are none, and for anybody who has asked for
 * less motion. It is drawn over the box and never in the way of a tap, and a
 * screen reader is told nothing: the box has a label.
 */
export default function SearchHint({ examples }: { examples: string[] }) {
  const [index, setIndex] = useState(0);
  // Still until the answer is in, so nobody who asked for that sees it move.
  const [still, setStill] = useState(true);
  // 0 is below and unseen, 1 in place, 2 above and unseen.
  const at = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    let live = true;
    AccessibilityInfo.isReduceMotionEnabled?.()
      .then((reduce) => { if (live) setStill(!!reduce); })
      .catch(() => {});
    return () => { live = false; };
  }, []);

  const turning = !still && examples.length > 1;
  useEffect(() => {
    if (!turning) return undefined;
    const move = (toValue: number, then?: () => void) => Animated
      .timing(at, { toValue, duration: FADE_MS, useNativeDriver: false })
      .start(({ finished }) => { if (finished) then?.(); });
    const timer = setInterval(() => move(2, () => {
      setIndex((now) => now + 1);
      at.setValue(0);
      move(1);
    }), EACH_MS);
    return () => {
      clearInterval(timer);
      at.stopAnimation();
      at.setValue(1);
    };
  }, [turning, at]);

  return (
    <Animated.View
      style={[styles.hint, {
        opacity: at.interpolate({ inputRange: [0, 1, 2], outputRange: [0, 1, 0] }),
        transform: [{ translateY: at.interpolate({ inputRange: [0, 2], outputRange: [RISE, -RISE] }) }],
      }]}
      aria-hidden
      importantForAccessibility="no-hide-descendants"
      accessibilityElementsHidden
    >
      <Text style={styles.words} numberOfLines={1}>
        {still || examples.length === 0 ? 'Search' : examples[index % examples.length]}
      </Text>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  hint: { position: 'absolute', left: 4, right: 0, top: 0, bottom: 0, justifyContent: 'center', pointerEvents: 'none' },
  words: { fontSize: 16, fontWeight: Typography.medium, color: Colors.textMuted },
});
