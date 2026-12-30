import type { SharedPaper } from './shareRecords';

/** What a PDF's own lettering can draw. A macron it cannot becomes its plain letter. */
const plain = (words: string) => words.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\x20-\x7e]/g, ' ');

/**
 * The documents themselves, after the records, in one PDF: a photo of a receipt
 * a page each, and a PDF's own pages as they are.
 *
 * Councils and engineers lock a PDF against changes with an empty password, so
 * it opens for reading: that is what `password: ''` answers. One that will not
 * come, or that asks for a real password, is named in `missed` and never stops
 * the rest. The library is only fetched when somebody shares.
 */
export async function attachPapers(
  records: Uint8Array, papers: SharedPaper[], sign: (paths: string[]) => Promise<Record<string, string>>,
  // Its bundled build: Metro cannot join the package's own files to its copy of
  // tslib. Jest has no dynamic import, so its spec hands the same file over.
  library: () => Promise<typeof import('@cantoo/pdf-lib')> = () => import('@cantoo/pdf-lib/dist/pdf-lib.min.js'),
): Promise<{ bytes: Uint8Array; missed: string[] }> {
  if (papers.length === 0) return { bytes: records, missed: [] };
  const { PDFDocument, StandardFonts } = await library();
  const out = await PDFDocument.load(records);
  const font = await out.embedFont(StandardFonts.Helvetica);
  const urls = await sign(papers.flatMap((p) => p.paths));
  const missed: string[] = [];
  // One at a time: ten phone photos held at once is what runs a phone out of memory.
  for (const paper of papers) {
    try {
      for (const path of paper.paths) {
        const url = urls[path];
        const answer = url ? await fetch(url) : null;
        if (!answer?.ok) throw new Error('not there');
        const bytes = new Uint8Array(await answer.arrayBuffer());
        if (/\.pdf$/i.test(path) || (bytes[0] === 0x25 && bytes[1] === 0x50)) {
          const file = await PDFDocument.load(bytes, { password: '' });
          for (const page of await out.copyPages(file, file.getPageIndices())) out.addPage(page);
          continue;
        }
        const image = bytes[0] === 0x89 ? await out.embedPng(bytes) : await out.embedJpg(bytes);
        const page = out.addPage(image.width > image.height ? [842, 595] : [595, 842]);
        const { width, height } = page.getSize();
        const size = image.scaleToFit(width - 80, height - 110);
        page.drawText(plain(paper.name).slice(0, 90), { x: 40, y: height - 44, size: 12, font });
        page.drawImage(image, { x: (width - size.width) / 2, y: height - 64 - size.height, ...size });
      }
    } catch {
      missed.push(paper.name);
    }
  }
  return { bytes: await out.save(), missed };
}
