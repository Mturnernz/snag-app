import fs from 'fs';
import path from 'path';

/** The repository, and every Expo app in it. The specs here hold all of them to the same rules. */
export const ROOT = path.resolve(__dirname, '..', '..', '..');
export const EXPO_APPS = fs.readdirSync(path.join(ROOT, 'apps'))
  .filter((app) => fs.existsSync(path.join(ROOT, 'apps', app, 'app.json')));

/** Every source file under a directory that reaches a bundle. */
export const shipped = (dir: string): string[] => fs.readdirSync(dir, { withFileTypes: true }).flatMap((d) => {
  if (d.name === 'node_modules' || d.name === 'test') return [];
  const full = path.join(dir, d.name);
  if (d.isDirectory()) return shipped(full);
  return /\.tsx?$/.test(d.name) && !/\.test\.tsx?$/.test(d.name) ? [full] : [];
});
