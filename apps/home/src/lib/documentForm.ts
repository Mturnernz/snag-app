import type { DocumentReading, SavedDetails } from '@snag/supabase-queries';
import { formatDayFirst, parseLooseDate, thingHeadline } from '@snag/supabase-queries';

import { DOCUMENT_KIND_LABELS, type DocumentKind, type HouseDocument, type Thing } from '../types';

/** The document form as it is typed: every box a string, so half an answer is still an answer. */
export interface DocumentDraft {
  kind: DocumentKind | null;
  name: string;
  fromName: string;
  dated: string;
  amount: string;
  endsOn: string;
  notes: string;
  /** Set when papers could be left out of shared records. Nothing asks now; an older answer is kept. */
  private: boolean;
}

/** What it is for: rooms and items together, or the whole house. With none, its row offers *Sort*. */
export interface DocumentFor {
  wholeHouse: boolean;
  thingIds: string[];
  locationIds: string[];
}

export const FOR_NOTHING: DocumentFor = { wholeHouse: false, thingIds: [], locationIds: [] };

export const EMPTY_DRAFT: DocumentDraft = {
  kind: null, name: '', fromName: '', dated: '', amount: '', endsOn: '', notes: '', private: false,
};

export function draftOf(document: HouseDocument): DocumentDraft {
  return {
    kind: document.kind,
    name: document.name,
    fromName: document.fromName ?? '',
    dated: formatDayFirst(document.dated),
    amount: document.amount === null ? '' : String(document.amount),
    endsOn: formatDayFirst(document.endsOn),
    notes: document.notes ?? '',
    private: document.private,
  };
}

/** A reading fills only the boxes still empty: what somebody typed is the answer. */
export function applyReading(draft: DocumentDraft, reading: DocumentReading): DocumentDraft {
  return {
    ...draft,
    kind: draft.kind ?? reading.kind,
    name: draft.name || reading.name,
    fromName: draft.fromName || (reading.fromName ?? ''),
    dated: draft.dated || formatDayFirst(reading.dated),
    amount: draft.amount || (reading.amount === null ? '' : String(reading.amount)),
    endsOn: draft.endsOn || formatDayFirst(reading.endsOn),
  };
}

/** Which boxes this kind of document has an answer for. One holding a value is always shown. */
export function boxesFor(draft: DocumentDraft): { fromName: boolean; dated: boolean; amount: boolean; endsOn: boolean } {
  const { kind } = draft;
  const has = (...kinds: DocumentKind[]) => kind !== null && kinds.includes(kind);
  return {
    fromName: !!draft.fromName || !has('note', 'manual'),
    dated: !!draft.dated || !has('note', 'manual'),
    amount: !!draft.amount || has('receipt'),
    endsOn: !!draft.endsOn || has('receipt', 'warranty', 'insurance', 'certificate'),
  };
}

/** What to save, or what is still wrong in words. */
export function detailsFrom(
  draft: DocumentDraft, about: Thing[]
): { details: SavedDetails } | { problem: string } {
  const kind = draft.kind ?? 'other';
  const dated = parseLooseDate(draft.dated);
  if (dated === undefined) return { problem: 'That date can’t be read. Try 8/11/2026.' };
  const endsOn = parseLooseDate(draft.endsOn);
  if (endsOn === undefined) return { problem: 'The end date can’t be read. Try 8/11/2026.' };
  if (dated && endsOn && endsOn < dated) return { problem: 'It ends before it starts. Check the two dates.' };
  const amount = amountOf(draft.amount);
  if (draft.amount.trim() && amount === null) return { problem: 'The amount can’t be read. Try 1299 or 1299.50.' };

  // Left without a name, it is called what it plainly is.
  const what = kind === 'receipt' ? 'receipt' : DOCUMENT_KIND_LABELS[kind].toLowerCase();
  const name = draft.name.trim()
    || (kind !== 'other' ? (about.length === 1 ? `${thingHeadline(about[0])} ${what}` : what[0].toUpperCase() + what.slice(1)) : '');
  if (!name) return { problem: 'Give it a name.' };

  return {
    details: {
      kind,
      name: name.slice(0, 120),
      fromName: draft.fromName.trim() || null,
      dated,
      amount,
      endsOn,
      notes: draft.notes.trim() || null,
      private: draft.private,
    },
  };
}

/** `1299`, `$1,299.50`. Null when it is not an amount. */
export function amountOf(typed: string): number | null {
  const text = typed.replace(/[$,\s]/g, '');
  return /^\d+(\.\d{1,2})?$/.test(text) ? Number(text) : null;
}
