import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { View } from 'react-native';

import {
  readRecordsView, rememberRecordsView, roomInView, scrollToRoom, type RecordsView, type RoomSpot,
} from '../lib/recordsView';
import { turnRooms, type Playing, type TurnRoom } from '../lib/turnRooms';

interface Page {
  scroll: { y: number; view: number; content: number };
  scrollTo: (y: number) => void;
  sideOf: (key: string) => string;
}
type Parts = Partial<Record<'whole' | 'picture', View | null>>;

/** A view that never answers must not leave both on the page. */
const MEASURE_MS = 150;
const measure = (view: View | null | undefined) => new Promise<{ y: number; h: number } | null>((resolve) => {
  if (!view?.measureInWindow) return resolve(null);
  setTimeout(() => resolve(null), MEASURE_MS);
  view.measureInWindow((_x, y, _w, h) => resolve({ y, h }));
});

/**
 * Cards or a list, and the change between them.
 *
 * **The room somebody is looking at stays the one they are looking at**, both
 * ways: the page is never sent back to its top. Changing back without having
 * scrolled returns to exactly where it was.
 *
 * While it changes both views are on the page, the one coming in with no height,
 * so that where each of its rooms will be can be measured before it is shown.
 */
export function useRecordsView(page: Page) {
  const [view, setView] = useState<RecordsView>('cards');
  /** The view being left, while the two change over. */
  const [leaving, setLeaving] = useState<RecordsView | null>(null);
  const latest = useRef(page);
  latest.current = page;

  const frame = useRef<View>(null);
  const header = useRef<View>(null);
  const cardsRoot = useRef<View>(null);
  const listRoot = useRef<View>(null);
  const parts = useRef({ cards: new Map<string, Parts>(), list: new Map<string, Parts>() });
  /** Where the page was before the last change, and where that put it. */
  const back = useRef<{ from: number; to: number } | null>(null);
  const landing = useRef<number | null>(null);
  const playing = useRef<Playing | null>(null);

  useEffect(() => {
    void readRecordsView().then(setView);
  }, []);

  const spot = useCallback((which: RecordsView) => (key: string, part: 'whole' | 'picture') => (el: View | null) => {
    const held = parts.current[which].get(key) ?? {};
    held[part] = el;
    if (held.whole || held.picture) parts.current[which].set(key, held);
    else parts.current[which].delete(key);
  }, []);

  /** Another home, or a search, has taken the rooms off the page. */
  const stop = useCallback(() => {
    playing.current?.remove();
    playing.current = null;
    landing.current = null;
    back.current = null;
    setLeaving(null);
  }, []);
  useEffect(() => () => { playing.current?.remove(); }, []);

  function change() {
    if (leaving) return;
    const to = view === 'cards' ? 'list' : 'cards';
    void rememberRecordsView(to);
    setLeaving(view);
    setView(to);
  }

  useEffect(() => {
    if (!leaving) return;
    let live = true;
    const roots = { cards: cardsRoot, list: listRoot };
    void (async () => {
      const { scroll } = latest.current;
      const [top, was, comes] = await Promise.all([
        measure(frame.current), measure(roots[leaving].current), measure(roots[view].current),
      ]);
      const spotsOf = async (which: RecordsView): Promise<RoomSpot[]> => (await Promise.all(
        [...parts.current[which]].map(async ([key, one]) => {
          const at = await measure(one.whole);
          return at && top ? { key, y: at.y - top.y + scroll.y, h: at.h } : null;
        }),
      )).filter((one): one is RoomSpot => !!one);
      const [here, there] = await Promise.all([spotsOf(leaving), spotsOf(view)]);
      if (!live) return;

      const from = scroll.y;
      const content = scroll.content - (was?.h ?? 0) + (comes?.h ?? 0);
      const unmoved = back.current && Math.abs(back.current.to - from) < 2;
      const to = unmoved ? back.current!.from
        : from <= 0 ? 0
          : scrollToRoom(there, roomInView(here, from, scroll.view, scroll.content), scroll.view, content);
      back.current = { from, to };
      landing.current = to;

      const both = (which: RecordsView): TurnRoom[] => [...parts.current[which]].flatMap(([key, one]) => (
        one.whole && one.picture ? [{ key, whole: one.whole, picture: one.picture }] : []));
      if (turnRooms && frame.current && cardsRoot.current && listRoot.current) {
        try {
          playing.current = turnRooms({
            frame: frame.current,
            header: header.current,
            cards: { root: cardsRoot.current, rooms: both('cards') },
            list: { root: listRoot.current, rooms: both('list') },
            toList: view === 'list',
            from,
            to,
            sideOf: latest.current.sideOf,
          });
          await playing.current?.done;
        } catch (err) {
          // The view still changes: only the way there is lost.
          console.error('Could not play the change of view:', err);
        }
      }
      if (live) setLeaving(null);
    })();
    return () => { live = false; };
  }, [leaving, view]);

  // Scrolled before the page is painted, and only then are the boxes taken away.
  useLayoutEffect(() => {
    if (leaving) return;
    if (landing.current !== null) latest.current.scrollTo(landing.current);
    landing.current = null;
    playing.current?.remove();
    playing.current = null;
  }, [leaving]);

  return { view, leaving, change, stop, spot, frame, header, cardsRoot, listRoot };
}
