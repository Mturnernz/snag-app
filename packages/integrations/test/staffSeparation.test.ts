import fs from 'fs';
import path from 'path';
import * as queries from '@snag/supabase-queries';
import { EXPO_APPS, ROOT, shipped } from './apps';

// The staff portal is its own site (`apps/staff`), and its reads and writes are
// their own entry point (`@snag/supabase-queries/staff`). None of it belongs in
// the apps households install. Nothing there is a secret — every `staff_*`
// function refuses a caller who is not on the staff list — but a household's
// phone has no business downloading the portal, and the one way it would start
// to is quietly: a staff function added back to the main export, or an import
// of the staff entry point from a screen. Both fail here instead.

describe('the staff portal stays out of the app', () => {
  it('exports nothing staff-only from the main entry point', () => {
    expect(Object.keys(queries).filter((name) => /staff/i.test(name))).toEqual([]);
  });

  it('keeps the portal-only helpers out of the main entry point too', () => {
    const portalOnly = ['adviceDraftFrom', 'adviceDraftProblems', 'cleanAdviceDraft', 'describeWait', 'supportReplyEmail'];
    expect(portalOnly.filter((name) => name in queries)).toEqual([]);
  });

  it('never imports the staff entry point from anything that ships', () => {
    const offenders = [
      ...EXPO_APPS.map((app) => path.join(ROOT, 'apps', app, 'src')),
      path.join(ROOT, 'packages/app-core'),
      path.join(ROOT, 'packages/integrations'),
    ].flatMap(shipped)
      .filter((f) => /@snag\/supabase-queries\/staff/.test(fs.readFileSync(f, 'utf8')))
      .map((f) => path.relative(ROOT, f));
    expect(offenders).toEqual([]);
  });
});
