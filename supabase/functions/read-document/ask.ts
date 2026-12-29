// One document put to the models in turn, for read-document and inbound-bill.
// No Deno and no imports from it, so jest can drive it with a fake fetch.

import {
  GEMINI_ENDPOINT, isBusy, isOutOfCredit, quotaRefusal, readingFromGemini,
} from '../read-label/gemini.ts';

const EARLY_ATTEMPT_MS = 25_000;
const MIN_ATTEMPT_MS = 8_000;
const BUSY_PAUSE_MS = 1_000;

export type DocumentAnswer =
  | { ok: true; reading: unknown }
  /** `refused` is a request no model would take; `failed` is every reply unusable. */
  | { ok: false; why: 'unavailable' | 'busy' | 'failed' | 'refused' };

export async function askDocument(
  apiKey: string, request: unknown, { budgetMs, models, log }: { budgetMs: number; models: string[]; log: string },
): Promise<DocumentAnswer> {
  const body = JSON.stringify(request);
  const deadline = Date.now() + budgetMs;
  let why: 'unavailable' | 'busy' | 'failed' = 'failed';

  for (const [index, model] of models.entries()) {
    const left = deadline - Date.now();
    if (left < MIN_ATTEMPT_MS) break;
    const last = index === models.length - 1;
    try {
      const reply = await fetch(`${GEMINI_ENDPOINT}/${encodeURIComponent(model)}:generateContent`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
        body,
        signal: AbortSignal.timeout(last ? left : Math.min(left, EARLY_ATTEMPT_MS)),
      });
      if (reply.ok) {
        const outcome = readingFromGemini(await reply.json().catch(() => null));
        if (outcome.ok) return { ok: true, reading: outcome.reading };
        // Blocked, cut off or empty is per reply: the next model may answer.
        console.error(`${log}: ${model} no reading —`, outcome.reason);
        why = 'failed';
        continue;
      }
      const detail = await reply.text().catch(() => '');
      const quota = quotaRefusal(reply.status, detail);
      console.error(`${log}: ${model} ${reply.status}:`, quota ? `quota — ${quota.detail}` : detail.slice(0, 300));
      // Billing is per project, and a refused key is refused on every model.
      if (isOutOfCredit(reply.status) || reply.status === 401 || reply.status === 403 || /API key/i.test(detail)) {
        return { ok: false, why: 'unavailable' };
      }
      if (!isBusy(reply.status)) return { ok: false, why: 'refused' };
      why = quota && !quota.perMinute ? 'unavailable' : 'busy';
      if (!last) await new Promise((resolve) => setTimeout(resolve, BUSY_PAUSE_MS));
    } catch (err) {
      console.error(`${log}: ${model} unreachable or too slow:`, err);
      why = 'busy';
    }
  }
  return { ok: false, why };
}
