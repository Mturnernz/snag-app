import {
  byDate, coveredUntil, describeDocumentFor, isToSort, looseFiles, matchDocument, parseDocumentReading,
  readDocument, searchDocuments, searchLooseFiles,
} from '../src';
import type { HouseDocument, Thing } from '@snag/shared-types';
import { DOCUMENT_KINDS } from '@snag/shared-types';
import { readFileSync, readdirSync } from 'fs';
import { join } from 'path';
import {
  DOCUMENT_KINDS as READER_KINDS, DOCUMENT_SCHEMA, documentRequest, householdOf, MAX_PAGES,
} from '../../../supabase/functions/read-document/document';
import { askDocument } from '../../../supabase/functions/read-document/ask';
import { emailedDocument, subjectWords } from '../../../supabase/functions/inbound-bill/documents';

const thing = (over: Partial<Thing>): Thing => ({
  id: 't', householdId: 'h', propertyId: 'p', kind: 'appliance', name: null, room: null, photoPaths: [],
  documentPaths: [], make: null, model: null, serial: null, consumables: [], installedAt: null,
  warrantyUntil: null, serviceDays: null, spec: {}, notes: null, ...over,
} as Thing);

const doc = (over: Partial<HouseDocument>): HouseDocument => ({
  id: 'd', householdId: 'h', propertyId: 'p', kind: 'receipt', name: 'Receipt', fromName: null, dated: null,
  amount: null, endsOn: null, notes: null, photoPaths: ['h/a.jpg'], documentPaths: [], wholeHouse: false, private: false,
  things: [], rooms: [], createdAt: '2026-12-01T00:00:00Z',
  projectId: null, projectName: null, quoteId: null, emailedState: null, suggested: { models: [], serials: [], item: null, wholeHouse: false, rooms: [] }, ...over,
});
const on = (t: Thing) => ({ id: t.id, name: t.name, make: t.make, model: t.model, room: t.room, kind: t.kind });

const said = (over: Record<string, unknown> = {}) => ({
  legible: true, kind: 'receipt', name: 'Dishwasher receipt', from: 'Noel Leeming', dated: '2026-08-01',
  amount: 1299, endsOn: null, models: ['SMS6HAI01A'], serials: [], item: 'dishwasher', wholeHouse: false, ...over,
});

it('orders documents by their own date, newest first, the undated last', () => {
  const list = [
    doc({ id: 'none' }), doc({ id: 'old', dated: '2005-03-01' }), doc({ id: 'new', dated: '2026-08-04' }),
    doc({ id: 'same', dated: '2026-08-04' }), doc({ id: 'none2' }),
  ];
  expect(byDate(list).map((d) => d.id)).toEqual(['new', 'same', 'old', 'none', 'none2']);
  expect(list[0].id).toBe('none');
});

describe('what the reader is asked', () => {
  it('the app, the reader and the database agree on the kinds', () => {
    // A note is written, never read off a page.
    expect([...READER_KINDS]).toEqual(DOCUMENT_KINDS.filter((k) => k !== 'note'));
    const dir = join(__dirname, '../../../supabase/migrations');
    // The last migration to say so is the one the database holds.
    const held = readdirSync(dir).sort().map((f) => readFileSync(join(dir, f), 'utf8'))
      .flatMap((sql) => [...sql.matchAll(/constraint documents_kind check \(\s*kind in \(([^)]*)\)/g)]).at(-1)![1];
    expect(held.match(/'(\w+)'/g)!.map((k) => k.slice(1, -1))).toEqual(DOCUMENT_KINDS);
  });

  it('sends every page, in order, and fixes the shape of the answer', () => {
    const body = documentRequest([
      { mimeType: 'image/jpeg', base64: 'AA' }, { mimeType: 'application/pdf', base64: 'BB' },
    ]);
    expect(body.contents[0].parts.slice(0, 2)).toEqual([
      { inlineData: { mimeType: 'image/jpeg', data: 'AA' } },
      { inlineData: { mimeType: 'application/pdf', data: 'BB' } },
    ]);
    expect(DOCUMENT_SCHEMA.required.sort()).toEqual(Object.keys(DOCUMENT_SCHEMA.properties).sort());
  });

  it('reads one household at a time, and only its photos and PDFs', () => {
    expect(householdOf(['h/a.jpg', 'h/docs/1-2-x.pdf'])).toBe('h');
    for (const bad of [
      null, [], ['a.jpg'], ['h/a.jpg', 'x/b.jpg'], ['h/other/a.jpg'], ['h/../x/a.jpg'], ['h//a.jpg'], [3],
      Array(MAX_PAGES + 1).fill('h/a.jpg'),
    ]) expect(householdOf(bad)).toBeNull();
  });
});

describe('what came back', () => {
  it('keeps what it can check', () => {
    expect(parseDocumentReading(said())).toMatchObject({
      kind: 'receipt', name: 'Dishwasher receipt', fromName: 'Noel Leeming', dated: '2026-08-01', amount: 1299,
      models: ['SMS6HAI01A'], wholeHouse: false,
    });
  });

  it('drops a day the calendar has not got, an amount that is not one, and cover that ends before it starts', () => {
    const r = parseDocumentReading(said({ dated: '2026-02-31', amount: '1,299', kind: 'poster' }))!;
    expect([r.dated, r.amount, r.kind]).toEqual([null, null, 'other']);
    expect(parseDocumentReading(said({ endsOn: '2025-08-01' }))!.endsOn).toBeNull();
    expect(parseDocumentReading(said({ endsOn: '2028-08-01' }))!.endsOn).toBe('2028-08-01');
  });

  it('is nothing when nothing could be made out', () => {
    expect(parseDocumentReading(said({ legible: false }))).toBeNull();
    expect(parseDocumentReading({ legible: true, kind: 'other', models: [], serials: [] })).toBeNull();
    expect(parseDocumentReading('no')).toBeNull();
  });

  it("gives the function's own words when it is refused", async () => {
    const client = (context: unknown) => ({
      functions: { invoke: async () => ({ data: null, error: { context } }) },
    }) as any;
    await expect(readDocument(client({ json: async () => ({ error: 'Too big.' }) }), ['h/a.jpg'])).rejects.toThrow('Too big.');
    await expect(readDocument(client(undefined), ['h/a.jpg'])).rejects.toThrow("couldn't be read");
  });
});

describe('which item it is for', () => {
  const pumpA = thing({ id: 'a', name: 'Heat pump', model: 'MSZ-AP50VGK', serial: '7A204871' });
  const pumpB = thing({ id: 'b', name: 'Bedroom heat pump', model: 'MSZ AP50VGK', serial: '7A204872' });
  const washer = thing({ id: 'c', name: 'Dishwasher', model: 'SMS6HAI01A' });
  const all = [pumpA, pumpB, washer];
  const read = (over: Record<string, unknown>) => parseDocumentReading(said({ models: [], item: null, ...over }))!;
  const ids = (over: Record<string, unknown>) => {
    const m = matchDocument(read(over), all);
    return m && [m.by, ...m.things.map((t) => t.id)];
  };

  it('a serial number is one item, whatever the model says', () => {
    expect(ids({ models: ['MSZ-AP50VGK'], serials: ['7a 204872'] })).toEqual(['serial', 'b']);
  });
  it('a model number is every unit of it, however it is spaced or suffixed', () => {
    expect(ids({ models: ['MSZ-AP50VGK-A1'] })).toEqual(['model', 'a', 'b']);
  });
  it('a short fragment is not a model', () => {
    expect(ids({ models: ['MSZ'] })).toBeNull();
    expect(ids({ models: ['SMS6'] })).toBeNull();
  });
  it('the everyday word counts only when one item answers to it', () => {
    expect(ids({ item: 'dishwasher' })).toEqual(['name', 'c']);
    expect(ids({ item: 'heat pump' })).toBeNull();
    expect(ids({})).toBeNull();
  });
});

describe('the list', () => {
  const oven = thing({ id: 'o', name: 'Oven', make: 'Smeg', documentPaths: ['h/docs/1700000000000-12-oven manual.pdf'] });

  it('nothing it is for is to sort', () => {
    expect(isToSort(doc({}))).toBe(true);
    expect(isToSort(doc({ wholeHouse: true }))).toBe(false);
    expect(isToSort(doc({ things: [on(oven)] }))).toBe(false);
  });

  it('says what it is for', () => {
    const t = (name: string) => on(thing({ id: name, name }));
    expect(describeDocumentFor(doc({ wholeHouse: true }))).toBe('Whole house');
    expect(describeDocumentFor(doc({ things: [t('Oven'), t('Hob')] }))).toBe('Oven and Hob');
    expect(describeDocumentFor(doc({ things: [t('Oven'), t('Hob'), t('Fridge')] }))).toBe('Oven and 2 more');
  });

  it('finds one by its item, its kind, its shop or its year', () => {
    const d = doc({ fromName: 'Harvey Norman', dated: '2024-03-02', things: [on(oven)] });
    for (const q of ['oven', 'smeg receipt', 'harvey 2024']) expect(searchDocuments([d], q)).toHaveLength(1);
    expect(searchDocuments([d], 'fridge')).toHaveLength(0);
    // In the words somebody would use, whatever the paper is called.
    expect(searchDocuments([doc({ kind: 'council', name: 'Deck' })], 'council consent')).toHaveLength(1);
    for (const q of ['house plans', 'architectural drawings']) {
      expect(searchDocuments([doc({ kind: 'plan', name: 'Stage 1' }), d], q)).toHaveLength(1);
    }
    expect(searchLooseFiles(looseFiles([oven]), 'smeg manual')).toHaveLength(1);
    expect(searchLooseFiles(looseFiles([oven]), 'fridge')).toHaveLength(0);
  });
});

describe('how long an item is covered', () => {
  const oven = thing({ id: 'o', name: 'Oven' });
  const its = [on(oven)];

  it('is the date on the item, before any paper', () => {
    expect(coveredUntil({ id: 'o', warrantyUntil: '2027-01-01' }, [doc({ endsOn: '2030-01-01', things: its })]))
      .toEqual({ endsOn: '2027-01-01', document: null });
  });
  it('is otherwise its latest warranty or receipt, and never a policy or another item', () => {
    const papers = [
      doc({ id: '1', endsOn: '2028-01-01', things: its }),
      doc({ id: '2', kind: 'warranty', endsOn: '2030-01-01', things: its }),
      doc({ id: '3', kind: 'insurance', endsOn: '2035-01-01', things: its }),
      doc({ id: '4', kind: 'warranty', endsOn: '2035-01-01' }),
    ];
    expect(coveredUntil(oven, papers)!.document!.id).toBe('2');
    expect(coveredUntil(oven, [])).toBeNull();
  });
});

describe('a document that was emailed in', () => {
  const email = { fileName: 'Invoice_2291.pdf', subject: 'Fwd: FW: Your oven receipt', text: 'Thanks for your order', attached: true };

  it('is what the reader said, each field checked', () => {
    expect(emailedDocument(said({ endsOn: '2026-02-30', dated: '2026-08-01' }), email)).toEqual({
      name: 'Dishwasher receipt', kind: 'receipt', fromName: 'Noel Leeming', dated: '2026-08-01', amount: 1299, endsOn: null, notes: null,
    });
    expect(emailedDocument(said({ kind: 'note', amount: -4, endsOn: '2020-01-01' }), email)).toMatchObject({ kind: 'other', amount: null, endsOn: null });
  });

  it('is kept unread, named by its file or the subject', () => {
    expect(emailedDocument(null, email)).toMatchObject({ name: 'Invoice 2291', kind: 'other', dated: null });
    expect(emailedDocument({ ...said(), legible: false }, { ...email, fileName: 'IMG_2044.jpg' })).toMatchObject({ name: 'Your oven receipt', amount: null });
    expect(emailedDocument(null, { ...email, fileName: null, subject: ' ' }).name).toBe('Emailed document');
    expect(subjectWords('Re: receipt')).toBe('receipt');
  });

  it('with nothing attached keeps the words of the email', () => {
    expect(emailedDocument(said(), { ...email, fileName: null, attached: false }).notes).toBe('Thanks for your order');
    const [part] = documentRequest([], 'Total $20').contents[0].parts as { text: string }[];
    expect(part.text).toContain('The document is this email:');
  });
});

describe('asking the models about a document', () => {
  const real = global.fetch;
  afterEach(() => { global.fetch = real; jest.restoreAllMocks(); });
  const good = { candidates: [{ finishReason: 'STOP', content: { parts: [{ text: JSON.stringify(said()) }] } }] };
  const run = async (...replies: { status: number; body: unknown }[]) => {
    jest.spyOn(console, 'error').mockImplementation(() => {});
    const asked: string[] = [];
    global.fetch = (async (url: string) => {
      const { status, body } = replies[asked.push(url) - 1];
      return { ok: status === 200, status, json: async () => body, text: async () => JSON.stringify(body) };
    }) as any;
    return { answer: await askDocument('k', {}, { budgetMs: 48_000, models: ['one', 'two'], log: 't' }), asked: asked.length };
  };

  it('goes on to the next model when one is busy or says nothing usable', async () => {
    expect(await run({ status: 200, body: {} }, { status: 200, body: good })).toEqual({ answer: { ok: true, reading: said() }, asked: 2 });
    expect((await run({ status: 503, body: {} }, { status: 200, body: good })).answer.ok).toBe(true);
  });

  it('stops at once for a refusal no other model would answer', async () => {
    expect(await run({ status: 402, body: {} })).toEqual({ answer: { ok: false, why: 'unavailable' }, asked: 1 });
    expect(await run({ status: 400, body: {} })).toEqual({ answer: { ok: false, why: 'refused' }, asked: 1 });
  });
});

describe('a document about rooms', () => {
  const paper = doc({ name: 'Waterproofing', rooms: [{ id: 'l1', name: 'Bathroom' }, { id: 'l2', name: 'Laundry' }] });

  it('is sorted, and says its rooms before its items', () => {
    expect(isToSort(paper)).toBe(false);
    expect(describeDocumentFor(paper)).toBe('Bathroom and Laundry');
    expect(describeDocumentFor({ ...paper, things: [on(thing({ name: 'Shower' }))] })).toBe('Bathroom and 2 more');
  });

  it('is found by either room, past the two its line names', () => {
    const wide = doc({ rooms: [...paper.rooms, { id: 'l3', name: 'Playroom' }] });
    expect(searchDocuments([wide, doc({ id: 'o' })], 'playroom')).toEqual([wide]);
  });
});
