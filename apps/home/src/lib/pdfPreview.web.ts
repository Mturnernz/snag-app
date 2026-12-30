import { getFileUrl } from '@snag/app-core/lib/supabase';

import type { PdfPreview } from './pdfPreview';

export type { PdfPreview };

/**
 * pdf.js, as its makers built it, copied into `public/`: the page's security
 * policy runs no script from anywhere else, and Metro cannot bundle a file that
 * imports a path it works out as it runs. `pdfPreview.test.ts` holds the copies
 * to the installed package.
 */
const LIBRARY = '/pdfjs/pdf-4.10.38.min.js';
const WORKER = '/pdfjs/pdf.worker-4.10.38.min.js';
type PdfJs = typeof import('pdfjs-dist');

let library: Promise<PdfJs> | null = null;
function loadLibrary(): Promise<PdfJs> {
  library ??= new Promise<PdfJs>((resolve, reject) => {
    const script = window.document.createElement('script');
    script.type = 'module';
    script.src = LIBRARY;
    script.onload = () => {
      const loaded = (globalThis as { pdfjsLib?: PdfJs }).pdfjsLib;
      if (!loaded) return reject(new Error('no library'));
      loaded.GlobalWorkerOptions.workerSrc = WORKER;
      resolve(loaded);
    };
    script.onerror = () => reject(new Error('no library'));
    window.document.head.appendChild(script);
  }).catch((err) => {
    library = null;
    throw err;
  });
  return library;
}

/** Drawn at this many pixels along its longer side: sharp on a phone, small whatever the paper is. */
const LONGEST = 1000;

const drawn = new Map<string, Promise<PdfPreview | null>>();

/**
 * The first page, drawn here rather than shown by the browser: the policy
 * refuses an embedded PDF. The library is its own download, fetched the first
 * time somebody opens a document. Anything that goes wrong is null, and the
 * page shows the icon it always did. A page already drawn is kept; a failure is
 * not, so opening it again tries again.
 */
export function pdfPreview(path: string): Promise<PdfPreview | null> {
  const known = drawn.get(path);
  if (known) return known;
  const next = draw(path).catch(() => null);
  drawn.set(path, next);
  void next.then((page) => { if (!page) drawn.delete(path); });
  return next;
}

async function draw(path: string): Promise<PdfPreview | null> {
  const url = await getFileUrl(path);
  if (!url) return null;
  const [pdfjs, answer] = await Promise.all([loadLibrary(), fetch(url)]);
  if (!answer.ok) return null;
  // Nobody is asked for a password, so one that wants a real one rejects here. An empty one is tried by itself.
  const task = pdfjs.getDocument({ data: await answer.arrayBuffer(), isEvalSupported: false });
  try {
    const file = await task.promise;
    const page = await file.getPage(1);
    const size = page.getViewport({ scale: 1 });
    const viewport = page.getViewport({ scale: LONGEST / Math.max(size.width, size.height) });
    const canvas = window.document.createElement('canvas');
    canvas.width = Math.round(viewport.width);
    canvas.height = Math.round(viewport.height);
    const canvasContext = canvas.getContext('2d');
    if (!canvasContext) return null;
    await page.render({ canvasContext, viewport }).promise;
    return {
      uri: canvas.toDataURL('image/jpeg', 0.85), width: canvas.width, height: canvas.height, pages: file.numPages,
    };
  } finally {
    void task.destroy();
  }
}
