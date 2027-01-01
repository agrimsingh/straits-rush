/** Colour and SVG helpers for drawn artwork. */

function rgb(c: string): [number, number, number] {
  let s = (c || '').trim().replace('#', '');
  if (s.length === 3) s = s.replace(/./g, '$&$&');
  const n = parseInt(s, 16);
  if (s.length !== 6 || Number.isNaN(n)) return [15, 163, 160];
  return [n >> 16, (n >> 8) & 255, n & 255];
}
/** Mix colour a toward b by t. */
export function mix(a: string, b: string, t: number): string {
  const x = rgb(a), y = rgb(b);
  return '#' + x.map((v, i) => Math.round(v + (y[i] - v) * t).toString(16).padStart(2, '0')).join('');
}
export const dark = (c: string, t = 0.3) => mix(c, '#08141A', t);
export const light = (c: string, t = 0.3) => mix(c, '#FFF8EA', t);

export const p = (d: string, f: string, x = '') => `<path d="${d}" fill="${f}"${x ? ' ' + x : ''}/>`;
export const ln = (d: string, c: string, w: number, x = '') => `<path d="${d}" fill="none" stroke="${c}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"${x ? ' ' + x : ''}/>`;
export const ci = (x: number, y: number, r: number, f: string, extra = '') => `<circle cx="${x}" cy="${y}" r="${r}" fill="${f}"${extra ? ' ' + extra : ''}/>`;
export const el = (x: number, y: number, rx: number, ry: number, f: string, extra = '') => `<ellipse cx="${x}" cy="${y}" rx="${rx}" ry="${ry}" fill="${f}"${extra ? ' ' + extra : ''}/>`;
export const rc = (x: number, y: number, w: number, h: number, f: string, r = 0) => `<rect x="${x}" y="${y}" width="${w}" height="${h}"${r ? ` rx="${r}"` : ''} fill="${f}"/>`;
export const g = (t: string, b: string, x = '') => `<g transform="${t}"${x ? ' ' + x : ''}>${b}</g>`;
export const op = (o: number) => `opacity="${o}"`;
export const mirror = (b: string, w = 200) => b + g(`matrix(-1 0 0 1 ${w} 0)`, b);

export function hashId(s: string) { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return h >>> 0; }
export function seeded(seed: number) { let a = seed >>> 0 || 1; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
export const f1 = (n: number) => Math.round(n * 10) / 10;
