/** Procedural texture painting helpers. Colours are sRGB 0..1. */
import type { Texel } from './mesh';
import { sat, sm } from './mesh';

export type RGB = [number, number, number];
export function hex(h: string): RGB {
  const n = parseInt(h.replace('#', ''), 16);
  // Keep albedo inside a plausible range.
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((c) => Math.min(0.86, Math.max(0.06, c / 255))) as RGB;
}
export const mixc = (a: RGB, b: RGB, k: number): RGB => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
export const mulc = (a: RGB, k: number): RGB => [a[0] * k, a[1] * k, a[2] * k];
export const lum = (c: RGB) => c[0] * 0.3 + c[1] * 0.59 + c[2] * 0.11;

export function setc(t: Texel, c: RGB, k = 1, rough = -1, metal = -1) {
  if (k <= 0) return;
  if (k > 1) k = 1;
  t.r += (c[0] - t.r) * k; t.g += (c[1] - t.g) * k; t.b += (c[2] - t.b) * k;
  if (rough >= 0) t.rough += (rough - t.rough) * k;
  if (metal >= 0) t.metal += (metal - t.metal) * k;
}
export function shade(t: Texel, k: number) { t.r *= k; t.g *= k; t.b *= k; }

/** Antialiased inside mask for a signed distance (negative inside). */
export let AA = 0.0015;
export const setAA = (a: number) => { AA = a; };
export const fill = (d: number) => sat(0.5 - d / (AA * 1.4));
export const line = (d: number, w: number) => sat((w * 0.5 + AA * 0.7 - Math.abs(d)) / (AA * 1.4)) * Math.min(1, w / (AA * 1.1) + 0.25);

export const sdBox = (x: number, y: number, hw: number, hh: number, r = 0) => {
  const qx = Math.abs(x) - hw + r, qy = Math.abs(y) - hh + r;
  return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - r;
};

/** Garment seam at signed distance d, running along coordinate `along`. */
export function seam(t: Texel, d: number, along: number, thread: RGB | null, off = 0.004, strength = 1) {
  const ad = Math.abs(d);
  if (ad > 0.03) return;
  const groove = Math.exp(-(d * d) / (0.0018 * 0.0018 * Math.max(1, AA / 0.0015)));
  const puff = sm(0, 0.012, ad);
  t.h -= (0.002 * groove + 0.0016 * (1 - puff)) * strength;
  t.ao *= 1 - 0.36 * groove * strength;
  if (thread) {
    const dist = Math.abs(ad - Math.max(off + 0.001, AA * 2.4));
    const m = line(dist, Math.max(0.002, AA * 1.1));
    if (m > 0) {
      const per = Math.max(0.007, AA * 4.5), f = along / per, dash = 0.45 + 0.55 * sm(0.0, 0.25, Math.abs(f - Math.floor(f) - 0.5) * 2);
      setc(t, thread, m * dash * strength);
      t.h += 0.0013 * m * dash;
    }
  }
}

/** Raised panel with an optional stitched border. `d` negative inside. */
export function panel(t: Texel, d: number, along: number, c: RGB, thread: RGB | null, rough = -1, lift = 0) {
  if (d > 0.03) return;
  const m = fill(d);
  setc(t, c, m, rough);
  t.h += lift * sm(0.004, -0.006, d);
  seam(t, d, along, thread);
}

// ---- noise ----
function hash(x: number, y: number, z: number) {
  let h = (x * 374761393 + y * 668265263 + z * 1440662683) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
export function noise3(x: number, y: number, z: number) {
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z);
  let fx = x - xi, fy = y - yi, fz = z - zi;
  fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy); fz = fz * fz * (3 - 2 * fz);
  const l = (a: number, b: number, k: number) => a + (b - a) * k;
  return l(
    l(l(hash(xi, yi, zi), hash(xi + 1, yi, zi), fx), l(hash(xi, yi + 1, zi), hash(xi + 1, yi + 1, zi), fx), fy),
    l(l(hash(xi, yi, zi + 1), hash(xi + 1, yi, zi + 1), fx), l(hash(xi, yi + 1, zi + 1), hash(xi + 1, yi + 1, zi + 1), fx), fy), fz);
}
export const fbm3 = (x: number, y: number, z: number) => noise3(x, y, z) * 0.55 + noise3(x * 2.1 + 5, y * 2.1, z * 2.1) * 0.3 + noise3(x * 4.3, y * 4.3 + 9, z * 4.3) * 0.15;
export const hash2 = (x: number, y: number) => hash(x, y, 17);

// ---- stroke font (4 x 6 grid) ----
const FONT: Record<string, string> = {
  A: '0,6 0,2 1,0 3,0 4,2 4,6|0,4 4,4', B: '0,6 0,0 3,0 4,1 4,2 3,3 0,3|3,3 4,4 4,5 3,6 0,6', C: '4,1 3,0 1,0 0,1 0,5 1,6 3,6 4,5',
  D: '0,0 0,6 2.5,6 4,4.5 4,1.5 2.5,0 0,0', E: '4,0 0,0 0,6 4,6|0,3 3,3', F: '4,0 0,0 0,6|0,3 3,3', G: '4,1 3,0 1,0 0,1 0,5 1,6 3,6 4,5 4,3 2,3',
  H: '0,0 0,6|4,0 4,6|0,3 4,3', I: '1,0 3,0|2,0 2,6|1,6 3,6', J: '4,0 4,5 3,6 1,6 0,5', K: '0,0 0,6|4,0 0,3.5|1.3,2.6 4,6', L: '0,0 0,6 4,6',
  M: '0,6 0,0 2,3 4,0 4,6', N: '0,6 0,0 4,6 4,0', O: '1,0 3,0 4,1 4,5 3,6 1,6 0,5 0,1 1,0', P: '0,6 0,0 3,0 4,1 4,2.5 3,3.5 0,3.5',
  Q: '1,0 3,0 4,1 4,5 3,6 1,6 0,5 0,1 1,0|2.5,4.5 4,6.3', R: '0,6 0,0 3,0 4,1 4,2.5 3,3.5 0,3.5|2,3.5 4,6', S: '4,1 3,0 1,0 0,1 0,2 1,3 3,3 4,4 4,5 3,6 1,6 0,5',
  T: '0,0 4,0|2,0 2,6', U: '0,0 0,5 1,6 3,6 4,5 4,0', V: '0,0 2,6 4,0', W: '0,0 1,6 2,3 3,6 4,0', X: '0,0 4,6|4,0 0,6', Y: '0,0 2,3 4,0|2,3 2,6', Z: '0,0 4,0 0,6 4,6',
  '0': '1,0 3,0 4,1 4,5 3,6 1,6 0,5 0,1 1,0', '1': '0.8,1.2 2.2,0 2.2,6', '2': '0,1 1,0 3,0 4,1 4,2.3 0,6 4,6', '3': '0,0 4,0 2,2.5 3,2.5 4,3.5 4,5 3,6 1,6 0,5',
  '4': '3,6 3,0 0,4.3 4,4.3', '5': '4,0 0,0 0,2.7 3,2.7 4,3.7 4,5 3,6 0,6', '6': '3.6,0 1,0.4 0,2 0,5 1,6 3,6 4,5 4,3.7 3,2.7 0,2.9', '7': '0,0 4,0 1.5,6',
  '8': '1,3 0,2 0,1 1,0 3,0 4,1 4,2 3,3 1,3 0,4 0,5 1,6 3,6 4,5 4,4 3,3', '9': '4,3.2 1,3.3 0,2.3 0,1 1,0 3,0 4,1 4,4 3,5.6 0.4,6', '-': '0.5,3 3.5,3', '&': '4,6 0.6,2 0.6,0.8 1.5,0 2.6,0.6 2.6,1.6 0,4.2 0,5.2 1,6 2.4,6 4,4',
};
const GLYPH = new Map<string, number[][]>();
for (const [ch, src] of Object.entries(FONT)) {
  const segs: number[][] = [];
  for (const part of src.split('|')) {
    const p = part.split(' ').map((s) => s.split(',').map(Number));
    for (let i = 0; i + 1 < p.length; i++) segs.push([p[i][0], p[i][1], p[i + 1][0], p[i + 1][1]]);
  }
  GLYPH.set(ch, segs);
}

/** Signed distance to centred italic text of cap height `size`. x right, y up. */
export function text(str: string, x: number, y: number, size: number, weight = 0.1, wide = 1.15): number {
  const k = size / 6, adv = 6.2 * k * wide, total = adv * str.length;
  const yy = (size / 2 - y) / k;
  if (yy < -1.5 || yy > 7.5) return 1;
  const xx = (x + total / 2) / (k * wide) - (3 - yy) * 0.2;
  if (xx < -1 || xx > str.length * 6.2) return 1;
  const ci = Math.floor((xx + 0.5) / 6.2), segs = GLYPH.get(str[Math.min(str.length - 1, Math.max(0, ci))]?.toUpperCase());
  if (!segs) return 1;
  const gx = xx - ci * 6.2 - 0.6;
  let best = 1e9;
  for (let i = 0; i < segs.length; i++) {
    const s = segs[i], ax = (gx - s[0]) * wide, ay = yy - s[1], bx = (s[2] - s[0]) * wide, by = s[3] - s[1];
    const h = sat((ax * bx + ay * by) / (bx * bx + by * by));
    const d = Math.hypot(ax - bx * h, ay - by * h);
    if (d < best) best = d;
  }
  return best * k - weight * size;
}
