import fs from 'fs';
import path from 'path';
import { EXPO_APPS, ROOT, shipped } from './apps';

/**
 * Three apps over one database stay three only while nothing quietly joins
 * them. This package is where they are allowed to meet; everything here fails
 * the build when a screen reaches across somewhere else.
 */

const read = (file: string) => fs.readFileSync(file, 'utf8');
const rel = (file: string) => path.relative(ROOT, file);
const imports = (source: string) =>
  [...source.matchAll(/(?:from|import|require\()\s*\(?['"]([^'"]+)['"]/g)].map((m) => m[1]);
const sources = (app: string) => shipped(path.join(ROOT, 'apps', app, 'src'));

/**
 * The reads and writes that belong to another app's records. Used outside this
 * package, one of these is a join nobody can switch off.
 */
const NOT_YOURS: Record<string, string[]> = {
  mobile: [
    'getThing', 'getThings', 'createThing', 'updateThing', 'setSnagThings', 'getThingNotes',
    'getProjects', 'getAllProjects', 'getProjectPage', 'createProject', 'updateProject',
  ],
  home: [
    'getProjects', 'getAllProjects', 'getProjectPage', 'createProject', 'updateProject', 'deleteProject',
    // Renovations are, through their port.
    'getRenovation', 'getRenovations', 'getRenovationNames', 'getRenovationPapers', 'setDocumentProject', 'setInvoicePaid',
    // Jobs are in both apps (the owner's decision), so their writes are not listed here.
    'getSnagAdvice', 'createSupportRequest',
  ],
  projects: [
    'getSnag', 'getSnags', 'createSnag', 'updateSnag', 'setSnagStatus', 'setPartBought',
    'getThing', 'getThings', 'createThing', 'updateThing',
  ],
};

describe.each(EXPO_APPS)('apps/%s', (app) => {
  it('imports no other app', () => {
    const offenders = sources(app).filter((file) => imports(read(file)).some((from) => {
      if (/^@snag\/(mobile|home|projects|web|staff)(\/|$)/.test(from)) return true;
      if (!from.startsWith('.')) return false;
      return !path.resolve(path.dirname(file), from).startsWith(path.join(ROOT, 'apps', app));
    }));
    expect(offenders.map(rel)).toEqual([]);
  });

  it('touches another app\'s records only through a port', () => {
    const words = NOT_YOURS[app] ?? [];
    const offenders = sources(app).flatMap((file) => {
      const found = [...read(file).matchAll(/import \{([^}]*)\} from '@snag\/(?:app-core\/lib\/supabase|supabase-queries)'/g)]
        .flatMap((m) => m[1].split(',').map((name) => name.trim()));
      return found.filter((name) => words.includes(name)).map((name) => `${rel(file)}: ${name}`);
    });
    expect(offenders).toEqual([]);
  });

  // `getSnags` with no kind reads both apps' jobs, so the row a person taps
  // may open nothing. Asked of Postgres rather than filtered afterwards.
  it('says whose jobs it wants every time it lists them', () => {
    const offenders = sources(app).flatMap((file) => read(file).split(/\bgetSnags\(/).slice(1)
      .filter((rest) => !/^[^;]*?\bkind:/.test(rest))
      .map(() => rel(file)));
    expect(offenders).toEqual([]);
  });
});

describe('the shared code', () => {
  it('knows no app and no way to reach one', () => {
    const offenders = shipped(path.join(ROOT, 'packages/app-core'))
      .filter((file) => imports(read(file)).some((from) => /^@snag\/(integrations|mobile|home|projects)|\/apps\//.test(from)));
    expect(offenders.map(rel)).toEqual([]);
  });
});
