import type { HouseDocument, Thing } from '@snag/shared-types';
import { looksTheSame, papersToCheck } from '../src';
import { papersIn, suggestedFor } from '../../../supabase/functions/inbound-bill/documents';
import { isEmailFile, openEmailBytes } from '../../../supabase/functions/inbound-bill/mime';
import { documentRequest } from '../../../supabase/functions/read-document/document';

const pdf = (words: string) => Buffer.from(`%PDF-1.4 ${words}`);
const lines = (...all: string[]) => all.join('\r\n');
const wrapped = (bytes: Buffer) => bytes.toString('base64').replace(/(.{76})/g, '$1\r\n');

const receipt = (subject: string, file: Buffer, name = 'receipt.pdf') => lines(
  'From: Appliance Barn <shop@example.com>', `Subject: ${subject}`, 'MIME-Version: 1.0',
  'Content-Type: multipart/mixed;', ' boundary="in"', '',
  '--in', 'Content-Type: multipart/alternative; boundary=in-alt', '',
  '--in-alt', 'Content-Type: text/plain; charset="UTF-8"', 'Content-Transfer-Encoding: quoted-printable', '',
  'Thanks for shopping. A long li=', 'ne, at 12=C2=B0C.',
  '--in-alt', 'Content-Type: text/html', '', '<p>Thanks</p>', '--in-alt--', '',
  '--in', `Content-Type: application/pdf; name="${name}"`, `Content-Disposition: attachment; filename="${name}"`,
  'Content-Transfer-Encoding: base64', '', wrapped(file), '--in--', '',
);
const attached = (mail: string, how = '7bit') => lines(
  '--out', 'Content-Type: message/rfc822; name="x.eml"', 'Content-Disposition: attachment; filename="x.eml"',
  `Content-Transfer-Encoding: ${how}`, '', how === 'base64' ? wrapped(Buffer.from(mail)) : mail,
);
const sent = (...parts: string[]) => openEmailBytes(Buffer.from(lines(
  'From: Ann <ann@example.com>', 'Subject: House papers', 'Content-Type: multipart/mixed; boundary=out', '',
  '--out', 'Content-Type: text/plain', '', 'See attached', ...parts, '--out--', '',
)));

describe('an email sent as an attachment', () => {
  it('opens each one: its subject, its words and its file, byte for byte', () => {
    const file = pdf('x'.repeat(5000));
    const { papers } = papersIn(sent(attached(receipt('Your oven', file)), attached(receipt('Your fridge', pdf('two')), 'base64')));
    expect(papers.map((p) => p.subject)).toEqual(['Your oven', 'Your fridge']);
    expect(papers[0].from).toBe('Appliance Barn <shop@example.com>');
    expect(papers[0].text).toBe('Thanks for shopping. A long line, at 12°C.');
    expect(Buffer.compare(papers[0].file!.bytes, file)).toBe(0);
    expect(papers[0].file).toMatchObject({ filename: 'receipt.pdf', content_type: 'application/pdf', size: file.length });
  });
  it('opens an email inside an email', () => {
    const inner = lines('Subject: Fwd', 'Content-Type: multipart/mixed; boundary=out', '', attached(receipt('Deep', pdf('d'))), '--out--');
    expect(papersIn(openEmailBytes(Buffer.from(inner))).papers.map((p) => p.subject)).toEqual(['Deep']);
  });
  it('keeps one of a paper that came with every email in a thread', () => {
    const file = pdf('same');
    expect(papersIn(sent(attached(receipt('Quote', file)), attached(receipt('Re: Quote', file, 'other.pdf')))).papers).toHaveLength(1);
  });
  it('keeps an attached email with no paper as its words, and never the cover note beside others', () => {
    const plain = lines('Subject: Paint colour', 'Content-Type: text/html', '', '<p>It was Alabaster</p>');
    const { papers } = papersIn(sent(attached(plain)));
    expect(papers).toEqual([{ file: null, from: null, subject: 'Paint colour', text: 'It was Alabaster' }]);
    expect(papersIn(sent()).papers.map((p) => p.text)).toEqual(['See attached']);
  });
  it('drops a signature logo by the email it is on, whatever came with the others', () => {
    const logo = lines(
      'Subject: Hello', 'Content-Type: multipart/related; boundary=r', '',
      '--r', 'Content-Type: text/plain', '', 'Come Tuesday',
      '--r', 'Content-Type: image/png; name=logo.png', 'Content-Disposition: inline', 'Content-Transfer-Encoding: base64', '',
      Buffer.from('tiny').toString('base64'), '--r--',
    );
    const { papers } = papersIn(sent(attached(logo), attached(receipt('Oven', pdf('o')))));
    expect(papers.map((p) => [p.subject, !!p.file])).toEqual([['Hello', false], ['Oven', true]]);
  });
  it('counts a file too big to keep, rather than dropping it in silence', () => {
    expect(papersIn(sent(attached(receipt('Plans', Buffer.concat([pdf(''), Buffer.alloc(10 * 1024 * 1024 + 1)])))))).toEqual({
      papers: [], tooBig: 1,
    });
  });
  it('reads names and subjects however they were written', () => {
    const one = (header: string, value: string) => openEmailBytes(Buffer.from(lines(
      `Subject: ${value}`, 'Content-Type: multipart/mixed; boundary=b', '', '--b', 'Content-Type: application/octet-stream',
      `Content-Disposition: attachment; ${header}`, '', '%PDF-1', '--b--',
    )));
    expect(one("filename*=UTF-8''M%C4%81ngere%20plan.pdf", '=?UTF-8?Q?M=C4=81ngere_?= =?UTF-8?B?cGxhbg==?=')).toMatchObject({
      subject: 'Māngere plan', files: [{ filename: 'Māngere plan.pdf', content_type: 'application/pdf' }],
    });
    expect(one('filename*0="roof "; filename*1="plan.pdf"', 'Māngere')).toMatchObject({
      subject: 'Māngere', files: [{ filename: 'roof plan.pdf' }],
    });
  });
  it('survives a broken one', () => {
    for (const raw of ['', 'Content-Type: multipart/mixed; boundary=b\r\n\r\n--b', 'Content-Type: multipart/mixed\r\n\r\nx', '--b\r\n']) {
      expect(papersIn(openEmailBytes(Buffer.from(raw))).papers.every((p) => !p.file)).toBe(true);
    }
  });
  it('knows an email by its type or its name', () => {
    expect(isEmailFile({ filename: null, content_type: 'message/rfc822; x=y' })).toBe(true);
    expect(isEmailFile({ filename: 'Your oven.eml', content_type: 'application/octet-stream' })).toBe(true);
    expect(isEmailFile({ filename: 'a.pdf', content_type: 'application/pdf' })).toBe(false);
  });
});

describe('the rooms a reading may suggest', () => {
  it('are asked from the home’s own list, and only those are kept', () => {
    expect(JSON.stringify(documentRequest([], 'x', ['Kitchen']))).toContain('This home\'s rooms: [\\"Kitchen\\"]');
    expect(JSON.stringify(documentRequest([], 'x'))).not.toContain("This home's rooms:");
    expect(suggestedFor({ rooms: ['kitchen', 'Ballroom'], models: ['A1', 3], wholeHouse: 'yes' }, ['Kitchen', 'Laundry'])).toEqual({
      models: ['A1'], serials: [], item: null, wholeHouse: false, rooms: ['Kitchen'],
    });
  });
});

const NOW = Date.parse('2026-12-30T10:00:00Z');
const nothing = { models: [], serials: [], item: null, wholeHouse: false, rooms: [] };
const paper = (id: string, over: Partial<HouseDocument> = {}): HouseDocument => ({
  id, householdId: 'h', propertyId: 'p', kind: 'receipt', name: id, fromName: 'Shop', dated: '2026-01-02', amount: null, endsOn: null,
  notes: null, photoPaths: [], documentPaths: [], wholeHouse: false, private: false, things: [], rooms: [],
  createdAt: '2026-12-30T09:59:00Z', projectId: null, projectName: null, quoteId: null, emailedState: 'read', suggested: nothing, ...over,
});
const oven = { id: 'oven', name: 'Oven', kind: 'appliance', room: 'Kitchen', model: 'SF6400', serial: null, spec: {} } as unknown as Thing;
const rooms = [{ id: 'k', name: 'Kitchen' }, { id: 'l', name: 'Laundry' }];
const sorted = (...documents: HouseDocument[]) => papersToCheck(documents, [oven], rooms, NOW);

describe('papers to check', () => {
  it('suggests the item, else the rooms, else the whole house, else nothing', () => {
    const out = sorted(
      paper('a', { suggested: { ...nothing, models: ['SF6400'], rooms: ['Kitchen'], wholeHouse: true } }),
      paper('b', { suggested: { ...nothing, rooms: ['laundry', 'Kitchen'], wholeHouse: true } }),
      paper('c', { suggested: { ...nothing, wholeHouse: true } }), paper('d'),
    );
    expect(out.ready.map((p) => [p.document.id, p.about, p.target])).toEqual([
      ['a', 'Oven', { wholeHouse: false, thingIds: ['oven'], locationIds: [] }],
      ['b', 'Kitchen and Laundry', { wholeHouse: false, thingIds: [], locationIds: ['k', 'l'] }],
      ['c', 'Whole house', { wholeHouse: true, thingIds: [], locationIds: [] }],
    ]);
    expect(out.unsure.map((p) => p.document.id)).toEqual(['d']);
  });
  it('leaves out one somebody has answered, and one that was never emailed', () => {
    expect(sorted(paper('a', { wholeHouse: true }), paper('b', { emailedState: null }))).toEqual({
      reading: [], unsure: [], ready: [], copies: [],
    });
  });
  it('stops waiting for a reading that will never finish', () => {
    const out = sorted(paper('a', { emailedState: 'reading' }), paper('b', { emailedState: 'reading', createdAt: '2026-12-30T09:00:00Z' }));
    expect(out.reading.map((d) => d.id)).toEqual(['a']);
    expect(out.unsure.map((p) => p.document.id)).toEqual(['b']);
  });
  it('sets a copy aside, of one already here or one just above it', () => {
    const out = sorted(
      paper('here', { emailedState: null, wholeHouse: true, amount: 50 }), paper('again', { amount: 50 }),
      paper('new', { amount: 60 }), paper('twice', { amount: 60 }),
    );
    expect(out.copies.map((p) => [p.document.id, p.copyOf?.id])).toEqual([['again', 'here'], ['twice', 'new']]);
  });
  it('knows a copy by its file, its amount or its name, and always its day', () => {
    const file = (name: string) => ({ documentPaths: [`h/docs/1700000000000-123-${name}`] });
    const same = (a: Partial<HouseDocument>, b: Partial<HouseDocument>) => looksTheSame(paper('Warranty', a), paper('Warranty', b));
    expect(same({ ...file('INV-22081.pdf'), kind: 'other', dated: null }, { ...file('inv 22081.pdf'), dated: null })).toBe(true);
    expect(same({ ...file('invoice.pdf'), amount: 1 }, { ...file('invoice.pdf'), amount: 2 })).toBe(false);
    expect(same({ dated: '2026-01-03' }, {})).toBe(false);
    expect(same({ dated: null }, { dated: null })).toBe(false);
    expect(same({ fromName: 'Roof Co Ltd' }, { fromName: 'Roof' })).toBe(true);
    expect(same({ name: 'Bedroom heat pump certificate' }, { name: 'Lounge heat pump certificate' })).toBe(false);
  });
});
