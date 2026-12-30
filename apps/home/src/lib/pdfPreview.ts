/** The first page of a PDF, as a picture. */
export type PdfPreview = { uri: string; width: number; height: number; pages: number };

/** A native build has nothing to draw one with, so its page keeps the icon. The web's is `pdfPreview.web.ts`. */
export async function pdfPreview(_path: string): Promise<PdfPreview | null> {
  return null;
}
