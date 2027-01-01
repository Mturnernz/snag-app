/** The shapes every drawing is made of. Each answers a piece of SVG as a string. */
export const b = (x: number, y: number, w: number, h: number, f: string, r = 0) =>
  `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="${f}"/>`;
export const o = (x: number, y: number, r: number, f: string) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${f}"/>`;
export const l = (d: string, c: string, w = 3) =>
  `<path d="${d}" stroke="${c}" stroke-width="${w}" fill="none" stroke-linecap="round"/>`;
export const p = (d: string, f: string) => `<path d="${d}" fill="${f}"/>`;
export const N = (n: number) => [...Array(n).keys()];
