import React, { useEffect, useRef } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';

import Icon, { type IconName } from '@snag/app-core/components/Icon';
import { Text } from '@snag/app-core/components/Text';
import { Colors, MIN_TOUCH_TARGET, Spacing, Typography } from '@snag/app-core/constants/theme';
import { useEdgeInsets } from '@snag/app-core/hooks/useEdgeInsets';
import { useHousehold } from '@snag/app-core/hooks/useHousehold';

import { useEdgeFade } from '../hooks/useEdgeFade';
import { useVehicles } from '../hooks/useVehicles';
import { hasOwnPlace } from '../lib/vehicles';
import type { Picture } from '../lib/record';
import { dueNow, overdue } from '../lib/upkeep';
import type { Snag } from '../types';
import PictureView, { FinishDot } from './PictureView';

/** The page's own gutter. */
export const GUTTER = 20;

/** Icon tile at the start of a row, the size a photo would be. */
export const iconPicture = (icon: IconName): Picture => ({
  path: null, drawing: null, colour: null, colourName: null, icon,
});

/** What hangs under a row starts where its words do. */
export const PAPERS_UNDER_ROW = { marginLeft: 76 };

/** One line of a list: a picture, a name, a fact under it and a chevron. */
export function RecordRow({
  picture, url, lead, title, detail, onPress, accessibilityLabel, accessory, selected, tag, struck, amount, under,
}: {
  picture?: Picture | null;
  url?: string | null;
  /** Drawn in place of `picture`. */
  lead?: React.ReactNode;
  title: string;
  detail?: React.ReactNode;
  /** A line of its own after the detail, so a long detail never hides it. */
  under?: React.ReactNode;
  onPress?: () => void;
  accessibilityLabel?: string;
  /** A control after the words. A sibling of the row's own tap, never inside it. */
  accessory?: React.ReactNode;
  /** In a list somebody ticks: a round mark in place of the chevron. */
  selected?: boolean;
  /** What the row is about, in a pill at its end in place of the chevron. Part of the row's own tap. */
  tag?: { name: string; more: number } | null;
  /** Money, at the end of the row in place of the chevron. It is never cut. */
  amount?: string | null;
  /** Got, or done with. */
  struck?: boolean;
}) {
  const body = (
    <>
      {lead ?? (picture?.finish ? (
        <View style={[styles.thumb, styles.finish]}><FinishDot colour={picture.colour} size={28} /></View>
      ) : picture ? <PictureView picture={picture} url={url} style={styles.thumb} /> : null)}
      <View style={styles.words}>
        <Text style={[styles.title, struck && styles.struck]} numberOfLines={2}>{title}</Text>
        {detail ? <Text style={styles.detail} numberOfLines={2}>{detail}</Text> : null}
        {under ? <Text style={styles.detail} numberOfLines={1}>{under}</Text> : null}
      </View>
      {tag ? (
        <View style={styles.tag}>
          <Text style={[styles.tagText, styles.tagName]} numberOfLines={1}>{tag.name}</Text>
          {tag.more > 0 ? <Text style={styles.tagText}>{`+${tag.more}`}</Text> : null}
        </View>
      ) : null}
      {amount ? <Text style={styles.amount} numberOfLines={1}>{amount}</Text> : null}
      {selected !== undefined ? (
        <View style={[styles.mark, selected && styles.markOn]}>
          {selected ? <Icon name="check" size={18} color={Colors.white} /> : null}
        </View>
      ) : onPress && !accessory && !tag && !amount ? <Icon name="chevron-right" size={18} color={Colors.textPrimary} /> : null}
    </>
  );
  return (
    <View style={styles.row}>
      {onPress ? (
        <Pressable
          onPress={onPress}
          style={styles.rowTap}
          accessibilityRole={selected === undefined ? 'button' : 'checkbox'}
          accessibilityState={selected === undefined ? undefined : { checked: selected }}
          accessibilityLabel={accessibilityLabel ?? title}
        >
          {body}
        </Pressable>
      ) : <View style={styles.rowTap}>{body}</View>}
      {accessory}
    </View>
  );
}

/** A heading and what is under it, below a line. */
export function Section({ title, action, first = false, children }: {
  title: string; action?: React.ReactNode; first?: boolean; children?: React.ReactNode;
}) {
  return (
    <View style={[styles.section, first && styles.sectionFirst]}>
      <View style={styles.sectionHead}>
        <Text style={styles.sectionTitle} accessibilityRole="header">{title}</Text>
        {action}
      </View>
      {children}
    </View>
  );
}

/** The green words that do something small: *Add a fact*, *Choose a type*. */
export function LinkButton({ label, onPress, colour, accessibilityLabel }: {
  label: string; onPress: () => void; colour?: string; accessibilityLabel?: string;
}) {
  return (
    <Pressable
      onPress={onPress}
      style={styles.link}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
    >
      <Text style={[styles.linkText, colour ? { color: colour } : null]}>{label}</Text>
    </Pressable>
  );
}

export function SolidButton({ label, icon, onPress, full, disabled, accessibilityLabel }: {
  label: string; icon?: IconName; onPress: () => void; full?: boolean; disabled?: boolean;
  accessibilityLabel?: string;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      style={[
        styles.solid, full && styles.full,
        disabled && styles.solidOff,
      ]}
      accessibilityRole="button"
      accessibilityState={{ disabled: !!disabled }}
      accessibilityLabel={accessibilityLabel ?? label}
    >
      {icon ? <Icon name={icon} size={20} color={disabled ? Colors.textMuted : Colors.white} /> : null}
      <Text style={[styles.solidText, disabled && styles.solidTextOff]}>{label}</Text>
    </Pressable>
  );
}

export function OutlineButton({ label, icon, full, onPress, disabled, accessibilityLabel }: {
  label: string; icon?: IconName; full?: boolean; onPress: () => void; disabled?: boolean; accessibilityLabel?: string;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      style={[styles.outline, full && styles.full]}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
    >
      {icon ? <Icon name={icon} size={20} color={Colors.textPrimary} /> : null}
      <Text style={styles.outlineText}>{label}</Text>
    </Pressable>
  );
}

/** When something is due: red once it is late, dark gold within the week, quiet otherwise. */
export function DueText({ job, children }: { job: Snag; children: React.ReactNode }) {
  const colour = overdue(job) ? Colors.danger : dueNow(job) ? Colors.due.soonFg : null;
  return <Text style={colour ? { color: colour, fontWeight: Typography.semibold } : null}>{children}</Text>;
}

/** A round outlined button beside the pill at the top of a tab. */
export function RoundButton({ icon, onPress, accessibilityLabel }: {
  icon: IconName; onPress: () => void; accessibilityLabel: string;
}) {
  return (
    <Pressable onPress={onPress} style={styles.round} accessibilityRole="button" accessibilityLabel={accessibilityLabel}>
      <Icon name={icon} size={22} color={Colors.textPrimary} />
    </Pressable>
  );
}

/** The green pill with a camera, at the top of each tab. */
export function PillButton({ label, onPress, onLongPress, disabled }: {
  label: string; onPress: () => void; onLongPress?: () => void; disabled?: boolean;
}) {
  return (
    <Pressable
      onPress={onPress}
      onLongPress={onLongPress}
      disabled={disabled}
      style={styles.addPill}
      accessibilityRole="button"
      accessibilityLabel={label}
    >
      <Icon name="camera" size={22} color={Colors.white} />
      <Text style={styles.addPillText}>{label}</Text>
    </Pressable>
  );
}

/** What can be added is the same three things everywhere (`useAdd`). */
export const AddPill = ({ onPress }: { onPress: () => void }) => <PillButton label="Add" onPress={onPress} />;

export const chipWrap = { flexDirection: 'row', flexWrap: 'wrap', gap: 8 } as const;

/** The round tick at the end of a row, beside the row's own tap. */
export function Tick({ on = false, onPress, accessibilityLabel }: {
  on?: boolean; onPress: () => void; accessibilityLabel: string;
}) {
  return (
    <Pressable
      onPress={onPress}
      style={styles.tick}
      accessibilityRole="checkbox"
      accessibilityState={{ checked: on }}
      accessibilityLabel={accessibilityLabel}
    >
      <View style={[styles.mark, on && styles.markOn]}>
        {on ? <Icon name="check" size={18} color={Colors.white} /> : null}
      </View>
    </Pressable>
  );
}

/**
 * Your homes along the top, then your boats, cars and caravans. Absent while
 * there is only one, unless the page can add another. `homesOnly` on a page
 * that is about a home's own dates.
 *
 * The ends fade where there is more to see, and the one showing is brought into
 * view, so a caravan at the far end is never chosen and out of sight.
 */
export function HomeChips({ flush = false, homesOnly = false, onAdd }: {
  flush?: boolean; homesOnly?: boolean;
  /** Draws a plus after the last one. It stays in view when the rest scroll. */
  onAdd?: () => void;
}) {
  const { properties, activeProperty, setActiveProperty } = useHousehold();
  const { vehicles, vehicle, show } = useVehicles();
  const chips = [
    ...properties.map((home) => ({
      id: home.id,
      name: home.name,
      on: home.id === activeProperty?.id && (homesOnly || !vehicle || hasOwnPlace(vehicle)),
      press: () => {
        if (!homesOnly) show(null);
        if (home.id !== activeProperty?.id) setActiveProperty(home.id);
      },
    })),
    ...(homesOnly ? [] : vehicles.filter((one) => !hasOwnPlace(one)).map((one) => ({
      id: one.id, name: one.name ?? '', on: one.id === vehicle?.id, press: () => show(one),
    }))),
  ];
  const fade = useEdgeFade();
  const places = useRef(new Map<string, { x: number; width: number }>()).current;
  const shown = chips.find((one) => one.on)?.id;
  const reveal = (id: string | undefined, animated: boolean) => {
    const at = id ? places.get(id) : undefined;
    const { view, content } = fade.size;
    if (!at || !view || content <= view) return;
    const x = Math.max(0, Math.min(at.x - (view - at.width) / 2, content - view));
    fade.row.current?.scrollTo({ x, animated });
  };
  // Animated only once the row has been seen where it was.
  useEffect(() => reveal(shown, true), [shown]); // eslint-disable-line react-hooks/exhaustive-deps
  if (chips.length < 2 && !onAdd) return null;
  const row = (
    <ScrollView
      ref={fade.row}
      horizontal
      scrollEventThrottle={16}
      onScroll={fade.onScroll}
      onLayout={(e) => { fade.onLayout(e); reveal(shown, false); }}
      onContentSizeChange={(width) => { fade.onContentSizeChange(width); reveal(shown, false); }}
      showsHorizontalScrollIndicator={false}
      style={[styles.chips, flush && styles.chipsOut]}
      contentContainerStyle={[styles.chipsRow, flush && styles.chipsFlush, onAdd && styles.chipsBeforeAdd]}
      accessibilityLabel="Your records"
    >
      {chips.map(({ id, name, on, press }) => (
        <Pressable
          key={id}
          onPress={() => { if (!on) press(); }}
          onLayout={(e) => {
            const { x, width } = e.nativeEvent.layout;
            places.set(id, { x, width });
            if (id === shown) reveal(id, false);
          }}
          style={[styles.chip, on && styles.chipOn]}
          accessibilityRole="button"
          accessibilityState={{ selected: on }}
        >
          <Text style={[styles.chipText, on && styles.chipTextOn]} numberOfLines={1}>{name}</Text>
        </Pressable>
      ))}
    </ScrollView>
  );
  if (!onAdd) return row;
  return (
    <View style={styles.chipsAndAdd}>
      {row}
      <Pressable
        onPress={onAdd}
        style={[styles.round, styles.chipAdd]}
        accessibilityRole="button"
        accessibilityLabel="Add a house, boat, car or caravan"
      >
        <Icon name="add" size={22} color={Colors.textPrimary} />
      </Pressable>
    </View>
  );
}

/**
 * A round white button over a picture. `second` stands one in from the side, and
 * `inCard` is a picture that does not reach the top of the glass.
 */
export function CircleButton({ icon, onPress, side, second = false, inCard = false, accessibilityLabel }: {
  icon: IconName; onPress: () => void; side: 'left' | 'right'; second?: boolean; inCard?: boolean;
  accessibilityLabel: string;
}) {
  const edge = useEdgeInsets();
  return (
    <Pressable
      onPress={onPress}
      style={[
        styles.circle, { top: (inCard ? 0 : edge.top) + 12 },
        side === 'left' ? styles.circleLeft : second ? styles.circleSecond : styles.circleRight,
      ]}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
    >
      <Icon name={icon} size={24} color={Colors.textPrimary} />
    </Pressable>
  );
}

/** The bar at the foot of a page: what can be added, and the one filled button. */
export function Foot({ hint, children }: { hint?: string; children: React.ReactNode }) {
  const edge = useEdgeInsets();
  return (
    <View style={[styles.foot, { paddingBottom: edge.bottom }]}>
      <Text style={styles.footHint}>{hint ?? ''}</Text>
      {children}
    </View>
  );
}

/** The Add button on a page with a foot. It is the same three choices everywhere (`useAdd`). */
export function AddFoot({ onPress }: { onPress: () => void }) {
  return (
    <Foot hint="Items, documents or notes">
      <SolidButton label="Add" onPress={onPress} />
    </Foot>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md },
  rowTap: {
    flex: 1, minWidth: 0, minHeight: 64, paddingVertical: 6,
    flexDirection: 'row', alignItems: 'center', gap: 14,
  },
  thumb: { width: 62, height: 52, borderRadius: 12 },
  finish: { alignItems: 'center', justifyContent: 'center' },
  words: { flex: 1, minWidth: 0 },
  title: { fontSize: 16, lineHeight: 21, fontWeight: Typography.semibold, color: Colors.textPrimary },
  struck: { textDecorationLine: 'line-through', color: Colors.textMuted },
  detail: { fontSize: 14, lineHeight: 19, color: Colors.textMuted },
  tag: {
    flexDirection: 'row', alignItems: 'center', gap: 5, flexShrink: 0, maxWidth: 124, minHeight: 32,
    paddingHorizontal: 12, borderRadius: 16, backgroundColor: Colors.well,
  },
  amount: { flexShrink: 0, fontSize: 16, lineHeight: 21, fontWeight: Typography.semibold, color: Colors.textPrimary },
  tagName: { flexShrink: 1 },
  tagText: { fontSize: 14, lineHeight: 19, fontWeight: Typography.medium, color: Colors.textPrimary },
  mark: {
    width: 30, height: 30, borderRadius: 15, borderWidth: 2, borderColor: '#7C868A',
    alignItems: 'center', justifyContent: 'center',
  },
  tick: { width: MIN_TOUCH_TARGET, height: MIN_TOUCH_TARGET, alignItems: 'center', justifyContent: 'center' },
  markOn: { backgroundColor: Colors.primary, borderColor: Colors.primary },
  section: { borderTopWidth: 1, borderTopColor: Colors.hairline, marginTop: GUTTER, paddingTop: GUTTER },
  sectionFirst: { borderTopWidth: 0, marginTop: 0 },
  sectionHead: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: Spacing.md, marginBottom: 6,
  },
  sectionTitle: { fontSize: 20, lineHeight: 26, fontWeight: Typography.bold, color: Colors.textPrimary },
  link: { minHeight: MIN_TOUCH_TARGET, justifyContent: 'center', alignSelf: 'flex-start' },
  linkText: { fontSize: 16, fontWeight: Typography.semibold, color: Colors.primary },
  solid: {
    flexDirection: 'row', gap: 8, backgroundColor: Colors.primary,
    minHeight: 50, paddingHorizontal: 21, borderRadius: 14, alignItems: 'center', justifyContent: 'center',
  },
  full: { alignSelf: 'stretch' },
  solidOff: { backgroundColor: '#E8ECEE' },
  solidText: { fontSize: 16, fontWeight: Typography.semibold, color: Colors.white },
  solidTextOff: { color: Colors.textMuted },
  outline: {
    flexDirection: 'row', gap: 8,
    minHeight: MIN_TOUCH_TARGET, paddingHorizontal: 15, borderRadius: 12, borderWidth: 1, borderColor: '#6B7478',
    alignItems: 'center', justifyContent: 'center',
  },
  outlineText: { fontSize: 16, fontWeight: Typography.semibold, color: Colors.textPrimary },
  addPill: {
    flexDirection: 'row', alignItems: 'center', gap: 7, height: MIN_TOUCH_TARGET, paddingLeft: 13, paddingRight: 16,
    borderRadius: MIN_TOUCH_TARGET / 2, backgroundColor: Colors.primary,
  },
  addPillText: { fontSize: 16, fontWeight: Typography.semibold, color: Colors.white },
  chips: { flexGrow: 0, flexShrink: 1 },
  chipsAndAdd: { flexDirection: 'row', alignItems: 'flex-start', paddingRight: 16 },
  chipsBeforeAdd: { paddingRight: 0 },
  chipAdd: { marginLeft: 8 },
  round: {
    width: MIN_TOUCH_TARGET, height: MIN_TOUCH_TARGET, borderRadius: MIN_TOUCH_TARGET / 2,
    alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: Colors.border,
  },
  chipsRow: { gap: 8, paddingHorizontal: 16, paddingBottom: 8 },
  // `flush` is inside a page's own gutter: out to the edges, so the row scrolls under them, and in again.
  chipsOut: { marginHorizontal: -GUTTER, marginTop: 14 },
  chipsFlush: { paddingHorizontal: GUTTER },
  chip: {
    minHeight: MIN_TOUCH_TARGET, paddingHorizontal: 16, borderRadius: MIN_TOUCH_TARGET / 2,
    backgroundColor: Colors.well, justifyContent: 'center', maxWidth: 240,
  },
  chipOn: { backgroundColor: Colors.selected },
  chipText: { fontSize: 16, fontWeight: Typography.semibold, color: Colors.textPrimary },
  chipTextOn: { color: Colors.onSelected },
  circle: {
    position: 'absolute', width: MIN_TOUCH_TARGET, height: MIN_TOUCH_TARGET, borderRadius: MIN_TOUCH_TARGET / 2,
    backgroundColor: Colors.white, alignItems: 'center', justifyContent: 'center', zIndex: 3,
    // It stays put while the page scrolls, so it needs an edge over white.
    shadowColor: Colors.black, shadowOpacity: 0.16, shadowRadius: 8, shadowOffset: { width: 0, height: 2 }, elevation: 4,
  },
  circleLeft: { left: 16 },
  circleRight: { right: 16 },
  circleSecond: { right: 16 + MIN_TOUCH_TARGET + 10 },
  foot: {
    flexDirection: 'row', alignItems: 'center', gap: Spacing.md, paddingHorizontal: GUTTER, paddingTop: 12,
    borderTopWidth: 1, borderTopColor: Colors.hairline, backgroundColor: Colors.background,
  },
  footHint: { flex: 1, minWidth: 0, fontSize: 14, lineHeight: 19, color: Colors.textMuted },
});
