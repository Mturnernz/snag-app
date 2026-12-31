import { useEffect, useRef, useState, type RefObject } from 'react';
import type { View } from 'react-native';

/**
 * Whether something can be seen. Always, where nothing can say: a native build
 * and a browser without `IntersectionObserver`. `now` is the answer at the
 * moment it is asked, for work that waited its turn.
 */
export function useOnScreen(ref: RefObject<View | null>): { seen: boolean; now: () => boolean } {
  const watching = typeof IntersectionObserver !== 'undefined';
  const [seen, setSeen] = useState(!watching);
  const current = useRef(!watching);
  useEffect(() => {
    if (!watching || !ref.current) return undefined;
    const observer = new IntersectionObserver((entries) => {
      current.current = entries[entries.length - 1].isIntersecting;
      setSeen(current.current);
    });
    observer.observe(ref.current as unknown as Element);
    return () => {
      current.current = false;
      observer.disconnect();
    };
  }, [ref, watching]);
  return { seen, now: useRef(() => current.current).current };
}
