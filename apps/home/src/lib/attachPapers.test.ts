import * as pdfLib from '@cantoo/pdf-lib/dist/pdf-lib.min.js';

import { attachPapers } from './attachPapers';

const { PDFDocument } = pdfLib;

// A real 1x1 PNG, so the library that has to run does.
const PNG = Uint8Array.from(Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64',
));
const pdf = async (pages: number) => {
  const doc = await PDFDocument.create();
  for (let i = 0; i < pages; i += 1) doc.addPage();
  return doc.save();
};
const files: Record<string, Uint8Array> = {};
const real = global.fetch;
beforeEach(() => {
  global.fetch = (async (url: string) => (files[url]
    ? { ok: true, arrayBuffer: async () => files[url].slice().buffer } : { ok: false })) as any;
});
afterEach(() => { global.fetch = real; });
const sign = async (paths: string[]) => Object.fromEntries(paths.map((p) => [p, p]));

it('adds every page after the records, and names what would not open', async () => {
  files['h/docs/1-1-manual.pdf'] = await pdf(3);
  files['h/a.png'] = PNG;
  files['h/bad.jpg'] = new Uint8Array([1, 2, 3]);
  const { bytes, missed } = await attachPapers(await pdf(1), [
    { name: 'Heat pump manual', paths: ['h/docs/1-1-manual.pdf'] },
    { name: 'Receipt from Māngere', paths: ['h/a.png'] },
    { name: 'Broken', paths: ['h/bad.jpg'] },
    { name: 'Gone', paths: ['h/gone.pdf'] },
  ], sign, async () => pdfLib);
  expect((await PDFDocument.load(bytes)).getPageCount()).toBe(5);
  expect(missed).toEqual(['Broken', 'Gone']);
});

it('attaches a file locked against changes, and names one that needs a password', async () => {
  const locked = async (userPassword: string) => {
    const doc = await PDFDocument.load(await pdf(2));
    doc.encrypt({ ownerPassword: 'council', userPassword });
    return doc.save();
  };
  files['h/docs/consent.pdf'] = await locked('');
  files['h/docs/secret.pdf'] = await locked('opensesame');
  await expect(PDFDocument.load(files['h/docs/consent.pdf'])).rejects.toThrow(/encrypted/i);

  const { bytes, missed } = await attachPapers(await pdf(1), [
    { name: 'Building consent', paths: ['h/docs/consent.pdf'] },
    { name: 'Bank letter', paths: ['h/docs/secret.pdf'] },
  ], sign, async () => pdfLib);
  const out = await PDFDocument.load(bytes);
  expect(out.isEncrypted).toBe(false);
  expect(out.getPageCount()).toBe(3);
  expect(missed).toEqual(['Bank letter']);
});

it('leaves the records alone when there is nothing to attach', async () => {
  const records = await pdf(1);
  expect((await attachPapers(records, [], sign)).bytes).toBe(records);
});
