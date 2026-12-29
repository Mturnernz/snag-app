import React, { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  Animated, Dimensions, PanResponder, Platform, Pressable, StyleSheet, View,
  type GestureResponderEvent, type ViewStyle,
} from 'react-native';

import { Colors, Shadow } from '@snag/app-core/constants/theme';

import { gridSlots, moveKey, slotAt, type OrderedRoom } from '../lib/roomOrder';

/** How long a room is held before it lifts. */
export const HOLD_MS = 400;
const ROW_GAP = 20;
/** Half the space between two tiles; the grid is pulled out by it at each side. */
const SIDE = 6;
/** This close to the top or foot of the screen, the page scrolls under a held room. */
const EDGE = 150;
const SCROLL_STEP = 9;

interface Props<T extends OrderedRoom> {
  rooms: T[];
  /** What a tile draws, across the page or at half its width. */
  renderRoom: (room: T, across: boolean) => ReactNode;
  labelOf: (room: T) => string;
  /** Whether this room, coming first, is drawn across the page. */
  isWide: (room: T) => boolean;
  /** How much taller the wide picture is than an ordinary one. */
  wideExtra: number;
  onOpen: (room: T) => void;
  onReorder: (keys: string[]) => void;
  /** True while a room is held, so the page can stop scrolling under the finger. */
  onDragChange: (dragging: boolean) => void;
  /** Scrolls the page, and answers how far it actually went. */
  scrollBy: (dy: number) => number;
  /** The tile after the last room. It is never moved. */
  last: ReactNode;
}

interface Drag {
  key: string;
  /** Where in the tile the finger is. */
  grip: { x: number; y: number };
  /** The grid's corner on the screen, once measured. */
  origin: { x: number; y: number } | null;
  finger: { x: number; y: number };
  moving: boolean;
}

/**
 * The rooms, and a way to put them in another order: hold one until it lifts,
 * move it, and let go. The others make way as it goes.
 *
 * Hand-rolled on `PanResponder`, like the photo viewer. **Every tile stays
 * mounted, in the same place in the tree, until the finger is up**: a touch
 * belongs to the element it started on, and moving that element stops the
 * browser delivering the rest of the gesture. So while a room is held the tiles
 * are placed by position, and only letting go reorders them.
 */
export default function RoomGrid<T extends OrderedRoom>(props: Props<T>) {
  const { rooms, renderRoom, labelOf, isWide, wideExtra, onOpen, last } = props;
  const grid = useRef<View>(null);
  const width = useRef(0);
  const small = useRef(0);
  const drag = useRef<Drag | null>(null);
  const at = useRef(new Animated.ValueXY()).current;
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);
  const [held, setHeld] = useState<string | null>(null);
  const [order, setOrder] = useState<string[]>([]);

  const keys = rooms.map((room) => room.key);
  // A room that arrives while one is held goes last until the finger is up.
  const live = held ? [...order.filter((k) => keys.includes(k)), ...keys.filter((k) => !order.includes(k))] : keys;
  const wideIn = (list: string[]) => {
    const room = rooms.find((one) => one.key === list[0]);
    return !!room && isWide(room);
  };
  const slotsFor = (list: string[]) => gridSlots(
    list.length + 1, wideIn(list), width.current, small.current, small.current + wideExtra, ROW_GAP,
  );

  // The pan responder is made once and reads this render through a ref.
  const latest = useRef({ props, live, slotsFor });
  latest.current = { props, live, slotsFor };

  const stopTouch = useRef((e: Event) => {
    if (drag.current && e.cancelable) e.preventDefault();
  }).current;

  function follow() {
    const now = drag.current;
    if (!now?.origin) return;
    const x = now.finger.x - now.origin.x;
    const y = now.finger.y - now.origin.y;
    at.setValue({ x: x - now.grip.x, y: y - now.grip.y });
    const list = latest.current.live;
    // The tile after the last room is not somewhere to put one.
    const to = slotAt(latest.current.slotsFor(list).slice(0, list.length), x, y);
    if (list.indexOf(now.key) !== to) {
      const next = moveKey(list, now.key, to);
      latest.current.live = next;
      setOrder(next);
    }
  }

  function nudge() {
    const now = drag.current;
    if (!now?.origin || !now.moving) return;
    const foot = Dimensions.get('window').height - EDGE;
    const way = now.finger.y < EDGE ? -SCROLL_STEP : now.finger.y > foot ? SCROLL_STEP : 0;
    if (!way) return;
    const went = latest.current.props.scrollBy(way);
    if (!went) return;
    now.origin.y -= went;
    follow();
  }

  function lift(key: string, e: GestureResponderEvent) {
    if (!width.current || !small.current || keys.length < 2 || drag.current) return;
    const slot = slotsFor(keys)[keys.indexOf(key)];
    const { pageX, pageY } = e.nativeEvent;
    const now: Drag = {
      key, grip: { x: width.current / 4, y: small.current / 2 }, origin: null, finger: { x: pageX, y: pageY }, moving: false,
    };
    drag.current = now;
    at.setValue({ x: slot.x, y: slot.y });
    grid.current?.measureInWindow((x, y) => {
      if (drag.current !== now) return;
      now.origin = { x, y };
      // The wide one is drawn at the ordinary size once held, so it is held by its middle.
      if (slot.w < width.current) now.grip = { x: now.finger.x - x - slot.x, y: now.finger.y - y - slot.y };
      follow();
    });
    setOrder(keys);
    setHeld(key);
    holdPage(true, stopTouch);
    timer.current = setInterval(nudge, 16);
    props.onDragChange(true);
  }

  function land(keep: boolean) {
    const now = drag.current;
    if (!now) return;
    drag.current = null;
    if (timer.current) clearInterval(timer.current);
    holdPage(false, stopTouch);
    const { props: mine, live: list } = latest.current;
    mine.onDragChange(false);
    if (keep && list.join() !== mine.rooms.map((room) => room.key).join()) mine.onReorder(list);
    setHeld(null);
  }

  // Leaving mid-hold must not leave the page unable to scroll.
  useEffect(() => () => {
    if (timer.current) clearInterval(timer.current);
    if (drag.current) holdPage(false, stopTouch);
  }, []);

  const pan = useMemo(() => {
    const take = () => {
      if (drag.current) drag.current.moving = true;
      return !!drag.current;
    };
    return PanResponder.create({
      onStartShouldSetPanResponder: () => false,
      onMoveShouldSetPanResponder: take,
      onMoveShouldSetPanResponderCapture: take,
      onPanResponderTerminationRequest: () => false,
      onPanResponderMove: (_e, gesture) => {
        if (!drag.current) return;
        drag.current.finger = { x: gesture.moveX, y: gesture.moveY };
        follow();
      },
      onPanResponderRelease: () => land(true),
      onPanResponderTerminate: () => land(false),
    });
  }, []);

  const slots = held ? slotsFor(live) : [];
  const foot = slots[slots.length - 1];

  return (
    <View
      ref={grid}
      collapsable={false}
      onLayout={(e) => { width.current = e.nativeEvent.layout.width; }}
      style={[styles.grid, foot && { height: foot.y + foot.h }]}
      {...pan.panHandlers}
    >
      {rooms.map((room, i) => {
        const mine = held === room.key;
        const place = live.indexOf(room.key);
        const across = !mine && place === 0 && isWide(room);
        const slot = slots[place];
        return (
          <Animated.View
            key={room.key}
            onLayout={(e) => {
              if (drag.current) return;
              const { height } = e.nativeEvent.layout;
              small.current = i === 0 && isWide(room) ? height - wideExtra : height;
            }}
            style={[
              styles.tile,
              across && styles.across,
              slot && (mine
                ? [styles.placed, styles.held, { width: slot.w < width.current ? slot.w : width.current / 2 },
                  { transform: at.getTranslateTransform() }]
                : [styles.placed, MAKE_WAY, { left: slot.x, top: slot.y, width: slot.w }]),
            ]}
          >
            <Pressable
              onPress={() => onOpen(room)}
              onLongPress={(e) => lift(room.key, e)}
              // Held and let go without moving: the pan responder never had it.
              onPressOut={() => { if (drag.current && !drag.current.moving) land(false); }}
              delayLongPress={HOLD_MS}
              style={[NO_SELECT, mine && styles.heldTile]}
              accessibilityRole="button"
              accessibilityLabel={labelOf(room)}
              accessibilityHint="Press and hold to move this room"
              accessibilityActions={[{ name: 'earlier', label: 'Move earlier' }, { name: 'later', label: 'Move later' }]}
              onAccessibilityAction={(e) => {
                const to = i + (e.nativeEvent.actionName === 'earlier' ? -1 : 1);
                if (to >= 0 && to < keys.length) props.onReorder(moveKey(keys, room.key, to));
              }}
            >
              {renderRoom(room, across)}
            </Pressable>
          </Animated.View>
        );
      })}
      <View
        style={[
          styles.tile, rooms.length === 0 && styles.across,
          foot && [styles.placed, MAKE_WAY, { left: foot.x, top: foot.y, width: foot.w }],
        ]}
      >
        {last}
      </View>
    </View>
  );
}

/**
 * Stops the browser scrolling the page under a held room. `scrollEnabled` alone
 * does not: the touch began as an ordinary press on a page that scrolls.
 */
function holdPage(hold: boolean, stop: (e: Event) => void) {
  if (Platform.OS !== 'web' || typeof document === 'undefined') return;
  if (hold) document.addEventListener('touchmove', stop, { passive: false });
  else document.removeEventListener('touchmove', stop);
}

const web = (style: object): ViewStyle => (Platform.OS === 'web' ? (style as ViewStyle) : {});
/** A hold must not select the name or raise the phone's own menu. */
const NO_SELECT = web({ userSelect: 'none', WebkitUserSelect: 'none', WebkitTouchCallout: 'none' });
const still = Platform.OS === 'web' && typeof window !== 'undefined'
  && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
const MAKE_WAY = still ? {} : web({ transitionProperty: 'left, top', transitionDuration: '160ms' });

const styles = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap', marginHorizontal: -SIDE, rowGap: ROW_GAP },
  tile: { width: '50%', paddingHorizontal: SIDE },
  across: { width: '100%' },
  placed: { position: 'absolute' },
  held: { left: 0, top: 0, zIndex: 10 },
  // The room goes over others, and its name has to be readable there.
  heldTile: { backgroundColor: Colors.white, borderRadius: 18, ...Shadow.md },
});
