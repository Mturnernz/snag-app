// Opening an email that was sent as an attachment.
//
// Gmail's *Forward as attachment* sends each chosen email whole, as a `.eml`
// file, so twenty receipts arrive as one email holding twenty others. This
// reads one: its words, and the files on it. Pure (Buffer is Deno's too), so
// jest holds it.
//
// It is handed the raw bytes as latin1 text, where one character is one byte,
// and finds each part by its boundary rather than line by line: a set of plans
// is ten million characters of base64.

import { Buffer } from 'node:buffer';

export interface EmailFile {
  filename: string | null;
  content_type: string;
  content_disposition: string | null;
  size: number;
  bytes: Uint8Array;
}

export interface OpenedEmail {
  from: string | null;
  subject: string | null;
  text: string | null;
  html: string | null;
  files: EmailFile[];
  /** Emails attached to this one, opened the same way. */
  emails: OpenedEmail[];
}

const DEEPEST = 6;

/** Whether an attachment is an email. Some senders say only that it is a file, and name it `.eml`. */
export function isEmailFile(file: { filename: string | null; content_type: string | null }): boolean {
  const type = (file.content_type ?? '').toLowerCase().split(';')[0].trim();
  return type === 'message/rfc822'
    || (/\.eml$/i.test(file.filename ?? '') && !type.startsWith('image/') && type !== 'application/pdf');
}

export const openEmailBytes = (bytes: Uint8Array): OpenedEmail => (
  openEmailText(Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength).toString('latin1'))
);

export function openEmailText(raw: string, depth = 0): OpenedEmail {
  const { headers, bodyAt } = headersOf(raw, 0, raw.length);
  const email: OpenedEmail = {
    from: words(headers.from), subject: words(headers.subject), text: null, html: null, files: [], emails: [],
  };
  readPart(raw, headers, bodyAt, raw.length, email, depth);
  return email;
}

function readPart(raw: string, headers: Headers, start: number, end: number, email: OpenedEmail, depth: number): void {
  if (depth > DEEPEST) return;
  const type = (headers['content-type'] ?? 'text/plain').split(';')[0].trim().toLowerCase();
  if (type.startsWith('multipart/')) {
    const boundary = parameter(headers['content-type'], 'boundary');
    if (!boundary) return;
    for (const [from, to] of partsOf(raw, start, end, boundary)) {
      const part = headersOf(raw, from, to);
      readPart(raw, part.headers, part.bodyAt, to, email, depth + 1);
    }
    return;
  }

  const disposition = (headers['content-disposition'] ?? '').split(';')[0].trim().toLowerCase() || null;
  const filename = parameter(headers['content-disposition'], 'filename') ?? parameter(headers['content-type'], 'name');
  const encoding = (headers['content-transfer-encoding'] ?? '').trim().toLowerCase();
  if (isEmailFile({ filename, content_type: type })) {
    email.emails.push(openEmailText(decoded(raw.slice(start, end), encoding).toString('latin1'), depth + 1));
    return;
  }
  if (disposition !== 'attachment' && !filename && (type === 'text/plain' || type === 'text/html')) {
    const said = characters(decoded(raw.slice(start, end), encoding), parameter(headers['content-type'], 'charset'));
    if (type === 'text/plain') email.text = [email.text, said].filter(Boolean).join('\n');
    else email.html = [email.html, said].filter(Boolean).join('\n');
    return;
  }
  const bytes = decoded(raw.slice(start, end), encoding);
  email.files.push({
    filename: filename ? filename.split(/[\\/]/).pop()! : null,
    // A PDF sent as "a file" is still a PDF, and its first bytes say so.
    content_type: type === 'application/octet-stream' && bytes.subarray(0, 4).toString('latin1') === '%PDF'
      ? 'application/pdf' : type,
    content_disposition: disposition,
    size: bytes.length,
    bytes,
  });
}

/** Where each part starts and stops. A last part with no closing boundary runs to the end. */
function partsOf(raw: string, start: number, end: number, boundary: string): [number, number][] {
  const mark = `--${boundary}`;
  const parts: [number, number][] = [];
  let open = -1;
  let at = start;
  while (at < end) {
    const found = raw.indexOf(mark, at);
    if (found < 0 || found >= end) break;
    at = found + mark.length;
    // A boundary is a line of its own, and one may be the start of a longer one.
    if (found > start && raw[found - 1] !== '\n') continue;
    const after = raw.slice(at, at + 2);
    if (!/^(--|[ \t\r\n]|$)/.test(after)) continue;
    if (open >= 0) parts.push([open, raw[found - 2] === '\r' ? found - 2 : found - 1]);
    if (after === '--') return parts;
    const line = raw.indexOf('\n', at);
    if (line < 0) return parts;
    open = line + 1;
    at = open;
    // An empty first part's boundary may follow at once.
    if (raw.startsWith(mark, open)) at = open;
  }
  if (open >= 0 && open < end) parts.push([open, end]);
  return parts;
}

type Headers = Record<string, string | undefined>;

function headersOf(raw: string, start: number, end: number): { headers: Headers; bodyAt: number } {
  const headers: Headers = {};
  let at = start;
  let last: string | null = null;
  while (at < end) {
    const stop = raw.indexOf('\n', at);
    const next = stop < 0 || stop >= end ? end : stop + 1;
    const line = raw.slice(at, next).replace(/\r?\n$/, '');
    at = next;
    if (line === '') break;
    if (/^[ \t]/.test(line)) {
      if (last) headers[last] += ` ${line.trim()}`;
      continue;
    }
    const colon = line.indexOf(':');
    const name = colon > 0 ? line.slice(0, colon).trim().toLowerCase() : null;
    // The first of a repeated header is the one mail programs show.
    last = name && headers[name] === undefined ? name : null;
    if (last) headers[last] = line.slice(colon + 1).trim();
  }
  return { headers, bodyAt: at };
}

/** `filename="a.pdf"`, `filename=a.pdf`, `filename*=UTF-8''a%20b.pdf`, and one split as `filename*0`, `filename*1`. */
function parameter(header: string | undefined, name: string): string | null {
  if (!header) return null;
  const pieces = new Map<number, { value: string; coded: boolean }>();
  const pattern = new RegExp(`;\\s*${name}(?:\\*(\\d+))?(\\*)?\\s*=\\s*("((?:[^"\\\\]|\\\\.)*)"|[^;\\s]*)`, 'gi');
  for (const [, index, star, bare, quoted] of header.matchAll(pattern)) {
    pieces.set(Number(index ?? 0), { value: quoted === undefined ? bare : quoted.replace(/\\(.)/g, '$1'), coded: !!star });
  }
  if (pieces.size === 0) return null;
  const joined = [...pieces.entries()].sort((a, b) => a[0] - b[0]).map(([, piece]) => piece);
  const whole = joined.map((piece) => piece.value).join('');
  if (!joined[0].coded) return words(whole);
  const [, charset, said] = /^([^']*)'[^']*'([\s\S]*)$/.exec(whole) ?? [null, 'utf-8', whole];
  const bytes = said!.replace(/%([0-9a-f]{2})/gi, (_, hex) => String.fromCharCode(parseInt(hex, 16)));
  return characters(Buffer.from(bytes, 'latin1'), charset).trim() || null;
}

/** A header's own text: `=?UTF-8?B?...?=` opened, and bytes sent bare read as UTF-8. */
function words(value: string | undefined): string | null {
  if (!value) return null;
  const said = value
    .replace(/(\?=)\s+(=\?)/g, '$1$2')
    .replace(/=\?([^?]+)\?([bq])\?([^?]*)\?=/gi, (_, charset, how, text) => `\u0000${characters(
      how.toLowerCase() === 'b' ? Buffer.from(text, 'base64') : quoted(text.replace(/_/g, ' ')), charset,
    )}\u0000`);
  return said.split('\u0000').map((piece, i) => (
    // Every other piece is one already opened.
    i % 2 === 0 && /[\x80-\xff]/.test(piece) ? characters(Buffer.from(piece, 'latin1'), 'utf-8') : piece
  )).join('').trim() || null;
}

function decoded(body: string, encoding: string): Buffer {
  if (encoding === 'base64') return Buffer.from(body, 'base64');
  if (encoding === 'quoted-printable') return quoted(body);
  return Buffer.from(body, 'latin1');
}

const quoted = (text: string): Buffer => Buffer.from(
  text.replace(/[ \t]*=\r?\n/g, '').replace(/=([0-9a-f]{2})/gi, (_, hex) => String.fromCharCode(parseInt(hex, 16))), 'latin1',
);

function characters(bytes: Uint8Array, charset: string | null | undefined): string {
  try {
    return new TextDecoder(charset?.split('*')[0] || 'utf-8').decode(bytes);
  } catch {
    // A charset nobody has heard of: the plain letters still read.
    return new TextDecoder('utf-8').decode(bytes);
  }
}
