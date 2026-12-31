import type { ThingUpdate } from '@snag/supabase-queries';
import { itemLine, roleOf } from './record';
import type { Thing } from '../types';

/** The column's own limit. */
export const NOTE_LIMIT = 1000;

/**
 * A paint's and a tile's `notes` already say where it went, so what somebody
 * writes about one is kept in `spec.note`. Everything else uses `notes`.
 */
export const noteInSpec = (thing: Thing) => thing.kind === 'finish' || thing.kind === 'tile';

/** What somebody wrote about an item, or an empty string. */
export const noteOf = (thing: Thing): string => (
  (noteInSpec(thing) ? thing.spec?.note : thing.notes) ?? ''
).trim();

/** Something with a page and a note of its own: not a fact, a shut-off or a vehicle. */
export const isItem = (thing: Thing) => roleOf(thing) === null;

/** Its note with more under it, or null when there is no room left for that. */
export function noteAdded(thing: Thing, text: string): string | null {
  const next = [noteOf(thing), text.trim()].filter(Boolean).join('\n\n');
  return next.length > NOTE_LIMIT ? null : next;
}

/** What to write to change it. Empty, it is deleted. */
export const noteChange = (thing: Thing, text: string): ThingUpdate => (noteInSpec(thing)
  ? (text ? { spec: { note: text } } : { clearSpec: ['note'] })
  : { notes: text || null });

/** What a note is called in a list: its first line, cut at a word. */
export function noteName(text: string): string {
  const line = text.trim().split('\n')[0].replace(/\s+/g, ' ').trim();
  if (line.length <= NAME_SHOWN) return line;
  const cut = line.slice(0, NAME_SHOWN);
  return `${cut.slice(0, cut.lastIndexOf(' ') > 20 ? cut.lastIndexOf(' ') : NAME_SHOWN)}…`;
}
const NAME_SHOWN = 60;

/** How much of a long note a search result has room for. */
const SHOWN = 90;

/**
 * The part of an item's note that a search matched, or null when the words
 * typed are already in the name and the line under it.
 */
export function noteFound(thing: Thing, query: string): string | null {
  const note = noteOf(thing).replace(/\s+/g, ' ');
  const seen = `${thing.name ?? ''} ${itemLine(thing)}`.toLowerCase();
  const at = query.toLowerCase().split(/\s+/)
    .filter((word) => word && !seen.includes(word))
    .map((word) => note.toLowerCase().indexOf(word))
    .filter((i) => i >= 0)
    .sort((a, b) => a - b)[0];
  if (at === undefined) return null;
  if (note.length <= SHOWN) return note;
  // From the start of a word a little before the match.
  const from = at < 40 ? 0 : note.indexOf(' ', at - 30) + 1;
  const start = from > at ? at : from;
  const part = note.slice(start, start + SHOWN).trim();
  return `${start > 0 ? '…' : ''}${part}${start + SHOWN < note.length ? '…' : ''}`;
}
