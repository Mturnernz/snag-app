import { clearWithSignedUrls } from '@snag/app-core/lib/signedUrls';
import { getFileUrl } from '@snag/app-core/lib/supabase';

import type { PdfPreview, PdfThumb } from './pdfPreview';

export type { PdfPreview, PdfThumb };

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
  const next = draw(path, LONGEST).catch(() => null);
  drawn.set(path, next);
  void next.then((page) => { if (!page) drawn.delete(path); });
  return next;
}

async function draw(path: string, longest: number): Promise<PdfPreview | null> {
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
    const viewport = page.getViewport({ scale: longest / Math.max(size.width, size.height) });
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

/** Three device pixels for each one a row's picture is wide, along an A4 page. */
const SMALL = 264;
/** Two at a time: a phone draws these on the thread that scrolls the list. */
const AT_ONCE = 2;
const KEPT = 'snag-first-pages-1';

const thumbs = new Map<string, PdfThumb>();
/** Not a PDF, or one that wants a password: fetching it again would not help. */
const hopeless = new Set<string>();
const queue: (() => Promise<void>)[] = [];
let busy = 0;
/** Goes up on signing out, so a page still being drawn then is not kept. */
let session = 0;

clearWithSignedUrls(() => {
  session += 1;
  drawn.clear();
  thumbs.clear();
  hopeless.clear();
  if (typeof caches !== 'undefined') void caches.delete(KEPT).catch(() => undefined);
});

const keptAs = (path: string) => `/first-page/${encodeURIComponent(path)}`;

async function readKept(path: string): Promise<PdfThumb | null> {
  try {
    const answer = await (await caches.open(KEPT)).match(keptAs(path));
    return answer ? await answer.json() as PdfThumb : null;
  } catch {
    return null;
  }
}

async function keep(path: string, thumb: PdfThumb): Promise<void> {
  try {
    await (await caches.open(KEPT)).put(keptAs(path), new Response(JSON.stringify(thumb)));
  } catch {
    // Private browsing, or a full phone: it is drawn again next time.
  }
}

function runNext(): void {
  while (busy < AT_ONCE && queue.length > 0) {
    busy += 1;
    void queue.shift()!().finally(() => {
      busy -= 1;
      runNext();
    });
  }
}

/**
 * The first page, small, for a row in a list. Drawing one means fetching the
 * whole file, so each is drawn once and kept on this device until somebody
 * signs out. A file never changes under its path, so a kept one is never stale.
 */
export async function pdfThumb(path: string, wanted: () => boolean): Promise<PdfThumb | null> {
  const known = thumbs.get(path);
  if (known) return known;
  if (hopeless.has(path)) return null;
  const mine = session;
  const kept = await readKept(path);
  if (mine !== session) return null;
  if (kept) {
    thumbs.set(path, kept);
    return kept;
  }
  return new Promise((resolve) => {
    queue.push(async () => {
      if (mine !== session || !wanted()) return resolve(null);
      try {
        // Another row may have drawn it while this one waited.
        const page = thumbs.has(path) ? null : await draw(path, SMALL);
        if (page && mine === session) {
          const thumb = { uri: page.uri, ratio: page.height / page.width };
          thumbs.set(path, thumb);
          void keep(path, thumb);
        }
      } catch (err) {
        if (['PasswordException', 'InvalidPDFException'].includes((err as Error)?.name)) hopeless.add(path);
      }
      resolve(thumbs.get(path) ?? null);
    });
    runNext();
  });
}
