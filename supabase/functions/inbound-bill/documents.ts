// What an emailed document is saved as, with no Deno and no network, so jest
// can hold it. `index.ts` stores the files and asks the reader.

import { DOCUMENT_KINDS } from '../read-document/document.ts';

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const NOTES_MOST = 4000;

function words(value: unknown, most: number): string | null {
  if (typeof value !== 'string') return null;
  const text = value.trim();
  return text && text.length <= most ? text : null;
}

/** Null unless it is a day the calendar has: Postgres refuses the rest, and the whole document with it. */
function day(value: unknown): string | null {
  const text = words(value, 10);
  if (!text || !DAY.test(text)) return null;
  const at = new Date(`${text}T00:00:00Z`);
  return !Number.isNaN(at.getTime()) && at.toISOString().slice(0, 10) === text && at.getUTCFullYear() >= 1900 ? text : null;
}

/** *Fwd: Your receipt* is *Your receipt*. */
export function subjectWords(subject: string | null | undefined): string | null {
  return words((subject ?? '').replace(/^(\s*(fwd?|re)\s*:)+/i, ''), 400)?.slice(0, 120) ?? null;
}

/** A file's own name, without its ending. A camera's *IMG_2044* names nothing. */
function fileWords(name: string | null | undefined): string | null {
  const stem = words((name ?? '').replace(/\.[a-z0-9]{2,5}$/i, '').replace(/[_-]+/g, ' ').replace(/\s+/g, ' '), 120);
  return stem && !/^(img|image|dsc|scan|photo|attachment)?\s*\d*$/i.test(stem) ? stem : null;
}

/**
 * The document one part of an email becomes. A reading that failed still saves
 * it, named by the file or the subject: the paper arrived, and somebody fills
 * in the rest under *To sort*. An email with nothing attached is kept as its
 * own words.
 */
export function emailedDocument(raw: unknown, email: {
  fileName: string | null; subject: string | null; text: string | null; attached: boolean;
}) {
  const row = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const read = row.legible === false ? {} : row;
  const dated = day(read.dated);
  const endsOn = day(read.endsOn);
  const amount = typeof read.amount === 'number' && Number.isFinite(read.amount) && read.amount > 0
    ? Math.round(read.amount * 100) / 100 : null;
  return {
    name: words(read.name, 120) ?? (email.attached ? fileWords(email.fileName) : null) ?? subjectWords(email.subject)
      ?? 'Emailed document',
    kind: (DOCUMENT_KINDS as readonly string[]).includes(read.kind as string) ? read.kind as string : 'other',
    fromName: words(read.from, 120),
    dated,
    amount,
    // Cover that ends before the paper was issued is a misread day.
    endsOn: endsOn && dated && endsOn < dated ? null : endsOn,
    notes: email.attached ? null : words((email.text ?? '').trim().slice(0, NOTES_MOST), NOTES_MOST),
  };
}
