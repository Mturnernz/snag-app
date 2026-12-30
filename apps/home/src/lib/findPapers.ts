import type { IconName } from '@snag/app-core/components/Icon';
import { currentInstallEnv } from '@snag/app-core/lib/installState';

export interface PaperSearch {
  id: string;
  title: string;
  detail: string;
  icon: IconName;
  /** In Gmail's own search words. Other mail programs read the plain ones. */
  query: string;
}

/** What a house's papers are usually called in somebody's email. Each finds emails with a file on them. */
export const PAPER_SEARCHES: PaperSearch[] = [
  {
    id: 'council', title: 'Council and consents', detail: 'Consents, inspections, code compliance', icon: 'house',
    query: 'has:attachment ("building consent" OR "resource consent" OR "code compliance" OR "producer statement" OR "LIM report")',
  },
  {
    id: 'trades', title: 'Builders and trades', detail: 'Quotes, invoices, certificates', icon: 'receipt',
    query: 'has:attachment (builder OR plumber OR plumbing OR electrician OR electrical OR roofing OR painter) (invoice OR quote OR certificate)',
  },
  {
    id: 'warranty', title: 'Warranties and manuals', detail: 'What is still covered, and how it works', icon: 'document',
    query: 'has:attachment (warranty OR guarantee OR manual OR "care guide")',
  },
  {
    id: 'shop', title: 'Appliances and furniture', detail: 'Receipts from the shop', icon: 'receipt',
    query: 'has:attachment (receipt OR invoice OR order) (dishwasher OR oven OR cooktop OR fridge OR washer OR dryer OR "heat pump" OR furniture)',
  },
  {
    id: 'insurance', title: 'Insurance', detail: 'House and contents policies', icon: 'document',
    query: 'has:attachment (insurance OR policy) (house OR home OR contents)',
  },
  {
    id: 'buying', title: 'Buying the house', detail: 'Agreement, title, building report', icon: 'house',
    query: 'has:attachment ("sale and purchase" OR "building report" OR "building inspection" OR settlement OR "record of title")',
  },
];

/** Gmail in a browser, with the search already run. */
export const gmailSearch = (query: string): string => `https://mail.google.com/mail/#search/${encodeURIComponent(query)}`;

/**
 * On a phone Gmail is an app: a link cannot fill in its search, and it forwards
 * one email at a time.
 */
export const onPhone = (): boolean => currentInstallEnv().platform !== 'other';
