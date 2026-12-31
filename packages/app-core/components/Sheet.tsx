import React from 'react';
import { View, Modal, ScrollView, Pressable, StyleSheet } from 'react-native';
import { Text } from './Text';
import { useEdgeInsets } from '../hooks/useEdgeInsets';

import { Colors, Radius, Spacing, Typography, MIN_TOUCH_TARGET, ROW_INSET } from '../constants/theme';
import { useKeyboardInset } from '../hooks/useKeyboardInset';

interface Props {
  visible: boolean;
  title: string;
  /** Small line under the title: the supplier and amount, the room. */
  subtitle?: string | null;
  onClose: () => void;
  /** The word on the close control. "Cancel" when leaving discards, "Done" when nothing is pending. */
  closeLabel?: string;
  children: React.ReactNode;
  /** Pinned under the scroll — the one filled button, when there is one. */
  footer?: React.ReactNode;
  /** False while something inside is being dragged, so the sheet holds still under the finger. */
  scrollEnabled?: boolean;
}

/**
 * A V2 bottom sheet: plaster ground, grouped content, a grab handle, the title
 * on the left and the way out on the right in words.
 *
 * **The footer is the last flex child, never absolutely positioned**, for the
 * reason the snag page's Save bar is: a button that can overlap what it belongs
 * to is one people assume is not there. The keyboard inset is applied here with
 * `useKeyboardInset`, because `KeyboardAvoidingView` does nothing on the web
 * build people install.
 */
export default function Sheet({
  visible, title, subtitle, onClose, closeLabel = 'Cancel', children, footer, scrollEnabled = true,
}: Props) {
  const insets = useEdgeInsets();
  const keyboard = useKeyboardInset();

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose} accessibilityLabel="Close" />
      <View
        style={[
          styles.sheet,
          { marginBottom: keyboard, paddingBottom: (keyboard > 0 ? 0 : insets.bottom) + Spacing.lg },
        ]}
      >
        <View style={styles.grab} />
        <View style={styles.head}>
          <View style={styles.titles}>
            <Text style={styles.title} accessibilityRole="header">{title}</Text>
            {subtitle ? <Text style={styles.subtitle}>{subtitle}</Text> : null}
          </View>
          <Pressable
            onPress={onClose}
            style={styles.close}
            accessibilityRole="button"
            accessibilityLabel={closeLabel}
          >
            <Text style={styles.closeLabel}>{closeLabel}</Text>
          </Pressable>
        </View>
        <ScrollView
          keyboardShouldPersistTaps="handled"
          style={styles.scroll}
          contentContainerStyle={styles.content}
          scrollEnabled={scrollEnabled}
        >
          {children}
        </ScrollView>
        {footer ? <View style={styles.footer}>{footer}</View> : null}
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { ...StyleSheet.absoluteFillObject, backgroundColor: Colors.scrim },
  sheet: {
    // The app's column on a wide screen (AppColumn): a Modal is drawn over
    // the whole page, so the sheet keeps itself to the same width.
    width: '100%', maxWidth: 640, marginHorizontal: 'auto',
    position: 'absolute', left: 0, right: 0, bottom: 0,
    maxHeight: '92%',
    backgroundColor: Colors.background,
    borderTopLeftRadius: Radius.sheet, borderTopRightRadius: Radius.sheet,
    paddingHorizontal: Spacing.lg, paddingTop: Spacing.sm,
  },
  grab: { width: 36, height: 5, borderRadius: 3, backgroundColor: Colors.border, alignSelf: 'center' },
  head: { flexDirection: 'row', alignItems: ROW_INSET === 0 ? 'center' : 'flex-start', gap: Spacing.md, marginTop: Spacing.md, paddingHorizontal: 4 },
  titles: { flex: 1, minWidth: 0, gap: 4 },
  title: {
    fontSize: Typography.title2, lineHeight: 28, fontWeight: Typography.bold,
    color: Colors.textPrimary, letterSpacing: -0.3,
  },
  subtitle: { fontSize: Typography.body, color: Colors.textMuted, fontVariant: ['tabular-nums'] },
  close: { minHeight: MIN_TOUCH_TARGET, minWidth: MIN_TOUCH_TARGET, alignItems: 'flex-end', justifyContent: 'center', paddingLeft: Spacing.sm },
  closeLabel: { fontSize: Typography.body, color: Colors.primary },
  scroll: { marginTop: Spacing.lg },
  // The 4 at each side is room for a focused box's ring, which a scroller clips.
  content: { gap: Spacing.xl, paddingBottom: Spacing.lg, paddingHorizontal: Spacing.xs },
  footer: { paddingTop: Spacing.sm, gap: Spacing.sm, paddingHorizontal: ROW_INSET === 0 ? Spacing.xs : 0 },
});
