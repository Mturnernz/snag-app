// inbound-bill — a bill forwarded to a project's address becomes a card on it.
//
// Every project has an address, `<token>@bills.snaghq.co.nz`
// (`home.project_inbox_token`). Resend receives the mail and posts
// `email.received` here; this finds the project, checks the sender is somebody
// on that place, stores the PDFs and photographs, asks Gemini what **each
// paper** is, and files a **pending** card per paper (`home.file_emailed_bill`):
// the builder's invoice, the plumber's variation made out to the builder, the
// certificate of compliance and the photos of the deck each get their own, so
// each can be allocated or filed where it belongs. The person opening the
// project answers them. Nothing here reaches a figure: allocating still goes
// through `create_quote`, the one door every price comes through, and filing
// paperwork moves none.
//
// Five rules, each a way this could put something untrue in front of somebody:
//
// - **Only Resend, and only from us.** JWT verification is off because Resend
//   has no Supabase token, so the Svix signature (`verifyWebhook`) is the lock.
//   Past it, only a sender whose sign-in address is on that place is accepted:
//   forwarding is the gesture, and a leaked address must not become a way to
//   put convincing cards in front of somebody.
// - **It answers Resend at once and works afterwards** (`EdgeRuntime.waitUntil`).
//   Reading a PDF takes longer than a webhook waits, and a retried webhook is a
//   second set of cards — which `file_emailed_bill` refuses anyway, by email
//   and part.
// - **One paper, one reading.** A figure or a name on one paper can never be
//   read off another, because the model is only ever shown one (`read.ts`).
// - **What was read is marked, and a guess says so.** The card shows `inferred`
//   fields as guesses, and a paid flag with no sentence behind it is dropped.
// - **A reading that fails still files the card.** The bill arrived; the card
//   holds the PDF and the subject, and the person presses *Read again*
//   (`reread-bill`) or types the rest. A card that silently never appeared
//   would be the worst answer.
//
// **A home has an address of its own too**, on the same domain
// (`home.document_inbox_token`). A token no project has is looked up there, and
// what was attached is saved as documents to check in Snag Home, each read on
// its own by `read-document`'s reader, the papers inside attached emails
// (`mime.ts`) included. The sender rule is the same.
//
// Secrets: RESEND_INBOUND_API_KEY (a full-access Resend key — reading received
// mail needs one),
// RESEND_WEBHOOK_SECRET (the webhook's `whsec_…`), GEMINI_API_KEY (shared with
// read-label; optional — without it cards arrive unread). SUPABASE_URL and
// SUPABASE_SERVICE_ROLE_KEY are the platform's own.
// Deploy: `supabase functions deploy inbound-bill --no-verify-jwt`.

import { Buffer } from 'node:buffer';
import { createClient } from 'npm:@supabase/supabase-js@2';
import {
  billAttachments, bytesToBase64, cardFromEmail, cardsFromReadings, emailAddress, inboxToken, MAX_ATTACHMENT_BYTES,
  nothingPapers, PAPER_TYPES, storedPath, stripHtml, verifyWebhook, type AttachmentMeta, type PaperCard, type StoredPaper,
} from './bill.ts';
import { emailedDocument, papersIn, suggestedFor, type EmailedPaper } from './documents.ts';
import { isEmailFile, openEmailBytes, type OpenedEmail } from './mime.ts';
import { readPapers, type PaperFile } from './read.ts';
import { askDocument } from '../read-document/ask.ts';
import { documentRequest } from '../read-document/document.ts';
import { modelsToTry } from '../read-label/gemini.ts';

const BUCKET = 'home-photos';
const RESEND_API = 'https://api.resend.com';
// The papers are read together, so this is about one paper's worth of waiting
// with room for the busy-model fallback — inside the platform's limit on
// background work after the webhook has been answered.
const MODEL_BUDGET_MS = 90_000;
// A home may be sent sixty papers at once. The platform stops the work at 150s,
// so no reading starts that could not finish; what is left unread says so.
const DOCUMENTS_BUDGET_MS = 125_000;
const MIN_READ_MS = 10_000;
const STORE_TOGETHER = 5;
const READ_TOGETHER = 8;

declare const EdgeRuntime: { waitUntil(promise: Promise<unknown>): void };

// deno-lint-ignore no-explicit-any
type Json = any;

Deno.serve(async (req) => {
  if (req.method !== 'POST') return new Response('Only POST', { status: 405 });

  const body = await req.text();
  const secret = Deno.env.get('RESEND_WEBHOOK_SECRET') ?? '';
  const genuine = await verifyWebhook(secret, {
    id: req.headers.get('svix-id'),
    timestamp: req.headers.get('svix-timestamp'),
    signature: req.headers.get('svix-signature'),
  }, body);
  if (!genuine) return new Response('Bad signature', { status: 401 });

  let event: Json;
  try {
    event = JSON.parse(body);
  } catch {
    return new Response('Not JSON', { status: 400 });
  }
  if (event?.type !== 'email.received' || !event?.data?.email_id) {
    return new Response('Ignored', { status: 200 });
  }

  EdgeRuntime.waitUntil(file(event.data).catch((err) => console.error('inbound-bill: failed —', err)));
  return new Response('Accepted', { status: 202 });
});

async function file(data: Json): Promise<void> {
  const emailId: string = data.email_id;
  const recipients: string[] = [
    ...(Array.isArray(data.to) ? data.to : []),
    ...(Array.isArray(data.cc) ? data.cc : []),
    ...(Array.isArray(data.received_for) ? data.received_for : []),
  ];
  const token = inboxToken(recipients);
  const sender = emailAddress(data.from);
  if (!token || !sender) {
    console.warn(`inbound-bill: ${emailId} — no project address or no sender`);
    return;
  }

  const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
    db: { schema: 'home' },
    auth: { persistSession: false },
  });

  const { data: rows, error: inboxError } = await db.rpc('inbox_for', { p_token: token, p_from: sender });
  if (inboxError) throw inboxError;
  const inbox = Array.isArray(rows) ? rows[0] : null;
  if (!inbox) return fileDocuments(db, data, emailId, token, sender);
  if (!inbox.sender_id) {
    // Not somebody on this place. Logged, never filed.
    console.warn(`inbound-bill: ${emailId} — sender is not on project ${inbox.project_id}`);
    return;
  }

  const { email, stored, forModel } = await openEmail(db, emailId, inbox.household_id);

  // Who "you" are, so a subcontractor's bill made out to the builder is told
  // from one made out to the household. Never fatal: without it every paper is
  // simply taken as the household's, which is what it always was.
  const { data: people } = await db.rpc('project_people', { p_project_id: inbox.project_id });

  const words = wordsOf(email, data);
  const read = await readPapers(
    forModel, words, Array.isArray(people) ? people : [], MODEL_BUDGET_MS, `inbound-bill: ${emailId}`,
  );
  const cards: PaperCard[] = stored.length > 0
    ? cardsFromReadings(stored, read.readings, { dropNothing: true })
    : [cardFromEmail(read.fromEmail)];

  // A logo or a blank page read beside a real paper is on no card, so nothing
  // would ever point at it. Never fatal: a file left over costs only space.
  const unwanted = nothingPapers(stored, read.readings);
  if (unwanted.length > 0) {
    const { error: removeError } = await db.storage.from(BUCKET).remove(unwanted);
    if (removeError) console.warn(`inbound-bill: ${emailId} — could not remove ${unwanted.length} unread file(s):`, removeError.message);
  }

  // One card per paper, each filed on its own: the daily ceiling or a bad row
  // stopping the fourth paper must not lose the first three.
  for (const [part, card] of cards.entries()) {
    const { error: fileError } = await db.rpc('file_emailed_bill', {
      p_project_id: inbox.project_id,
      p_sender_id: inbox.sender_id,
      p_source_ref: emailId,
      p_source_subject: words.subject,
      p_source_from: words.from,
      p_source_at: email?.created_at ?? data.created_at ?? null,
      p_supplier: card.supplier,
      p_detail: card.detail,
      p_amount: card.amount,
      p_amount_incl_gst: card.amountInclGst,
      p_invoice_number: card.invoiceNumber,
      p_dated: card.dated,
      p_due_on: card.dueOn,
      p_paid: card.paid,
      p_paid_on: card.paidOn,
      p_paid_evidence: card.paidEvidence,
      p_inferred: card.inferred,
      p_photo_paths: card.photoPaths,
      p_document_paths: card.documentPaths,
      p_source_part: part,
      p_kind: card.kind,
      p_addressed_to: card.addressedTo,
      p_already_paid: card.alreadyPaid,
    });
    if (fileError) {
      console.error(`inbound-bill: ${emailId} part ${part} — not filed:`, fileError.message);
      continue;
    }
  }
  console.log(
    `inbound-bill: ${emailId} — ${cards.length} card${cards.length === 1 ? '' : 's'} on project ${inbox.project_id}`
      + (read.busy ? ' (some papers unread: models busy)' : '')
      + (read.notSetUp ? ' (unread: GEMINI_API_KEY missing or refused)' : ''),
  );
}

/** What the email says of itself. The event's own copy stands in for what the email lacks. */
function wordsOf(email: Json, data: Json) {
  return {
    from: email?.from ?? data.from ?? null,
    subject: email?.subject ?? data.subject ?? null,
    text: email?.text ?? stripHtml(email?.html),
  };
}

/** The email, and its papers stored in that household's folder. */
async function openEmail(db: Json, emailId: string, householdId: string) {
  // Its own name, so it cannot be confused with a sending-only key another
  // function holds: reading received mail needs a full-access key.
  const apiKey = Deno.env.get('RESEND_INBOUND_API_KEY');
  if (!apiKey) throw new Error('RESEND_INBOUND_API_KEY is not set');
  const email = await resend(apiKey, `/emails/receiving/${emailId}`);
  const listed = await resend(apiKey, `/emails/receiving/${emailId}/attachments`);
  const metas: (AttachmentMeta & { download_url?: string })[] = Array.isArray(listed?.data) ? listed.data : [];

  const stored: StoredPaper[] = [];
  const forModel: PaperFile[] = [];
  for (const [index, meta] of billAttachments(metas).entries()) {
    const url = (meta as { download_url?: string }).download_url;
    if (!url) continue;
    const got = await fetch(url);
    if (!got.ok) {
      console.warn(`inbound-bill: ${emailId} — attachment ${meta.id} answered ${got.status}`);
      continue;
    }
    const bytes = new Uint8Array(await got.arrayBuffer());
    // `<ms>-<n>-` is the prefix `documentName` strips, so the card shows the
    // file's own name.
    const path = storedPath(householdId, meta, `${Date.now()}-${index}${Math.round(Math.random() * 1e5)}`);
    const { error: uploadError } = await db.storage.from(BUCKET).upload(path, bytes, {
      contentType: meta.content_type ?? undefined,
      upsert: false,
    });
    if (uploadError) {
      console.warn(`inbound-bill: ${emailId} — could not store ${meta.id}:`, uploadError.message);
      continue;
    }
    stored.push({ path, isPdf: meta.content_type === 'application/pdf' });
    forModel.push({
      mimeType: meta.content_type!,
      base64: bytesToBase64(bytes),
      name: meta.filename ?? (meta.content_type === 'application/pdf' ? 'a PDF' : 'a photo'),
    });
  }
  return { email, stored, forModel };
}

/**
 * An email to a home's own address: a document per paper, waiting to be checked.
 *
 * It may hold other emails (*Forward as attachment*), each with papers of its
 * own. **Every paper is filed before any is read**: reading sixty takes
 * minutes, and being stopped half way must cost readings, never papers.
 */
async function fileDocuments(db: Json, data: Json, emailId: string, token: string, sender: string): Promise<void> {
  const deadline = Date.now() + DOCUMENTS_BUDGET_MS;
  const { data: rows, error: inboxError } = await db.rpc('document_inbox_for', { p_token: token, p_from: sender });
  if (inboxError) throw inboxError;
  const inbox = Array.isArray(rows) ? rows[0] : null;
  if (!inbox || !inbox.sender_id) {
    console.warn(`inbound-bill: ${emailId} — ${inbox ? `sender is not on home ${inbox.property_id}` : 'no project or home has that address'}`);
    return;
  }

  const { papers: found, tooBig } = papersIn(await openWhole(emailId, data));
  const papers = found.slice(0, inbox.room_today);
  const over = found.length - papers.length;
  if (over > 0 || tooBig > 0) {
    console.warn(`inbound-bill: ${emailId} — ${over} over the day's limit, ${tooBig} too big`);
    const { error } = await db.rpc('note_missed_documents', {
      p_property_id: inbox.property_id, p_limit: over, p_size: tooBig,
    });
    if (error) console.error(`inbound-bill: ${emailId} — could not note them:`, error.message);
  }

  const filed: { id: string; paper: EmailedPaper }[] = [];
  await inTurn(papers.entries(), STORE_TOGETHER, async ([part, paper]) => {
    const { file } = paper;
    let path: string | null = null;
    if (file) {
      path = storedPath(inbox.household_id, file, `${Date.now()}-${part}${Math.round(Math.random() * 1e5)}`);
      const { error: uploadError } = await db.storage.from(BUCKET).upload(path, file.bytes, {
        contentType: file.content_type, upsert: false,
      });
      if (uploadError) {
        console.warn(`inbound-bill: ${emailId} part ${part} — could not store it:`, uploadError.message);
        return;
      }
    }
    const plain = emailedDocument(null, {
      fileName: file?.filename ?? null, subject: paper.subject, text: paper.text, attached: !!file,
    });
    const isPdf = file?.content_type === 'application/pdf';
    const { data: id, error } = await db.rpc('file_emailed_document', {
      p_property_id: inbox.property_id,
      p_sender_id: inbox.sender_id,
      p_source_ref: emailId,
      p_source_part: part,
      p_name: plain.name,
      p_notes: plain.notes,
      p_photo_paths: path && !isPdf ? [path] : [],
      p_document_paths: path && isPdf ? [path] : [],
      p_state: 'reading',
    });
    if (error) console.error(`inbound-bill: ${emailId} part ${part} — not saved:`, error.message);
    if (id) filed.push({ id, paper });
    // Sent twice, or over the day's limit: nothing points at the file just stored.
    else if (path) await db.storage.from(BUCKET).remove([path]);
  });

  const key = Deno.env.get('GEMINI_API_KEY');
  const models = modelsToTry(Deno.env.get('GEMINI_MODEL'), Deno.env.get('GEMINI_FALLBACK_MODEL'));
  let read = 0;
  await inTurn(filed, READ_TOGETHER, async ({ id, paper }) => {
    const { file } = paper;
    const left = deadline - Date.now();
    const text = [paper.subject && `Subject: ${paper.subject}`, paper.text].filter(Boolean).join('\n').slice(0, 8000);
    const answer = key && left > MIN_READ_MS
      ? await askDocument(key, documentRequest(
        file ? [{ mimeType: file.content_type, base64: Buffer.from(file.bytes).toString('base64') }] : [], text, inbox.rooms ?? [],
      ), { budgetMs: Math.min(left, MODEL_BUDGET_MS), models, log: `inbound-bill: ${emailId}` })
      : null;
    const reading = answer?.ok ? answer.reading : null;
    const legible = !!reading && (reading as { legible?: unknown }).legible !== false;
    const said = emailedDocument(reading, {
      fileName: file?.filename ?? null, subject: paper.subject, text: paper.text, attached: !!file,
    });
    const { error } = await db.rpc('finish_emailed_document', {
      p_document_id: id,
      p_read: legible,
      p_name: said.name,
      p_kind: said.kind,
      p_from_name: said.fromName,
      p_dated: said.dated,
      p_amount: said.amount,
      p_ends_on: said.endsOn,
      p_suggested: legible ? suggestedFor(reading, inbox.rooms ?? []) : {},
    });
    if (error) console.error(`inbound-bill: ${emailId} — reading not kept:`, error.message);
    else if (legible) read += 1;
  });
  console.log(`inbound-bill: ${emailId} — ${filed.length} document(s) on home ${inbox.property_id}, ${read} read`);
}

/** A few at a time: each holds a whole paper, and this has 256 MB for all of them. */
async function inTurn<T>(all: Iterable<T>, together: number, work: (one: T) => Promise<void>): Promise<void> {
  const queue = [...all];
  await Promise.all(Array.from({ length: Math.min(together, queue.length) }, async () => {
    for (let next = queue.shift(); next !== undefined; next = queue.shift()) {
      await work(next).catch((err) => console.error('inbound-bill: one paper failed —', err));
    }
  }));
}

/** The email with everything on it opened, the emails attached to it included. */
async function openWhole(emailId: string, data: Json): Promise<OpenedEmail> {
  const apiKey = Deno.env.get('RESEND_INBOUND_API_KEY');
  if (!apiKey) throw new Error('RESEND_INBOUND_API_KEY is not set');
  const email = await resend(apiKey, `/emails/receiving/${emailId}`);
  const metas: Json[] = [];
  for (let after = ''; ;) {
    const page = await resend(apiKey, `/emails/receiving/${emailId}/attachments?limit=100${after}`);
    const got: Json[] = Array.isArray(page?.data) ? page.data : [];
    metas.push(...got);
    if (!page?.has_more || got.length === 0) break;
    after = `&after=${got[got.length - 1].id}`;
  }

  const words = wordsOf(email, data);
  const opened: OpenedEmail = { ...words, html: null, files: [], emails: [] };
  let unopened = metas.length === 0;
  for (const meta of metas) {
    const type = (meta.content_type ?? '').toLowerCase().split(';')[0].trim();
    const nested = isEmailFile({ filename: meta.filename ?? null, content_type: type });
    // Counted, never fetched.
    const skip = !nested && (!PAPER_TYPES.has(type) || (meta.size ?? 0) > MAX_ATTACHMENT_BYTES);
    let bytes = new Uint8Array();
    if (!skip) {
      const got = meta.download_url ? await fetch(meta.download_url) : null;
      if (!got?.ok) {
        console.warn(`inbound-bill: ${emailId} — attachment ${meta.id} answered ${got?.status ?? 'no address'}`);
        unopened = true;
        continue;
      }
      bytes = new Uint8Array(await got.arrayBuffer());
    }
    if (nested) opened.emails.push(openEmailBytes(bytes));
    else {
      opened.files.push({
        filename: meta.filename ?? null, content_type: type, content_disposition: meta.content_disposition ?? null,
        size: skip ? meta.size ?? 0 : bytes.length, bytes,
      });
    }
  }
  // Attached emails the list leaves out are still in the email as it arrived.
  if (unopened && opened.emails.length === 0 && email?.raw?.download_url) {
    const got = await fetch(email.raw.download_url);
    if (got.ok) {
      const whole = openEmailBytes(new Uint8Array(await got.arrayBuffer()));
      if (whole.files.length + whole.emails.length > 0) return { ...whole, ...words, html: null };
    }
  }
  return opened;
}

async function resend(apiKey: string, path: string): Promise<Json> {
  const answer = await fetch(`${RESEND_API}${path}`, { headers: { Authorization: `Bearer ${apiKey}` } });
  if (!answer.ok) throw new Error(`Resend ${path} answered ${answer.status}: ${(await answer.text()).slice(0, 300)}`);
  return answer.json();
}
