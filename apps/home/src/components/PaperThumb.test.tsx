import React from 'react';
import { Image } from 'react-native';
import TestRenderer from 'react-test-renderer';
import Icon from '@snag/app-core/components/Icon';
import SignedImage from '@snag/app-core/components/SignedImage';
import { cleanup, render, type RenderResult } from '@snag/app-core/test/render';
import PaperThumb from './PaperThumb';

const mock_thumb = jest.fn();
jest.mock('../lib/pdfPreview', () => ({ pdfThumb: (...a: unknown[]) => mock_thumb(...a) }));
const mock_url = jest.fn();
jest.mock('@snag/app-core/lib/supabase', () => ({
  getFileUrl: (path: string) => mock_url(path), refreshFileUrl: jest.fn(),
}));

let report: ((seen: boolean) => void) | null = null;
afterEach(() => {
  cleanup();
  jest.clearAllMocks();
  report = null;
  delete (globalThis as any).IntersectionObserver;
});

async function draw(props: { photo?: string; pdf?: string }) {
  let r!: RenderResult;
  await TestRenderer.act(async () => {
    r = render(<PaperThumb icon="receipt" {...props} />);
  });
  return r;
}

it("shows a PDF's first page in place of the icon", async () => {
  mock_thumb.mockResolvedValue({ uri: 'data:page', ratio: 1.4 });
  const r = await draw({ pdf: 'h/docs/a.pdf' });
  expect(r.root.findByType(Image).props.source).toEqual({ uri: 'data:page' });
  expect(r.root.findAllByType(Icon)).toHaveLength(0);
});

it('keeps the icon for one that will not draw', async () => {
  mock_thumb.mockResolvedValue(null);
  const r = await draw({ pdf: 'h/docs/a.pdf' });
  expect(r.root.findByType(Icon).props.name).toBe('receipt');
});

it('shows the photo of a photographed one, and draws no PDF', async () => {
  mock_url.mockResolvedValue('https://signed');
  const r = await draw({ photo: 'h/a.jpg', pdf: 'h/docs/a.pdf' });
  expect(r.root.findByType(SignedImage).props.uri).toBe('https://signed');
  expect(mock_thumb).not.toHaveBeenCalled();
});

it('fetches nothing until its row is on screen', async () => {
  mock_thumb.mockResolvedValue({ uri: 'data:page', ratio: 1.4 });
  (globalThis as any).IntersectionObserver = class {
    constructor(tell: (e: { isIntersecting: boolean }[]) => void) {
      report = (seen) => tell([{ isIntersecting: seen }]);
    }
    observe() {}
    disconnect() {}
  };
  let tree!: TestRenderer.ReactTestRenderer;
  await TestRenderer.act(async () => {
    tree = TestRenderer.create(<PaperThumb icon="receipt" pdf="h/docs/a.pdf" />, { createNodeMock: () => ({}) });
  });
  expect(mock_thumb).not.toHaveBeenCalled();
  await TestRenderer.act(async () => { report!(true); });
  expect(mock_thumb).toHaveBeenCalledTimes(1);
  // What a queued drawing asks when its turn comes.
  expect(mock_thumb.mock.calls[0][1]()).toBe(true);
  await TestRenderer.act(async () => { report!(false); });
  expect(mock_thumb.mock.calls[0][1]()).toBe(false);
  TestRenderer.act(() => tree.unmount());
});
