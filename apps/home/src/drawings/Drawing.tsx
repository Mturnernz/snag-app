import React from 'react';
import { StyleSheet, View } from 'react-native';
import { SvgXml } from 'react-native-svg';

import { drawingSvg, type DrawingName } from './art';

/** One of the drawings, filling its box and cropping to it. Decoration: a screen reader skips it. */
export default function Drawing({ name, wall, close }: {
  name: DrawingName; wall?: string | null; close?: boolean;
}) {
  return (
    <View
      style={StyleSheet.absoluteFill}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <SvgXml xml={drawingSvg(name, wall, close)} width="100%" height="100%" preserveAspectRatio="xMidYMid slice" />
    </View>
  );
}
