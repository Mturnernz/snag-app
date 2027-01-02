/**
 * A home's renovations as Snag Home shows them: what has been invoiced, the
 * papers, and what went in.
 *
 * The rows are Snag Projects' own (`home.projects`, `home.project_quotes`), so
 * the two apps cannot hold two totals for one job. **The total is the sum of
 * the invoices listed under it**, and nothing else: no budget line, guess or
 * agreed price is in it.
 */
import type { SupabaseClient as TypedSupabaseClient } from '@supabase/supabase-js';
import type { Project, ProjectFile, ProjectQuote } from '@snag/shared-types';
import { asError, documentName, getProject, getProjects, inclGst, mapProjectFile, mapQuote } from './index';

type SupabaseClient = TypedSupabaseClient<any, any, any>;

export interface Renovation {
  project: Project;
  /** The ones that count, unpaid first. */
  invoices: ProjectQuote[];
  /** The rooms it touches, which is where its picture comes from. */
  rooms: string[];
}

/** One file kept on a renovation that is not an invoice's. */
export interface RenovationPaper {
  path: string;
  name: string;
  detail: string;
  /** From the price it came with. A file on the job itself has none. */
  dated: string | null;
  projectId: string;
  projectName: string;
}

const quotesOf = (client: SupabaseClient, ids: string[]) => client
  .from('project_quotes_with_totals').select('*').in('reach_project_id', ids).order('created_at');
const roomsOf = (client: SupabaseClient, ids: string[]) => client
  .from('project_elements').select('project_id, name, implicit').in('project_id', ids).order('sort_order');

const named = (rows: { project_id: string; name: string; implicit: boolean }[] | null, id: string) =>
  (rows ?? []).filter((row) => row.project_id === id && !row.implicit).map((row) => row.name);

export async function getRenovations(client: SupabaseClient, propertyId: string): Promise<Renovation[]> {
  const projects = await getProjects(client, propertyId);
  if (projects.length === 0) return [];
  const ids = projects.map((one) => one.id);
  const [quotes, rooms] = await Promise.all([quotesOf(client, ids), roomsOf(client, ids)]);
  if (quotes.error) throw asError(quotes.error, "Couldn't load the invoices");
  return projects.map((project) => ({
    project,
    invoices: countedInvoices((quotes.data ?? []).filter((row) => row.reach_project_id === project.id).map(mapQuote)),
    rooms: named(rooms.data, project.id),
  }));
}

export interface RenovationPage extends Renovation {
  papers: RenovationPaper[];
  photos: string[];
}

export async function getRenovation(client: SupabaseClient, projectId: string): Promise<RenovationPage> {
  const [project, quotes, rooms, files] = await Promise.all([
    getProject(client, projectId), quotesOf(client, [projectId]), roomsOf(client, [projectId]),
    client.from('project_files').select('*').eq('project_id', projectId),
  ]);
  if (quotes.error) throw asError(quotes.error, "Couldn't load the invoices");
  if (files.error) throw asError(files.error, "Couldn't load the documents");
  const prices = (quotes.data ?? []).map(mapQuote);
  const kept = (files.data ?? []).map(mapProjectFile);
  return {
    project,
    invoices: countedInvoices(prices),
    rooms: named(rooms.data, projectId),
    papers: renovationPapers(project, prices, kept),
    // The work itself: a photo of a quote is the quote's page.
    photos: kept.filter((f) => f.kind === 'photo' && (f.level === 'project' || f.level === 'element' || f.level === 'item'))
      .map((f) => f.path),
  };
}

/** Every paper on this home's renovations, an invoice's included, for the list of all documents. */
export async function getRenovationPapers(client: SupabaseClient, propertyId: string): Promise<RenovationPaper[]> {
  const { data, error } = await client.from('projects').select('id, name').eq('property_id', propertyId);
  if (error) throw asError(error, "Couldn't load the renovations");
  const projects = (data ?? []) as Pick<Project, 'id' | 'name'>[];
  if (projects.length === 0) return [];
  const ids = projects.map((one) => one.id);
  const [quotes, files] = await Promise.all([
    quotesOf(client, ids), client.from('project_files').select('*').in('project_id', ids),
  ]);
  if (quotes.error || files.error) throw asError((quotes.error ?? files.error)!, "Couldn't load the renovations");
  const prices = (quotes.data ?? []).map(mapQuote);
  const kept = (files.data ?? []).map(mapProjectFile);
  return projects.flatMap((project) => renovationPapers(
    project, prices, kept.filter((f) => f.projectId === project.id), true,
  ));
}

/** The renovations a document or an item can be put on. */
export async function getRenovationNames(
  client: SupabaseClient, propertyId: string,
): Promise<Pick<Project, 'id' | 'name' | 'status'>[]> {
  const { data, error } = await client.from('projects').select('id, name, status')
    .eq('property_id', propertyId).order('created_at', { ascending: false });
  if (error) throw asError(error, "Couldn't load the renovations");
  return (data ?? []) as Pick<Project, 'id' | 'name' | 'status'>[];
}

/** Puts a document on a renovation, or takes it off. `paid` records an invoice as already paid. */
export async function setDocumentProject(
  client: SupabaseClient, documentId: string, projectId: string | null, paid = false,
): Promise<void> {
  const { error } = await client.rpc('set_document_project', {
    p_document_id: documentId, p_project_id: projectId, p_paid: paid || null,
  });
  if (error) throw asError(error, "Couldn't save that");
}

export async function setInvoicePaid(client: SupabaseClient, quoteId: string, paid: boolean): Promise<void> {
  const { error } = await client.rpc('set_invoice_paid', { p_quote_id: quoteId, p_paid: paid });
  if (error) throw asError(error, "Couldn't save that");
}

// ------------------------------------------------------------------ the rules

const owing = (invoice: ProjectQuote) => Math.max(0, invoice.unpaid ?? 0);

/** Not turned down, and not already inside another invoice. What is still to pay comes first, then the newest. */
export function countedInvoices(quotes: ProjectQuote[]): ProjectQuote[] {
  return quotes
    .filter((q) => q.kind === 'invoice' && q.status !== 'declined' && !q.billedThroughId)
    .sort((a, b) => Number(owing(b) > 0) - Number(owing(a) > 0)
      || (b.dated ?? '').localeCompare(a.dated ?? '') || b.createdAt.localeCompare(a.createdAt));
}

export interface RenovationCosts {
  /** Null before anything has been invoiced, which is not the same as nothing. */
  total: number | null;
  paid: number;
  toPay: number;
  /** How many still have something to pay. */
  unpaid: number;
  budget: number | null;
  /** Less than nothing once it is over. */
  left: number | null;
}

const cents = (amount: number) => Math.round(amount * 100) / 100;

export function renovationCosts({ project, invoices }: Pick<Renovation, 'project' | 'invoices'>): RenovationCosts {
  const add = (of: (one: ProjectQuote) => number) => cents(invoices.reduce((sum, one) => sum + of(one), 0));
  const known = invoices.some((one) => one.amountIncl !== null);
  const total = known ? add((one) => one.amountIncl ?? 0) : null;
  const toPay = add(owing);
  const budget = inclGst(project.budget, project.budgetInclGst);
  return {
    total,
    // What is not still to pay, so the two lines always come to the total above them.
    paid: cents((total ?? 0) - toPay),
    toPay,
    unpaid: invoices.filter((one) => owing(one) > 0).length,
    budget,
    left: budget === null ? null : cents(budget - (total ?? 0)),
  };
}

/** A renovation's files as documents. An invoice's own are on the invoice, unless `invoices` asks for them. */
export function renovationPapers(
  project: Pick<Project, 'id' | 'name'>, quotes: ProjectQuote[], files: ProjectFile[], invoices = false,
): RenovationPaper[] {
  const seen = new Set<string>();
  return files.flatMap((file) => {
    const price = file.level === 'quote' ? quotes.find((q) => q.id === file.ownerId) : null;
    const invoice = price?.kind === 'invoice';
    if (seen.has(file.path) || (invoice && !invoices && !price.billedThroughId)) return [];
    // Photos of the work are its picture. A photo of a paper is the paper.
    if (file.kind === 'photo' && !price && !['payment', 'expected_line'].includes(file.level)) return [];
    seen.add(file.path);
    const what = invoice ? 'Invoice' : price ? 'Quote' : file.level === 'payment' ? 'Payment' : 'Document';
    // A quote's or an invoice's one file is known by who it is from. Any other is known by its own name.
    const alone = !!price?.supplier && files.filter((one) => one.ownerId === file.ownerId).length === 1;
    const own = file.kind === 'photo' ? file.supplier ?? 'Photo' : documentName(file.path).replace(/\.[a-z0-9]{2,4}$/i, '');
    return [{
      path: file.path,
      name: alone ? price.supplier! : own,
      detail: alone || own === file.supplier ? what : [what, file.supplier].filter(Boolean).join(' from '),
      dated: price?.dated ?? null,
      projectId: project.id,
      projectName: project.name,
    }];
  }).sort((a, b) => (b.dated ?? '').localeCompare(a.dated ?? ''));
}
