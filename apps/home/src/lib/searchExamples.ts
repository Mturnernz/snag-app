import { searchDocuments, searchThings } from '@snag/supabase-queries';

import type { HouseDocument, Thing } from '../types';

/** In the order they are tried. Each has to fit beside *Add* on a 360pt phone. */
const EXAMPLES = [
  'Kitchen', 'Council consent', 'House plans', 'Dishwasher', 'Paint colour', 'Warranty',
  // For a home without some of those, or a boat or a car.
  'Insurance', 'Receipt', 'Certificate', 'Bathroom',
];
const MOST = 6;
const PAINT_WORDS = ['paint', 'colour'];
/** From three letters, so one letter does not bring up every paint. */
const isPaintWord = (word: string) => word.length > 2 && PAINT_WORDS.some((one) => one.startsWith(word));

/**
 * Every word typed, anywhere in an item. A paint also answers to *paint* and
 * *colour*, because most are called by the colour's own name.
 */
export function findThings(things: Thing[], query: string): Thing[] {
  const typed = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const rest = typed.filter((word) => !isPaintWord(word)).join(' ');
  const paints = new Set(rest === typed.join(' ') ? []
    : searchThings(things.filter((one) => one.kind === 'finish'), rest).map((one) => one.id));
  const plain = new Set(searchThings(things, query).map((one) => one.id));
  return things.filter((one) => plain.has(one.id) || paints.has(one.id));
}

/** What the search bar suggests: only words that find something here, so none of them is a dead end. */
export function searchExamples(things: Thing[], documents: HouseDocument[]): string[] {
  return EXAMPLES
    .filter((words) => findThings(things, words).length + searchDocuments(documents, words).length > 0)
    .slice(0, MOST);
}
