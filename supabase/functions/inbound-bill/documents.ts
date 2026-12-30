// What an emailed document is saved as, with no Deno and no network, so jest
// can hold it. `index.ts` stores the files and asks the reader.

import { Buffer } from 'node:buffer';
import { DOCUMENT_KINDS } from '../read-document/document.ts';
import { billAttachments, MAX_ATTACHMENT_BYTES, PAPER_TYPES, stripHtml } from './bill.ts';
import type { EmailFile, OpenedEmail } from './mime.ts';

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

/** What a reading thought a paper was about. The app matches it and a person saves it; nothing here is an answer. */
export function suggestedFor(raw: unknown, rooms: string[]) {
  const row = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const list = (value: unknown) => (Array.isArray(value) ? value : [])
    .map((one) => words(one, 60)).filter((one): one is string => one !== null).slice(0, 20);
  const said = list(row.rooms).map((name) => name.toLowerCase());
  return {
    models: list(row.models),
    serials: list(row.serials),
    item: words(row.item, 60),
    wholeHouse: row.wholeHouse === true,
    // Only a room this home has, in the home's own spelling.
    rooms: rooms.filter((name) => said.includes(name.toLowerCase())),
  };
}

/** A paper from an emailed home: a file, or the words of an email that had none. */
export interface EmailedPaper {
  file: EmailFile | null;
  from: string | null;
  subject: string | null;
  text: string | null;
}

/**
 * Every paper in an email and in the emails attached to it, in order.
 *
 * Each email's own files are judged beside each other, so the logo in one
 * person's signature is dropped whatever came with the others. An attached
 * email with no paper on it is kept as its words, because somebody chose it.
 * A thread sent as five emails carries one PDF five times: the same bytes are
 * one paper. `tooBig` counts what is over the size a home can keep.
 */
export function papersIn(email: OpenedEmail, outermost = true): { papers: EmailedPaper[]; tooBig: number } {
  const text = email.text?.trim() || stripHtml(email.html) || null;
  const said = { from: email.from, subject: email.subject, text };
  const papers: EmailedPaper[] = billAttachments(email.files, Infinity).map((file) => ({ file, ...said }));
  let tooBig = email.files.filter((file) => PAPER_TYPES.has(file.content_type) && file.size > MAX_ATTACHMENT_BYTES).length;
  for (const inner of email.emails) {
    const inside = papersIn(inner, false);
    papers.push(...inside.papers);
    tooBig += inside.tooBig;
  }
  if (papers.length === 0 && tooBig === 0 && text && (!outermost || email.files.length === 0)) {
    papers.push({ file: null, ...said });
  }
  if (!outermost) return { papers, tooBig };
  const kept: EmailedPaper[] = [];
  for (const paper of papers) {
    if (!paper.file || !kept.some((one) => one.file && sameBytes(one.file.bytes, paper.file!.bytes))) kept.push(paper);
  }
  return { papers: kept, tooBig };
}

function sameBytes(a: Uint8Array, b: Uint8Array): boolean {
  return a.length === b.length && Buffer.compare(a, b) === 0;
}
