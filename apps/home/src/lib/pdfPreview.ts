/** The first page of a PDF, as a picture. */
export type PdfPreview = { uri: string; width: number; height: number; pages: number };

/** One for a row: `ratio` is its height over its width. */
export type PdfThumb = { uri: string; ratio: number };

/** A native build has nothing to draw one with, so its page keeps the icon. The web's is `pdfPreview.web.ts`. */
export async function pdfPreview(_path: string): Promise<PdfPreview | null> {
  return null;
}

/** The same page, small, for a list. `wanted` is asked when its turn comes: a row scrolled past is not drawn. */
export async function pdfThumb(_path: string, _wanted: () => boolean): Promise<PdfThumb | null> {
  return null;
}
