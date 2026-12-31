import React from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';

import { Text } from '@snag/app-core/components/Text';
import { Colors, Typography } from '@snag/app-core/constants/theme';
import { useEdgeInsets } from '@snag/app-core/hooks/useEdgeInsets';
import { useKeyboardInset } from '@snag/app-core/hooks/useKeyboardInset';

import type { Picture } from '../lib/record';
import PictureView from './PictureView';
import { CircleButton, GUTTER, LinkButton } from './RecordParts';

/**
 * A page under a picture: a room, an item, the whole house, a shut-off.
 *
 * `modal` draws it as a card over the page it was opened from, with an x at the
 * top right in place of Back; pressing the page behind closes it too. Its route
 * has to be a transparent one (`navigation/index.tsx`), or there is nothing
 * behind it to see.
 */
export default function PicturePage({
  picture, url, hero, onPicture, pictureLabel, title, detail, onDetail, onEdit, editLabel = 'Edit', footer,
  refreshing = false, onRefresh, onBack, modal = false, children,
}: {
  picture: Picture;
  url?: string | null;
  /** Drawn in the picture's place: a document's page. */
  hero?: React.ReactNode;
  onPicture?: () => void;
  pictureLabel?: string;
  title: string;
  detail?: string | null;
  /** Makes the detail a way in: an item's room, said under its name. */
  onDetail?: () => void;
  onEdit?: () => void;
  editLabel?: string;
  footer?: React.ReactNode;
  refreshing?: boolean;
  onRefresh?: () => void;
  onBack?: () => void;
  modal?: boolean;
  children?: React.ReactNode;
}) {
  const navigation = useNavigation();
  const keyboard = useKeyboardInset();
  const edge = useEdgeInsets();
  const close = onBack ?? (() => navigation.goBack());
  const image = <PictureView picture={picture} url={url} iconSize={48} style={styles.fill} />;
  const page = (
    <View style={[styles.screen, modal && styles.card]}>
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
          {detail && onDetail ? (
            <LinkButton label={detail} onPress={onDetail} accessibilityLabel={`Open ${detail}`} />
          ) : detail ? <Text style={styles.detail}>{detail}</Text> : null}
          {children}
        </View>
      </ScrollView>
      {modal ? (
        <CircleButton icon="close" side="right" inCard onPress={close} accessibilityLabel="Close" />
      ) : (
        <CircleButton icon="chevron-left" side="left" onPress={close} accessibilityLabel="Back" />
      )}
      {onEdit ? (
        <CircleButton
          icon="edit" side="right" second={modal} inCard={modal} onPress={onEdit} accessibilityLabel={editLabel}
        />
      ) : null}
      {footer}
    </View>
  );
  if (!modal) return page;
  return (
    <View style={[styles.over, { paddingTop: edge.top + 28 }]} accessibilityViewIsModal>
      {/* The x is the way out a screen reader is told about; this is the same one. */}
      <Pressable
        style={StyleSheet.absoluteFill}
        onPress={close}
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        focusable={false}
        testID="behind"
      />
      {page}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Colors.background },
  over: { flex: 1, backgroundColor: Colors.scrim },
  card: { borderTopLeftRadius: 28, borderTopRightRadius: 28, overflow: 'hidden' },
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
