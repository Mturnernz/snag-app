import { readdirSync, readFileSync } from 'fs';
import { join } from 'path';

// The Add button gives the same three choices on every page (the owner's
// decision), so there is one of it: a page that builds its own, or puts a
// fourth thing behind it, fails here.
const at = (...parts: string[]) => join(__dirname, '..', ...parts);
const read = (path: string) => readFileSync(path, 'utf8');
const screens = readdirSync(at('screens')).filter((name) => name.endsWith('Screen.tsx'))
  .map((name) => ({ name, source: read(at('screens', name)) }));

it('offers an item, a document and a note, and nothing else', () => {
  const source = read(at('hooks', 'useAdd.tsx'));
  const menu = source.slice(source.indexOf("open === 'menu'"), source.indexOf('</Sheet>'));
  expect(menu.match(/title="[^"]+"/g)).toEqual(['title="Add"', 'title="An item"', 'title="A document"', 'title="A note"']);
});

it('is what every Add button opens', () => {
  const buttons = screens.flatMap(({ name, source }) => (source.match(/<Add(?:Pill|Foot)[^>]*>/g) ?? []).map((tag) => ({ name, tag })));
  expect(new Set(buttons.map((one) => one.name)).size).toBe(9);
  for (const { name, tag } of buttons) {
    expect({ name, tag }).toEqual({ name, tag: expect.stringMatching(/onPress=\{\w+\.menu\} \/>/) });
  }
  // And none is drawn by hand.
  expect(screens.filter(({ source }) => /label="Add"/.test(source)).map((one) => one.name)).toEqual([]);
});
