import fs from 'fs';
import path from 'path';
import { EXPO_APPS, ROOT } from './apps';

/**
 * The web app manifest exists so an "Add to Home screen" shortcut gets a real
 * icon. Expo's export publishes one icon of its own — a favicon capped at 48px
 * by a hardcoded `[16, 32, 48]` in `@expo/cli` — so without the files under
 * `public/` the launcher upscales 48px to ~192px and the shortcut is blurry.
 *
 * That failure is invisible from inside the repo: the build still succeeds, the
 * app still loads, and the only place it shows up is on somebody's phone. So
 * the parts that would rot quietly are asserted here — the icons being present
 * at the sizes the manifest advertises, and the manifest agreeing with the
 * `web` block in app.json rather than drifting from it.
 */

const readJson = (file: string) => JSON.parse(fs.readFileSync(file, 'utf8'));

/** Width/height straight out of the PNG's IHDR chunk, so no image lib is needed. */
const pngSize = (file: string): { width: number; height: number } => {
  const header = Buffer.alloc(24);
  const fd = fs.openSync(file, 'r');
  try {
    fs.readSync(fd, header, 0, 24, 0);
  } finally {
    fs.closeSync(fd);
  }
  expect(header.subarray(0, 8)).toEqual(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
  return { width: header.readUInt32BE(16), height: header.readUInt32BE(20) };
};

describe.each(EXPO_APPS)('apps/%s', (app) => {
const APP_ROOT = path.join(ROOT, 'apps', app);
const PUBLIC_DIR = path.join(APP_ROOT, 'public');
const manifest = readJson(path.join(PUBLIC_DIR, 'manifest.webmanifest'));
const appJson = readJson(path.join(APP_ROOT, 'app.json'));
const indexHtml = fs.readFileSync(path.join(PUBLIC_DIR, 'index.html'), 'utf8');

describe('web app manifest', () => {
  it('advertises an icon big enough for a launcher', () => {
    // A home-screen icon is ~192px on a modern Android density. Anything
    // smaller as the largest icon and the launcher is upscaling again.
    const largest = Math.max(
      ...manifest.icons.map((icon: { sizes: string }) => Number(icon.sizes.split('x')[0]))
    );
    expect(largest).toBeGreaterThanOrEqual(512);
  });

  it('points at icons that exist, at the size it claims', () => {
    expect(manifest.icons.length).toBeGreaterThan(0);

    for (const icon of manifest.icons as { src: string; sizes: string; type: string }[]) {
      expect(icon.src.startsWith('/')).toBe(true);
      const file = path.join(PUBLIC_DIR, icon.src.replace(/^\//, ''));
      expect(fs.existsSync(file)).toBe(true);

      const [width, height] = icon.sizes.split('x').map(Number);
      expect(pngSize(file)).toEqual({ width, height });
      expect(icon.type).toBe('image/png');
    }
  });

  it('offers a maskable icon, so Android does not letterbox it', () => {
    // assets/icon.png is full-bleed with the mark inside the safe zone, so the
    // same file serves both purposes — but the purpose has to be declared or
    // Android pads the icon into a smaller square inside the squircle.
    const maskable = (manifest.icons as { purpose?: string }[]).filter((icon) =>
      (icon.purpose ?? 'any').split(/\s+/).includes('maskable')
    );
    expect(maskable.length).toBeGreaterThan(0);
  });

  it('agrees with the web block in app.json', () => {
    const web = appJson.expo.web;
    expect(manifest.name).toBe(web.name);
    expect(manifest.short_name).toBe(web.shortName);
    expect(manifest.description).toBe(web.description);
    expect(manifest.theme_color).toBe(web.themeColor);
    expect(manifest.background_color).toBe(web.backgroundColor);
  });

  // The Android system bars, and the black band that is their absence.
  //
  // In `standalone`, Chrome keeps the navigation bar outside the viewport and
  // paints it black — so an app whose ground is plaster ends at a black strip
  // holding the back/home/recents controls, and nothing in the page can reach
  // it: it is not the page's background showing through, it is a system bar.
  //
  // `fullscreen` is what removes it. Both bars go, the viewport reaches the
  // screen edge, and a swipe from either edge brings them back — which is
  // exactly `visibility: 'hidden'` + `behavior: 'overlay-swipe'`, the pair
  // app.json already configures for the *native* build through
  // expo-navigation-bar. The web export is what people actually install, and
  // until now it was the one build not asking for it.
  //
  // Stated in `display_override` rather than by moving `display`, because the
  // override is the ordered preference and `display` stays the answer for
  // anything that doesn't read one — iOS, which has no fullscreen mode, and
  // older Chrome. Losing this line is silent: the app still installs, still
  // launches without browser chrome, and quietly grows the band back.
  it('asks Android for the whole screen, falling back to standalone', () => {
    expect(manifest.display_override).toEqual(['fullscreen', 'standalone']);
    expect(manifest.display).toBe('standalone');
  });

  it('agrees with the native build about hiding the system bars', () => {
    // Two builds of one app disagreeing about whether Android's controls are
    // on screen is the kind of drift nothing else would catch: each is
    // configured in a different file, in a different vocabulary, and neither
    // build renders the other. If the plugin goes or its visibility flips,
    // this is where it gets said.
    const navBar = (appJson.expo.plugins as unknown[])
      .filter((entry): entry is [string, Record<string, unknown>] => Array.isArray(entry))
      .find(([name]) => name === 'expo-navigation-bar');

    expect(navBar).toBeDefined();
    expect(navBar![1].visibility).toBe('hidden');
    expect(manifest.display_override[0]).toBe('fullscreen');
  });

  it('starts at the root, which is the tab the navigator falls back to', () => {
    // "/" is deliberately unmapped in linking.ts, so it lands on the tab
    // navigator's initialRouteName rather than a matched route. See CLAUDE.md.
    expect(manifest.start_url).toBe('/');
    expect(manifest.scope).toBe('/');
  });
});

describe('web HTML shell', () => {
  it('links the manifest and an apple-touch-icon', () => {
    // Expo injects neither. iOS ignores the manifest entirely and reads
    // apple-touch-icon, so dropping either one costs a platform its icon.
    expect(indexHtml).toContain('rel="manifest"');
    expect(indexHtml).toContain('href="/manifest.webmanifest"');
    expect(indexHtml).toContain('rel="apple-touch-icon"');

    const appleIcon = indexHtml.match(/rel="apple-touch-icon"[^>]*href="([^"]+)"/);
    expect(appleIcon).not.toBeNull();
    const file = path.join(PUBLIC_DIR, appleIcon![1].replace(/^\//, ''));
    expect(fs.existsSync(file)).toBe(true);
    expect(pngSize(file)).toEqual({ width: 180, height: 180 });
  });

  it('keeps the placeholders the Expo template pipeline substitutes', () => {
    // createTemplateHtmlAsync replaces these by string match. Lose one and the
    // export still succeeds, having shipped the literal token to production.
    expect(indexHtml).toContain('id="expo-reset"');
    expect(indexHtml).toContain('id="root"');

    // Exactly once each, and this is not a style preference. Expo substitutes
    // them with String.replace, which replaces only the first occurrence — so a
    // second mention anywhere (a comment above the tag, say) silently swallows
    // the substitution and the real tag ships the literal token. A `lang` of
    // "%LANG_ISO_CODE%" and a browser tab reading "%WEB_TITLE%" is what that
    // looks like in production, and the export still exits 0.
    const occurrences = (token: string) => indexHtml.split(token).length - 1;
    expect(occurrences('%LANG_ISO_CODE%')).toBe(1);
    expect(occurrences('%WEB_TITLE%')).toBe(1);

    expect(indexHtml).toContain('<html lang="%LANG_ISO_CODE%">');
    expect(indexHtml).toContain('<title>%WEB_TITLE%</title>');
  });

  it('does not duplicate the meta tags Expo injects from app.json', () => {
    expect(indexHtml).not.toContain('name="theme-color"');
    expect(indexHtml).not.toContain('name="description"');
  });

  it('tells Chrome to resize the layout viewport for the keyboard', () => {
    // Half the keyboard story, and the half nothing else can assert: without
    // it Chrome leaves the layout viewport alone and anything pinned to the
    // bottom sits behind the keyboard. Safari ignores the directive, which is
    // what lib/keyboardInset.ts measures instead — and losing this line moves
    // a working Android build onto that fallback silently.
    const viewport = indexHtml.match(/<meta name="viewport"[^>]*content="([^"]+)"/);
    expect(viewport).not.toBeNull();
    expect(viewport![1]).toContain('interactive-widget=resizes-content');
    expect(viewport![1]).toContain('width=device-width');
  });

  // The directive that makes every safe-area inset in this app real.
  //
  // `react-native-safe-area-context` on web measures a fixed element padded by
  // `env(safe-area-inset-*)`, and those resolve to ZERO unless the viewport
  // opts into the display cutout. Without it iOS also lays the page out inside
  // the safe area, so a notched iPhone gets bands above and below in the page's
  // background rather than the app's.
  //
  // It is exactly the failure class the CSP and manifest tests exist for:
  // `useSafeAreaInsets()` still exists, still type-checks, still renders, and
  // still answers — with 0, which is a perfectly legitimate answer on a phone
  // with no cutout. Eleven screens pad by `insets.top` and none of them did
  // anything on the build people install, and nothing anywhere had an error.
  it('opts into the display cutout, without which every inset is zero', () => {
    const viewport = indexHtml.match(/<meta name="viewport"[^>]*content="([^"]+)"/);
    expect(viewport![1]).toContain('viewport-fit=cover');
  });

  // With the cutout covered, the bands and the overscroll show whatever is
  // behind the app. The app's ground is plaster; the browser's is white.
  it('paints the ground behind the app rather than leaving it white', () => {
    const reset = indexHtml.match(/<style id="expo-reset">([\s\S]*?)<\/style>/);
    expect(reset).not.toBeNull();
    expect(reset![1]).toMatch(/background-color:\s*#FAF9F6/i);
  });
});
});
