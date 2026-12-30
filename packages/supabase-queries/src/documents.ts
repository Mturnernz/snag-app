/**
 * Documents: the paper behind the house record.
 *
 * The reads and writes, the check on what `read-document` answered, and the
 * rules the screens share: what a reading is about, which files still have no
 * details, and how long an item is covered.
 */
import type { SupabaseClient as TypedSupabaseClient } from '@supabase/supabase-js';
import type { DocumentKind, DocumentThing, HouseDocument, Thing } from '@snag/shared-types';
import { DOCUMENT_KIND_LABELS, DOCUMENT_KINDS } from '@snag/shared-types';
import { asError, documentName, thingHeadline, thingsUsedFor, unwrap } from './index';

type SupabaseClient = TypedSupabaseClient<any, any, any>;
type Row = Record<string, any>;

const INBOX_DOMAIN = 'bills.snaghq.co.nz';
const DAY = /^\d{4}-\d{2}-\d{2}$/;

// ---------------------------------------------------------------- reads and writes

function mapDocument(row: Row): HouseDocument {
  return {
    id: row.id,
    householdId: row.household_id,
    propertyId: row.property_id,
    kind: DOCUMENT_KINDS.includes(row.kind) ? row.kind : 'other',
    name: row.name,
    fromName: row.from_name ?? null,
    dated: row.dated ?? null,
    amount: row.amount === null || row.amount === undefined ? null : Number(row.amount),
    endsOn: row.ends_on ?? null,
    notes: row.notes ?? null,
    photoPaths: row.photo_paths ?? [],
    documentPaths: row.document_paths ?? [],
    wholeHouse: row.whole_house ?? false,
    private: row.private ?? false,
    things: (row.things ?? []) as DocumentThing[],
    rooms: (row.rooms ?? []) as HouseDocument['rooms'],
    createdAt: row.created_at,
  };
}

/**
 * By the date on the paper, newest first, and the undated last. Two of one day
 * keep the order they came in.
 */
export const byDate = (documents: HouseDocument[]): HouseDocument[] => [...documents].sort(
  (a, b) => (b.dated ?? '').localeCompare(a.dated ?? ''),
);

/** Every document at a place, by its date (`byDate`), then by when it was added. */
export async function getDocuments(client: SupabaseClient, propertyId: string): Promise<HouseDocument[]> {
  const { data, error } = await client
    .from('documents_with_details').select('*')
    .eq('property_id', propertyId)
    .order('created_at', { ascending: false });
  if (error) throw asError(error, "Couldn't load your documents");
  return byDate((data ?? []).map(mapDocument));
}

export async function getDocument(client: SupabaseClient, documentId: string): Promise<HouseDocument | null> {
  const { data, error } = await client
    .from('documents_with_details').select('*').eq('id', documentId).maybeSingle();
  if (error) throw asError(error, "Couldn't load that document");
  return data ? mapDocument(data) : null;
}

export interface DocumentDetails {
  kind: DocumentKind;
  name: string;
  fromName: string | null;
  dated: string | null;
  amount: number | null;
  endsOn: string | null;
  notes: string | null;
}

/** The details as the form saves them: a reading never says whether a paper is private. */
export interface SavedDetails extends DocumentDetails {
  private: boolean;
}

export interface NewDocument extends DocumentDetails {
  private?: boolean;
  propertyId: string;
  photoPaths: string[];
  documentPaths: string[];
  wholeHouse: boolean;
  thingIds: string[];
  /** Rooms at this place. One paper can be about several. */
  locationIds?: string[];
  /** The item these files are attached to now: they move into the document. */
  fromThingId?: string | null;
}

/** Answers with the new document's id. */
export async function createDocument(client: SupabaseClient, input: NewDocument): Promise<string> {
  const { data, error } = await client.rpc('create_document', {
    p_property_id: input.propertyId,
    p_name: input.name,
    p_kind: input.kind,
    p_from_name: input.fromName,
    p_dated: input.dated,
    p_amount: input.amount,
    p_ends_on: input.endsOn,
    p_notes: input.notes,
    p_photo_paths: input.photoPaths,
    p_document_paths: input.documentPaths,
    p_whole_house: input.wholeHouse,
    p_thing_ids: input.thingIds,
    p_from_thing_id: input.fromThingId ?? null,
    p_private: input.private ?? false,
    p_location_ids: input.locationIds ?? [],
  });
  return unwrap<Row>(data, error, "Couldn't save that document").id;
}

/** Every box is sent, so an emptied one clears. */
export async function updateDocument(
  client: SupabaseClient, documentId: string, details: SavedDetails
): Promise<void> {
  const { error } = await client.rpc('update_document', {
    p_document_id: documentId,
    p_name: details.name,
    p_kind: details.kind,
    p_from_name: details.fromName,
    p_dated: details.dated,
    p_amount: details.amount,
    p_ends_on: details.endsOn,
    p_notes: details.notes,
    p_private: details.private,
  });
  if (error) throw asError(error, "Couldn't save that document");
}

/** Replaces what a document is for: rooms, items, the whole house, or none. */
export async function setDocumentFor(
  client: SupabaseClient, documentId: string, wholeHouse: boolean, thingIds: string[], locationIds: string[]
): Promise<void> {
  const { error } = await client.rpc('set_document_for', {
    p_document_id: documentId, p_whole_house: wholeHouse, p_thing_ids: thingIds, p_location_ids: locationIds,
  });
  if (error) throw asError(error, "Couldn't save that");
}

/** Answers with the files it left behind, for the caller to clear. */
export async function deleteDocument(client: SupabaseClient, documentId: string): Promise<string[]> {
  const { data, error } = await client.rpc('delete_document', { p_document_id: documentId });
  if (error) throw asError(error, "Couldn't delete that document");
  return (data as string[] | null) ?? [];
}

/**
 * This home's address for documents, made the first time anybody asks. It is on
 * the domain a project's bills go to, and `inbound-bill` tells the two apart.
 */
export async function getDocumentInboxAddress(client: SupabaseClient, propertyId: string): Promise<string> {
  const { data, error } = await client.rpc('document_inbox_token', { p_property_id: propertyId });
  if (error) throw asError(error, "Couldn't get the address");
  return `${data as string}@${INBOX_DOMAIN}`;
}

/** A new address; the old one stops working. */
export async function rotateDocumentInbox(client: SupabaseClient, propertyId: string): Promise<string> {
  const { data, error } = await client.rpc('rotate_document_inbox', { p_property_id: propertyId });
  if (error) throw asError(error, "Couldn't change the address");
  return `${data as string}@${INBOX_DOMAIN}`;
}

// ---------------------------------------------------------------- reading one

/** What a document says, once every field has been checked. */
export interface DocumentReading extends DocumentDetails {
  models: string[];
  serials: string[];
  /** The everyday word for the one item it is about. */
  item: string | null;
  wholeHouse: boolean;
}

function words(value: unknown, most: number): string | null {
  if (typeof value !== 'string') return null;
  const text = value.trim();
  return text && text.length <= most ? text : null;
}

/** Null unless it is a day the calendar has. */
function day(value: unknown): string | null {
  const text = words(value, 10);
  if (!text || !DAY.test(text)) return null;
  const [y, m, d] = text.split('-').map(Number);
  const at = new Date(y, m - 1, d);
  return y >= 1900 && at.getFullYear() === y && at.getMonth() === m - 1 && at.getDate() === d ? text : null;
}

/** Null when nothing could be made out, or nothing useful was said. */
export function parseDocumentReading(raw: unknown): DocumentReading | null {
  if (!raw || typeof raw !== 'object') return null;
  const row = raw as Row;
  if (row.legible === false) return null;
  const list = (value: unknown) => (Array.isArray(value) ? value : [])
    .map((v) => words(v, 60)).filter((v): v is string => v !== null).slice(0, 20);
  const kind: DocumentKind = DOCUMENT_KINDS.includes(row.kind) ? row.kind : 'other';
  const dated = day(row.dated);
  const endsOn = day(row.endsOn);
  const reading: DocumentReading = {
    kind,
    name: words(row.name, 120) ?? '',
    fromName: words(row.from, 120),
    dated,
    amount: typeof row.amount === 'number' && Number.isFinite(row.amount) && row.amount > 0
      ? Math.round(row.amount * 100) / 100 : null,
    // Cover that ends before the paper was issued is a misread day.
    endsOn: endsOn && dated && endsOn < dated ? null : endsOn,
    notes: null,
    models: list(row.models),
    serials: list(row.serials),
    item: words(row.item, 60),
    wholeHouse: row.wholeHouse === true,
  };
  const said = reading.name || reading.fromName || reading.dated || reading.amount || reading.endsOn
    || reading.models.length || reading.serials.length;
  return said ? reading : null;
}

/**
 * Asks `read-document` what the stored pages say. Writes nothing: the answer
 * goes into boxes somebody checks. Null means the document could not be made
 * out; it throws the function's own words for anything else.
 */
export async function readDocument(client: SupabaseClient, paths: string[]): Promise<DocumentReading | null> {
  const { data, error } = await client.functions.invoke('read-document', { body: { paths } });
  if (error) {
    const context = (error as { context?: unknown }).context;
    let said: string | null = null;
    if (context && typeof (context as Response).json === 'function') {
      said = await (context as Response).json().then(
        (body: Row) => (typeof body?.error === 'string' ? body.error : null), () => null);
    }
    throw new Error(said ?? "This document couldn't be read. Enter the details yourself.");
  }
  return parseDocumentReading(data);
}

// ---------------------------------------------------------------- what it is about

const code = (text: string | null | undefined) => (text ?? '').toLowerCase().replace(/[^a-z0-9]/g, '');

export interface DocumentMatch {
  things: Thing[];
  /** What tied them together, for the line that says so. */
  by: 'serial' | 'model' | 'name';
}

/**
 * Which recorded items a reading is about.
 *
 * A serial number is one item. A model number may be several (three heat pump
 * heads), or a manual listing a range. With neither, the item's everyday word
 * counts only when one item here answers to it. Always ticked for somebody to
 * check, never saved on its own.
 */
export function matchDocument(reading: DocumentReading, things: Thing[]): DocumentMatch | null {
  const serials = reading.serials.map(code).filter((s) => s.length >= 4);
  const bySerial = things.filter((t) => t.serial && serials.includes(code(t.serial)));
  if (bySerial.length) return { things: bySerial, by: 'serial' };

  const models = reading.models.map(code).filter((m) => m.length >= 4);
  const byModel = things.filter((t) => {
    const mine = code(t.model);
    // A plate often carries a suffix the paper leaves off, or the reverse.
    return mine.length >= 4 && models.some((m) =>
      m === mine || (Math.min(m.length, mine.length) >= 6 && (m.startsWith(mine) || mine.startsWith(m))));
  });
  if (byModel.length) return { things: byModel, by: 'model' };

  const byName = thingsUsedFor(reading.item, things);
  return byName.length === 1 ? { things: byName, by: 'name' } : null;
}

// ---------------------------------------------------------------- the list

/** A file attached to an item before documents had details. */
export interface LooseFile {
  path: string;
  thing: Thing;
}

export function looseFiles(things: Thing[]): LooseFile[] {
  return things.flatMap((thing) => thing.documentPaths.map((path) => ({ path, thing })));
}

/** Nobody has said what it is for. */
export function isToSort(document: Pick<HouseDocument, 'wholeHouse' | 'things' | 'rooms'>): boolean {
  return !document.wholeHouse && document.things.length === 0 && document.rooms.length === 0;
}

/** What it is for, in words, rooms first: "Bathroom", "Bathroom and Laundry", "Dishwasher and 2 more". */
export function describeDocumentFor(document: Pick<HouseDocument, 'wholeHouse' | 'things' | 'rooms'>): string {
  if (document.wholeHouse) return 'Whole house';
  const names = [
    ...document.rooms.map((r) => r.name),
    ...document.things.map((t) => t.name || [t.make, t.model].filter(Boolean).join(' ') || 'Item'),
  ];
  if (names.length <= 2) return names.join(' and ');
  return `${names[0]} and ${names.length - 1} more`;
}

/** Every word typed, anywhere in a document. */
export function searchDocuments(documents: HouseDocument[], query: string): HouseDocument[] {
  const typed = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (!typed.length) return documents;
  return documents.filter((d) => {
    const text = [
      d.name, DOCUMENT_KIND_LABELS[d.kind], d.fromName, d.notes, d.dated?.slice(0, 4), describeDocumentFor(d),
      ...d.things.flatMap((t) => [t.name, t.make, t.model, t.room]),
      ...d.rooms.map((r) => r.name),
    ].filter(Boolean).join(' ').toLowerCase();
    return typed.every((w) => text.includes(w));
  });
}

/** As above, over the files with no details yet. */
export function searchLooseFiles(files: LooseFile[], query: string): LooseFile[] {
  const typed = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  return files.filter(({ path, thing }) => {
    const text = `${documentName(path)} ${thingHeadline(thing)} ${thing.make ?? ''} ${thing.model ?? ''}`.toLowerCase();
    return typed.every((w) => text.includes(w));
  });
}

/**
 * The day an item's cover ends, and the paper that says so.
 *
 * The date on the item itself wins, because somebody set it there. Otherwise
 * it is read off the item's warranties and receipts, the latest of them, so an
 * extended warranty counts. Never copied onto the item: two places holding one
 * date is two that can disagree.
 */
export function coveredUntil(
  thing: Pick<Thing, 'id' | 'warrantyUntil'>, documents: HouseDocument[]
): { endsOn: string; document: HouseDocument | null } | null {
  if (thing.warrantyUntil) return { endsOn: thing.warrantyUntil, document: null };
  const cover = documents
    .filter((d) => (d.kind === 'warranty' || d.kind === 'receipt') && d.endsOn
      && d.things.some((t) => t.id === thing.id))
    .sort((a, b) => (b.endsOn! > a.endsOn! ? 1 : -1))[0];
  return cover ? { endsOn: cover.endsOn!, document: cover } : null;
}

/** What an end date means on this kind of document. */
export function endsOnLabel(kind: DocumentKind): string {
  if (kind === 'insurance') return 'Renews on';
  if (kind === 'warranty' || kind === 'receipt') return 'Covered until';
  return 'Expires on';
}
