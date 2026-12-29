import { useCallback, useEffect, useRef, useState } from 'react';

import { useOnReturn } from '@snag/app-core/hooks/useOnReturn';
import { RETURN_RELOAD_MS } from '@snag/app-core/lib/foreground';
import { getDocuments, getThings } from '@snag/app-core/lib/supabase';

import type { HouseDocument, Thing } from '../types';

interface Navigation {
  addListener: (event: any, fn: () => void) => () => void;
  isFocused?: () => boolean;
}

/** A place's documents and the items they can be for, kept current as every tab is. */
export function useDocuments(propertyId: string | null, navigation: Navigation) {
  const [documents, setDocuments] = useState<HouseDocument[] | null>(null);
  const [things, setThings] = useState<Thing[]>([]);
  const [failed, setFailed] = useState(false);

  const seq = useRef(0);
  const load = useCallback(async () => {
    if (!propertyId) return;
    const mine = ++seq.current;
    try {
      const [papers, items] = await Promise.all([getDocuments(propertyId), getThings(propertyId)]);
      if (mine !== seq.current) return;
      setDocuments(papers);
      setThings(items);
      setFailed(false);
    } catch {
      if (mine === seq.current) setFailed(true);
    }
  }, [propertyId]);

  useEffect(() => {
    setDocuments(null);
    void load();
  }, [load]);
  useEffect(() => navigation.addListener('focus', load), [navigation, load]);
  useOnReturn(() => {
    if (navigation.isFocused?.() ?? true) void load();
  }, RETURN_RELOAD_MS);

  return { documents, things, failed, load };
}
