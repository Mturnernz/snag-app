import { getDocuments } from '@snag/app-core/lib/supabase';

import type { HouseDocument } from '../types';

/** A place's documents for a page that is about something else, so never fatal. */
export async function documentsAt(propertyId: string): Promise<HouseDocument[]> {
  try {
    return (await getDocuments(propertyId)) ?? [];
  } catch {
    return [];
  }
}
