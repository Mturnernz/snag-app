import { useCallback, useEffect, useRef, useState } from 'react';

import type { RenovationPage } from '@snag/supabase-queries';
import { useOnReturn } from '@snag/app-core/hooks/useOnReturn';
import { RETURN_RELOAD_MS } from '@snag/app-core/lib/foreground';
import { getDocuments, getFileUrls, getThings } from '@snag/app-core/lib/supabase';
import { renovations } from '@snag/integrations';

import type { HouseDocument, Thing } from '../types';

interface Navigation {
  addListener: (event: any, fn: () => void) => () => void;
  isFocused?: () => boolean;
}

/** One renovation with the home's own documents and items, kept current as a room is. */
export function useRenovation(projectId: string, navigation: Navigation) {
  const [page, setPage] = useState<RenovationPage | null>(null);
  const [documents, setDocuments] = useState<HouseDocument[]>([]);
  const [things, setThings] = useState<Thing[]>([]);
  const [urls, setUrls] = useState<Record<string, string>>({});
  const [failed, setFailed] = useState(false);

  const seq = useRef(0);
  const load = useCallback(async () => {
    const mine = ++seq.current;
    try {
      const next = await renovations.get(projectId);
      const [papers, items] = await Promise.all([
        getDocuments(next.project.propertyId), getThings(next.project.propertyId),
      ]);
      if (mine !== seq.current) return;
      setPage(next);
      setDocuments(papers);
      setThings(items);
      setFailed(false);
      // Drawn first: a slow photo never holds up a figure.
      const paths = [...next.photos, ...items.filter((t) => t.projectId === projectId).flatMap((t) => t.photoPaths.slice(0, 1))];
      const signed = await getFileUrls(paths).catch(() => ({}));
      if (mine === seq.current) setUrls(signed);
    } catch {
      if (mine === seq.current) setFailed(true);
    }
  }, [projectId]);

  useEffect(() => { void load(); }, [load]);
  // Not the first time: that read is already under way.
  const first = useRef(true);
  useEffect(() => navigation.addListener('focus', () => {
    if (first.current) first.current = false;
    else void load();
  }), [navigation, load]);
  useOnReturn(() => { if (navigation.isFocused?.() ?? true) void load(); }, RETURN_RELOAD_MS);

  return { page, documents, things, urls, failed, load };
}
