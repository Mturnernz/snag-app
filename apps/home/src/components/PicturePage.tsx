import React from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';

import { Text } from '@snag/app-core/components/Text';
import { Colors, Typography } from '@snag/app-core/constants/theme';
import { useKeyboardInset } from '@snag/app-core/hooks/useKeyboardInset';

import type { Picture } from '../lib/record';
import PictureView from './PictureView';
import { CircleButton, GUTTER } from './RecordParts';

/** A page under a picture: a room, an item, the whole house, a shut-off. */
export default function PicturePage({
  picture, url, hero, onPicture, pictureLabel, title, detail, onEdit, editLabel = 'Edit', footer,
  refreshing = false, onRefresh, onBack, children,
}: {
  picture: Picture;
  url?: string | null;
  /** Drawn in the picture's place: a document's page. */
  hero?: React.ReactNode;
  onPicture?: () => void;
  pictureLabel?: string;
  title: string;
  detail?: string | null;
  onEdit?: () => void;
  editLabel?: string;
  footer?: React.ReactNode;
  refreshing?: boolean;
  onRefresh?: () => void;
  onBack?: () => void;
  children?: React.ReactNode;
}) {
  const navigation = useNavigation();
  const keyboard = useKeyboardInset();
  const image = <PictureView picture={picture} url={url} iconSize={48} style={styles.fill} />;
  return (
    <View style={styles.screen}>
      <ScrollView
        contentContainerStyle={[styles.scroll, keyboard > 0 && { paddingBottom: keyboard + GUTTER }]}
        keyboardShouldPersistTaps="handled"
        refreshControl={onRefresh ? (
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={Colors.primary} />
        ) : undefined}
      >
        {hero ?? (
          <View style={styles.hero}>
            {onPicture ? (
              <Pressable
                onPress={onPicture}
                style={styles.fill}
                accessibilityRole="imagebutton"
                accessibilityLabel={pictureLabel ?? 'Open this photo'}
              >
                {image}
              </Pressable>
            ) : image}
          </View>
        )}
        <View style={styles.body}>
          <Text style={styles.title} accessibilityRole="header">{title}</Text>
          {detail ? <Text style={styles.detail}>{detail}</Text> : null}
          {children}
        </View>
      </ScrollView>
      <CircleButton
        icon="chevron-left"
        side="left"
        onPress={onBack ?? (() => navigation.goBack())}
        accessibilityLabel="Back"
      />
      {onEdit ? <CircleButton icon="edit" side="right" onPress={onEdit} accessibilityLabel={editLabel} /> : null}
      {footer}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Colors.background },
  scroll: { paddingBottom: 40, flexGrow: 1 },
  hero: { height: 286 },
  fill: { flex: 1 },
  body: {
    flexGrow: 1, marginTop: -28, paddingTop: 24, paddingHorizontal: GUTTER,
    borderTopLeftRadius: 28, borderTopRightRadius: 28, backgroundColor: Colors.background,
  },
  title: { fontSize: 30, lineHeight: 35, letterSpacing: -0.6, fontWeight: Typography.bold, color: Colors.textPrimary },
  detail: { fontSize: 16, lineHeight: 22, color: Colors.textMuted, marginTop: 4 },
});
