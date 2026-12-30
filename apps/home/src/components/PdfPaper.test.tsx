import React from 'react';
import { Image } from 'react-native';
import TestRenderer from 'react-test-renderer';
import { cleanup, render, type RenderResult } from '@snag/app-core/test/render';
import PdfPaper from './PdfPaper';

const mock_preview = jest.fn();
jest.mock('../lib/pdfPreview', () => ({ pdfPreview: (path: string) => mock_preview(path) }));
afterEach(cleanup);

async function draw(page: unknown) {
  mock_preview.mockResolvedValue(page);
  let r!: RenderResult;
  await TestRenderer.act(async () => { r = render(<PdfPaper path="h/docs/a.pdf" icon="receipt" />); });
  return r;
}

it('draws the first page and says how many there are', async () => {
  const r = await draw({ uri: 'data:page', width: 700, height: 1000, pages: 12 });
  expect(r.root.findByType(Image).props.source).toEqual({ uri: 'data:page' });
  r.getByText('Open all 12 pages');
});

it('says only to open it when there is one page', async () => {
  (await draw({ uri: 'data:page', width: 700, height: 1000, pages: 1 })).getByText('Open the PDF');
});

it('keeps a drawing whole, lying across the room there is', async () => {
  const r = await draw({ uri: 'data:page', width: 1000, height: 707, pages: 1 });
  const sizes = r.root.findAll((n) => Array.isArray(n.props.style)).map((n) => Object.assign({}, ...n.props.style.flat()));
  expect(sizes).toContainEqual(expect.objectContaining({ width: 330, height: 707 * 0.33 }));
});

it('keeps the icon, and the way to open it, for one that will not draw', async () => {
  const r = await draw(null);
  expect(r.root.findAllByType(Image)).toHaveLength(0);
  r.getByText('Open the PDF');
});
