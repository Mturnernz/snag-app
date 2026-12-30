import fs from 'fs';
import path from 'path';

const ROOT = path.join(__dirname, '../../../..');
const BUILD = path.join(ROOT, 'node_modules/pdfjs-dist/legacy/build');
const SERVED = path.join(__dirname, '../../public');
const { version } = JSON.parse(fs.readFileSync(path.join(ROOT, 'node_modules/pdfjs-dist/package.json'), 'utf8'));
const source = fs.readFileSync(path.join(__dirname, 'pdfPreview.web.ts'), 'utf8');

// The library refuses a worker of another version, and the only sign of it is every preview going back to the icon.
it.each([['pdf', 'pdf.min.mjs'], ['pdf.worker', 'pdf.worker.min.mjs']])('serves the installed %s, unchanged', (name, built) => {
  const served = `/pdfjs/${name}-${version}.min.js`;
  expect(source).toContain(`'${served}'`);
  expect(fs.readFileSync(path.join(SERVED, served)).equals(fs.readFileSync(path.join(BUILD, built)))).toBe(true);
});
it('never lets a font in a PDF run as code', () => {
  expect(source).toContain('isEvalSupported: false');
});
