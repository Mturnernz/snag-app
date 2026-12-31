import { currentInstallEnv } from '@snag/app-core/lib/installState';

/**
 * What a home's papers are called in somebody's email, by the kind each becomes
 * here. A bare *report*, *order* or *plan* would find most of a working inbox,
 * so those are only looked for in the words they come in.
 */
const PAPER_WORDS: string[][] = [
  // Receipts, invoices and quotes
  ['invoice', 'receipt', 'quote', 'quotation', 'estimate', 'order confirmation', 'proof of purchase', 'statement of account'],
  // Warranties and manuals
  ['warranty', 'guarantee', 'manual', 'user guide', 'care guide', 'installation guide', 'data sheet'],
  // Certificates
  ['certificate', 'producer statement', 'record of work', 'code compliance'],
  // Council
  ['building consent', 'resource consent', 'LIM', 'council', 'rates'],
  // Reports
  ['building report', 'building inspection', 'inspection report', 'geotech', 'geotechnical', 'asbestos', 'meth test', 'healthy homes'],
  // Plans
  ['floor plan', 'site plan', 'drainage plan', 'survey plan', 'drawings', 'specification', 'calculations'],
  // Insurance
  ['insurance', 'policy schedule'],
  // Ownership
  ['sale and purchase', 'record of title', 'settlement', 'conveyancing', 'mortgage', 'valuation'],
  // Boats, cars and caravans
  ['WOF', 'warrant of fitness', 'vehicle registration', 'service history'],
];

/** One search for every document Snag keeps, in Gmail's own words: an email with a file on it, and any of these. */
export const PAPER_SEARCH = `has:attachment (${PAPER_WORDS.flat()
  .map((words) => (words.includes(' ') ? `"${words}"` : words)).join(' OR ')})`;

/** Gmail in a browser, with the search already run. */
export const gmailSearch = (query: string): string => `https://mail.google.com/mail/#search/${encodeURIComponent(query)}`;

/**
 * On a phone Gmail is an app: a link cannot fill in its search, and it forwards
 * one email at a time.
 */
export const onPhone = (): boolean => currentInstallEnv().platform !== 'other';
