import { useRef } from 'react';
import { Platform, type LayoutChangeEvent, type NativeScrollEvent, type NativeSyntheticEvent, type ScrollView } from 'react-native';

/** How far in from an end the fade reaches. */
const REACH = 48;

/**
 * Fades the ends of a row that scrolls sideways, instead of cutting a pill in
 * half. Each side fades by how much is hidden past it, up to `REACH`, so a side
 * with nothing more to see is never dimmed.
 *
 * It is a browser's mask, set straight on the row: redrawing the pills for every
 * step of a scroll is work for nothing. A native build keeps the plain edge.
 */
export function useEdgeFade() {
  const row = useRef<ScrollView>(null);
  const size = useRef({ x: 0, view: 0, content: 0 }).current;
  function draw() {
    if (Platform.OS !== 'web' || !row.current) return;
    const node = (row.current as unknown as { getScrollableNode?: () => HTMLElement }).getScrollableNode?.();
    if (!node?.style) return;
    const { left, right } = fadeEnds(size);
    const mask = left || right
      ? `linear-gradient(90deg, transparent, #000 ${left}px, #000 calc(100% - ${right}px), transparent)`
      : '';
    node.style.setProperty('-webkit-mask-image', mask);
    node.style.setProperty('mask-image', mask);
  }
  return {
    row,
    size,
    onScroll: (e: NativeSyntheticEvent<NativeScrollEvent>) => { size.x = e.nativeEvent.contentOffset.x; draw(); },
    onLayout: (e: LayoutChangeEvent) => { size.view = e.nativeEvent.layout.width; draw(); },
    onContentSizeChange: (width: number) => { size.content = width; draw(); },
  };
}

/** How much of each end is faded, in points. */
export function fadeEnds({ x, view, content }: { x: number; view: number; content: number }) {
  if (!view) return { left: 0, right: 0 };
  const within = (hidden: number) => Math.round(Math.min(REACH, Math.max(0, hidden)));
  return { left: within(x), right: within(content - view - x) };
}
