import { itemLine } from './record';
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
