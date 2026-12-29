// read-document — what a receipt, warranty, manual or policy says.
//
// The app has already stored the pages; this downloads them **as the caller**,
// so the storage policies decide what can be read, and answers with the few
// facts worth keeping. It writes nothing to the record: the app lays the answer
// into boxes a person checks and saves (`create_document`).
//
// It counts against the household's daily label reads (`claim_label_read`):
// the key is the operator's, and one ceiling covers everything that spends it.
//
// Secrets: GEMINI_API_KEY, as read-label. Optional GEMINI_MODEL and
// GEMINI_FALLBACK_MODEL.
// Deploy: `supabase functions deploy read-document` — JWT verification on.

import { createClient } from 'npm:@supabase/supabase-js@2';
import { encodeBase64 } from 'jsr:@std/encoding/base64';
import { modelsToTry } from '../read-label/gemini.ts';
import { sniffPaper } from '../inbound-bill/bill.ts';
import { askDocument } from './ask.ts';
import { documentRequest, householdOf } from './document.ts';

const BUCKET = 'home-photos';
// Gemini takes 20 MB in one request, and base64 adds a third.
const MAX_BYTES = 14 * 1024 * 1024;
// Under the app's own 55s leash (`DOCUMENT_TIMEOUT_MS`).
const BUDGET_MS = 48_000;

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const TYPE_IT = 'Enter the details yourself.';
const NOT_AVAILABLE = `Documents can't be read right now. ${TYPE_IT}`;
const BUSY = `The document reader is busy. ${TYPE_IT}`;
const FAILED = `This document couldn't be read. ${TYPE_IT}`;
const USED_UP = `Your home has used today's document reads. ${TYPE_IT}`;
const TOO_BIG = `This file is too big to read. ${TYPE_IT}`;

function answer(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status, headers: { ...CORS, 'Content-Type': 'application/json' },
  });
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return answer(405, { error: 'Only POST' });

  const apiKey = Deno.env.get('GEMINI_API_KEY');
  if (!apiKey) return answer(503, { error: NOT_AVAILABLE });
  const authorization = req.headers.get('Authorization');
  if (!authorization) return answer(401, { error: 'Sign in again to read a document.' });

  const paths = (await req.json().catch(() => null))?.paths;
  const household = householdOf(paths);
  if (!household) return answer(400, { error: FAILED });

  const supabase = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, {
    db: { schema: 'home' },
    global: { headers: { Authorization: authorization } },
    auth: { persistSession: false },
  });

  // One at a time: ten pages held at once is the memory this has.
  const pages: { mimeType: string; base64: string }[] = [];
  let total = 0;
  for (const path of paths as string[]) {
    const { data: file, error } = await supabase.storage.from(BUCKET).download(path);
    if (error || !file) return answer(404, { error: FAILED });
    total += file.size;
    if (total > MAX_BYTES) return answer(413, { error: TOO_BIG });
    const bytes = new Uint8Array(await file.arrayBuffer());
    const mimeType = sniffPaper(bytes);
    if (!mimeType) return answer(400, { error: FAILED });
    pages.push({ mimeType, base64: encodeBase64(bytes) });
  }

  // Claimed before the model is asked and never refunded, as read-label.
  const { data: allowed, error: claimError } = await supabase.rpc('claim_label_read', {
    p_household_id: household,
  });
  if (claimError) return answer(403, { error: FAILED });
  if (!allowed) return answer(429, { error: USED_UP });

  const read = await askDocument(apiKey, documentRequest(pages), {
    budgetMs: BUDGET_MS,
    models: modelsToTry(Deno.env.get('GEMINI_MODEL'), Deno.env.get('GEMINI_FALLBACK_MODEL')),
    log: 'read-document',
  });
  if (read.ok) return answer(200, read.reading);
  if (read.why === 'refused') return answer(502, { error: FAILED });
  return answer(503, { error: { unavailable: NOT_AVAILABLE, busy: BUSY, failed: FAILED }[read.why] });
});
