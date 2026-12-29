import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { useHousehold } from '@snag/app-core/hooks/useHousehold';
import { useOnReturn } from '@snag/app-core/hooks/useOnReturn';
import { RETURN_RELOAD_MS } from '@snag/app-core/lib/foreground';
import { getFileUrls, getThings } from '@snag/app-core/lib/supabase';

import { documentsAt } from '../lib/documentsAt';
import type { HouseDocument, Thing } from '../types';

interface Navigation {
  addListener: (event: any, fn: () => void) => () => void;
  isFocused?: () => boolean;
}

/**
 * What a place holds, read when a page opens and each time it comes back.
 * `cover` picks the photos the page draws: signing every one in the house to
 * show six is a request that grows with the wrong thing. The rows are kept
 * before their photos are signed, never after.
 */
export function usePlace(
  navigation: Navigation,
  { cover, papers = false }: { cover?: (thing: Thing) => boolean; papers?: boolean } = {},
) {
  const { activeProperty } = useHousehold();
  const placeId = activeProperty?.id ?? null;
  const [things, setThings] = useState<Thing[] | null>(null);
  const [documents, setDocuments] = useState<HouseDocument[]>([]);
  const [urls, setUrls] = useState<Record<string, string>>({});
  const [failed, setFailed] = useState(false);

  const wanted = useRef(cover);
  wanted.current = cover;
  const seq = useRef(0);
  const reload = useCallback(async () => {
    if (!placeId) return;
    const mine = ++seq.current;
    try {
      const [rows, found] = await Promise.all([getThings(placeId), papers ? documentsAt(placeId) : []]);
      if (mine !== seq.current) return;
      setThings(rows);
      setDocuments(found);
      setFailed(false);
      const paths = rows.filter((t) => t.photoPaths[0] && (wanted.current?.(t) ?? true)).map((t) => t.photoPaths[0]);
      if (paths.length === 0) return;
      const signed = await getFileUrls(paths).catch(() => ({} as Record<string, string>));
      setUrls((now) => ({ ...now, ...signed }));
    } catch (err) {
      console.error('Failed to load the place:', err);
      if (mine === seq.current) setFailed(true);
    }
  }, [placeId, papers]);

  useEffect(() => { void reload(); }, [reload]);
  useEffect(() => navigation.addListener('focus', reload), [navigation, reload]);
  useOnReturn(() => {
    if (navigation.isFocused?.() ?? true) void reload();
  }, RETURN_RELOAD_MS);

  return useMemo(
    () => ({ place: activeProperty, things, documents, urls, failed, reload }),
    [activeProperty, things, documents, urls, failed, reload],
  );
}
