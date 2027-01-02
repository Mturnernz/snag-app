import { dayKey, formatMoney, renovationCosts, type Renovation } from '@snag/supabase-queries';

import type { HouseDocument, Project, ProjectQuote, ProjectStatus, Thing } from '../types';
import { iconPicture } from '../components/RecordParts';
import { onDay, roomPicture, type Picture } from './record';

/** What this app calls each stage. */
export const STAGES: { value: ProjectStatus; label: string }[] = [
  { value: 'planned', label: 'Planned' },
  { value: 'underway', label: 'Underway' },
  { value: 'done', label: 'Finished' },
];

/** To the dollar: the invoice's own page has the cents. */
export const dollars = (amount: number) => formatMoney(Math.round(amount))!;

/** With cents always, as an invoice is printed. */
export const exactly = (amount: number) => `$${amount.toLocaleString('en-NZ', {
  minimumFractionDigits: 2, maximumFractionDigits: 2,
})}`;

/** *1 invoice to pay*. Nothing at all before there is an invoice. */
export function toPayWords(one: Pick<Renovation, 'project' | 'invoices'>): string | null {
  if (one.invoices.length === 0) return null;
  const { unpaid } = renovationCosts(one);
  return unpaid === 0 ? 'No invoices to pay' : unpaid === 1 ? '1 invoice to pay' : `${unpaid} invoices to pay`;
}

/** *Started 26 March 2026*, or when it finished. */
export function whenWords(project: Pick<Project, 'status' | 'startedOn' | 'finishedOn'>): string | null {
  const day = (iso: string) => onDay(iso, new Date(0));
  if (project.status === 'done') return project.finishedOn ? `Finished ${day(project.finishedOn)}` : 'Finished';
  if (project.status === 'planned') return 'Planned';
  return project.startedOn ? `Started ${day(project.startedOn)}` : 'Underway';
}

/** When an unpaid invoice has to be paid, and whether that has gone past. Null once it is paid. */
export function owedWords(invoice: ProjectQuote, today = dayKey(new Date())): { words: string; late: boolean } | null {
  if (!((invoice.unpaid ?? 0) > 0)) return null;
  if (!invoice.dueOn) return { words: 'To pay', late: false };
  const late = invoice.dueOn < today;
  return { words: `To pay, ${late ? 'was due' : 'due'} ${onDay(invoice.dueOn)}`, late };
}

export const invoiceTitle = (invoice: ProjectQuote) => invoice.supplier ?? invoice.detail ?? 'Invoice';

/** What it was for and its date. */
export const invoiceLine = (invoice: ProjectQuote) => [
  invoice.supplier ? invoice.detail : null, invoice.dated ? onDay(invoice.dated) : null,
].filter(Boolean).join(', ');

/** Its rooms' picture: the room an item in it is in, or the first room it touches that has a drawing. */
export function renovationPicture(name: string, rooms: string[], path: string | null, things: Thing[] = []): Picture {
  const found = [name, ...rooms].map((room) => roomPicture(room, things)).find((one) => one.drawing);
  return { ...(found ?? iconPicture('projects')), path };
}

export const itemsIn = (items: Thing[], projectId: string) => items.filter((one) => one.projectId === projectId);

/** Kept in this app and for the renovation. One that counts as an invoice is listed there instead. */
export const documentsIn = (documents: HouseDocument[], projectId: string) =>
  documents.filter((one) => one.projectId === projectId && !one.quoteId);
