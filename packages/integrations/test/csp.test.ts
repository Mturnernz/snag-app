import { readFileSync } from 'fs';
import { join } from 'path';
import { EXPO_APPS, ROOT } from './apps';
import { APPS } from '../links';

// The deployed CSP is part of whether this app works, not just whether it is
// safe — and it is the one part of the app no test, no typecheck and no local
// `expo start` ever sees, because the header only exists on Netlify. Getting it
// wrong takes down a whole feature in production while everything here stays
// green, which is exactly what happened: connect-src shipped without blob:, so
// `readForUpload` could not read a single picked file, and every upload on the
// web build failed for a day saying "no connection".
//
// So this pins the schemes the app's own code depends on. It cannot check the
// deployed header — only that the file we deploy still says what the code
// needs.

describe.each(EXPO_APPS)('apps/%s', (app) => {
const CSP = (() => {
  const toml = readFileSync(join(ROOT, 'apps', app, 'netlify.toml'), 'utf8');
  const match = toml.match(/Content-Security-Policy\s*=\s*"([^"]+)"/);
  if (!match) throw new Error(`No Content-Security-Policy in apps/${app}/netlify.toml`);
  return match[1];
})();

const directive = (name: string): string[] => {
  const found = CSP.split(';')
    .map((part) => part.trim())
    .find((part) => part === name || part.startsWith(`${name} `));
  if (!found) throw new Error(`No ${name} in the deployed CSP`);
  return found.split(/\s+/).slice(1);
};

describe('the web build’s deployed CSP', () => {
  // Two different needs, and satisfying one says nothing about the other:
  // img-src renders the thumbnail, connect-src reads the bytes. img-src alone
  // is the state that broke uploads while leaving the picker looking perfect.
  it('allows blob: where the picker previews a photo', () => {
    expect(directive('img-src')).toContain('blob:');
  });

  it('allows blob: where readForUpload fetches that photo back', () => {
    // Chrome does not let 'self' cover blob:, whatever the blob's origin.
    expect(directive('connect-src')).toContain('blob:');
  });

  // Error reports go to whichever regional ingest host the DSN names. Blocked,
  // a report fails in the same silence every other blocked request does, and
  // monitoring looks switched on while nothing ever arrives.
  it('allows Sentry’s ingest hosts, in every region a DSN can name', () => {
    expect(directive('connect-src')).toEqual(
      expect.arrayContaining([
        'https://*.ingest.sentry.io',
        'https://*.ingest.us.sentry.io',
        'https://*.ingest.de.sentry.io',
      ]),
    );
  });

  it('allows the Supabase origin the client talks to, over both protocols', () => {
    expect(directive('connect-src')).toEqual(
      expect.arrayContaining(['https://*.supabase.co', 'wss://*.supabase.co']),
    );
  });

  // The custom domain Supabase answers on. Without it the build points at
  // auth.snaghq.co.nz and every request is blocked in the same silence.
  it('allows the custom Supabase domain, over both protocols', () => {
    expect(directive('connect-src')).toEqual(
      expect.arrayContaining(['https://auth.snaghq.co.nz', 'wss://auth.snaghq.co.nz']),
    );
    expect(directive('img-src')).toContain('https://auth.snaghq.co.nz');
  });

  // Not a load-bearing upload path, but the reason the header exists at all —
  // a framed copy of the app is how a QR-code landing page becomes a phishing
  // shell, and it would be quietly lost in an edit to the line above.
  it('still refuses to be framed', () => {
    expect(directive('frame-ancestors')).toEqual(["'none'"]);
  });
});

// An extract is handed over as a Blob, an object URL and an anchor carrying
// `download`. Verified against this exact policy in Chromium: the download
// fires and no violation is logged. What would silently kill it is `sandbox`,
// which blocks downloads unless it names allow-downloads — and a sandbox
// directive is the sort of thing added to a policy for unrelated reasons.
//
// Nothing else in the policy governs it: a download is a navigation, not a
// fetch, so connect-src does not apply, and object-src covers <object>/<embed>
// rather than <a download>.
describe('the directives an extract download depends on', () => {
  it('never sandboxes the page, which would block downloads outright', () => {
    expect(CSP).not.toMatch(/\bsandbox\b/);
  });

  // Both renderers are bundled because they have to be: no CDN is reachable
  // under default-src 'self', and "output": "single" leaves no lazy chunk to
  // fetch either. If this ever loosens, that reasoning is stale.
  it('still allows no third-party origin to be fetched at export time', () => {
    expect(directive('default-src')).toEqual(["'self'"]);
  });
});

// Not the CSP, but the same class of failure: something the deployed site does
// that nothing local enforces, and whose absence is silent until somebody in a
// kitchen points a camera at a code.
describe('the SPA rewrite a join code depends on', () => {
  const TOML = readFileSync(join(ROOT, 'apps', app, 'netlify.toml'), 'utf8');

  // `/join/<token>` is a path, not a query string, and the export publishes one
  // index.html and no /join directory. Without a catch-all rewrite Netlify
  // answers 404 before the app loads at all — so the QR would be dead on
  // arrival with everything here green and nothing in the app able to say why.
  /** Every [[redirects]] block, in order, as Netlify reads them. */
  const redirects = () => TOML.split('[[redirects]]').slice(1).map((block) => ({
    from: block.match(/from\s*=\s*"([^"]+)"/)?.[1],
    to: block.match(/to\s*=\s*"([^"]+)"/)?.[1],
    status: block.match(/status\s*=\s*(\d+)/)?.[1],
    force: /force\s*=\s*true/.test(block.split(/\n\s*\n/)[0]),
  }));

  it('serves index.html for a path the export never wrote a file for', () => {
    const rewrite = redirects().find((one) => one.from === '/*');
    expect(rewrite).toEqual({ from: '/*', to: '/index.html', status: '200', force: false });
  });

  if (app === 'mobile') {
    // QR codes encoding snagv1.netlify.app were printed and put on walls. The old
    // host sends people to the current one with the path kept, so a printed
    // /join/<token> still lands on the join question — and it comes before the
    // catch-all, because Netlify takes the first rule that matches.
    it('sends the old address to the current one, path and all', () => {
      const all = redirects();
      const old = all.findIndex((one) => one.from === 'https://snagv1.netlify.app/*');
      expect(old).toBeGreaterThanOrEqual(0);
      expect(all[old]).toEqual({
        from: 'https://snagv1.netlify.app/*',
        to: 'https://app.snaghq.co.nz/:splat',
        status: '301',
        force: true,
      });
      expect(old).toBeLessThan(all.findIndex((one) => one.from === '/*'));
    });
  }

  // A project link sent while Projects was a tab here.
  if (app === 'mobile') {
    it('sends an old project link to the app that has projects now', () => {
      const all = redirects();
      const at = all.findIndex((one) => one.from === '/projects/*');
      expect(all[at]).toEqual({
        from: '/projects/*', to: `${APPS.projects.url}/projects/:splat`, status: '301', force: true,
      });
      expect(at).toBeLessThan(all.findIndex((one) => one.from === '/*'));
    });
  }

  // A QR landing page inside an iframe is the classic phishing shell: the code
  // looks like it came from Snag and the page around it is somebody else's.
  it('refuses to be framed, which is what a join landing page invites', () => {
    expect(directive('frame-ancestors')).toEqual(["'none'"]);
  });
});
});
