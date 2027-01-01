import React from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import Icon from '@snag/app-core/components/Icon';
import SignedImage from '@snag/app-core/components/SignedImage';
import { Text } from '@snag/app-core/components/Text';
import { Colors, Typography } from '@snag/app-core/constants/theme';
import { TILE_SCRIM, tileInk } from '@snag/app-core/lib/tileInk';

import Drawing from '../drawings/Drawing';
import type { Picture } from '../lib/record';

/**
 * A room's or an item's picture: its photo, else a drawing, else its colour,
 * else an icon. A photo with no link yet is the pale tile, never the drawing:
 * a kitchen that turned into another kitchen a second later would read as the
 * wrong page having opened.
 */
export default function PictureView({ picture, url, iconSize = 24, named = false, close = false, style }: {
  picture: Picture;
  /** The signed link for `picture.path`. */
  url?: string | null;
  iconSize?: number;
  /** Write the colour's name on it, where there is room to. */
  named?: boolean;
  /** In a small square: the drawing cut in to the thing itself. */
  close?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const { path, drawing, colour, colourName, icon } = picture;
  if (path) {
    return (
      <View style={[styles.box, style]}>
        {url ? <SignedImage uri={url} style={StyleSheet.absoluteFill} resizeMode="cover" /> : null}
      </View>
    );
  }
  if (drawing) {
    return <View style={[styles.box, style]}><Drawing name={drawing.name} wall={drawing.wall} close={close} /></View>;
  }
  if (colour) {
    const ink = tileInk(colour);
    return (
      <View style={[styles.box, styles.edge, { backgroundColor: colour }, style]}>
        {named && colourName ? (
          <View style={[styles.name, ink.scrim && styles.scrim]}>
            <Text style={[styles.nameText, { color: ink.ink }]} numberOfLines={2}>{colourName}</Text>
          </View>
        ) : null}
      </View>
    );
  }
  return (
    <View style={[styles.box, styles.centre, style]}>
      <Icon name={icon} size={iconSize} color={Colors.textPrimary} />
    </View>
  );
}

/**
 * A finish in a list: a circle of its colour, and a dashed one where no colour
 * is recorded. Never a grey, which could be one.
 */
export function FinishDot({ colour, size = 20 }: { colour: string | null; size?: number }) {
  return (
    <View
      style={[
        { width: size, height: size, borderRadius: size / 2 },
        colour ? [styles.dot, { backgroundColor: colour }] : styles.noColour,
      ]}
    />
  );
}

const styles = StyleSheet.create({
  box: { backgroundColor: '#E6EBED', overflow: 'hidden' },
  centre: { alignItems: 'center', justifyContent: 'center' },
  // Most paint is a white, and white on white has no edge.
  edge: { borderWidth: 1, borderColor: 'rgba(23, 25, 27, 0.12)' },
  dot: { borderWidth: 1, borderColor: 'rgba(23, 25, 27, 0.28)' },
  noColour: { borderWidth: 1.5, borderStyle: 'dashed', borderColor: '#7C868A' },
  name: { position: 'absolute', left: 13, right: 13, bottom: 13, alignSelf: 'flex-start' },
  scrim: { backgroundColor: TILE_SCRIM, borderRadius: 8, paddingHorizontal: 8, paddingVertical: 4 },
  nameText: { fontSize: Typography.body, fontWeight: Typography.semibold },
});
