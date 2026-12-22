import { APPS, LINKS } from '@snag/integrations/links';
import { config } from '../appConfig';
import { linking } from './linking';

/**
 * A path that resolves and a path that is preserved are one decision. A link
 * that works signed in and drops everybody else on the front tab is worse than
 * one that never worked.
 */
const screens = linking.config!.screens as Record<string, any>;
const paths = Object.values(screens).filter((v): v is string => typeof v === 'string');

it.each(LINKS.filter((l) => l.app === config.id).map((l) => l.path))(
  'opens %s and keeps it across signing in', (path) => {
    expect(paths.some((p) => p.replace(/:\w+$/, ':id') === path.slice(1))).toBe(true);
    expect(config.preservedPaths.some((rule) => rule.test(path.replace(':id', 'abc')))).toBe(true);
  },
);

it('answers its own address and scheme, and no other app\'s', () => {
  expect(linking.prefixes).toEqual([
    `${config.scheme}://`, APPS[config.id].url,
    // Printed on QR codes that are still on walls.
    'https://snagv1.netlify.app',
  ]);
  expect(config.scheme).toBe(require('../../app.json').expo.scheme);
});

it('leaves projects to the app that has them', () => {
  // `netlify.toml` redirects the old links before this app loads.
  expect(paths.some((p) => p.startsWith('projects'))).toBe(false);
});

it('leaves / and the join code alone', () => {
  // An unmatched URL falls through to the first tab; joining is a gate, not a screen.
  expect(paths).not.toContain('');
  expect(paths.some((p) => p.startsWith('join'))).toBe(false);
});
