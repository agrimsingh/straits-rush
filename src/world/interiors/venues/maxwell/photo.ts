import type { Rect } from '../../kit/atlas';
import type { Batch, Surf } from '../../kit/batch';
import { MP } from './shade';
import { SoftBatch } from './soft';

const lo = (b: Batch) => b instanceof SoftBatch && b.coarse > 0;

/** One baked photograph: sheet rect, relief grid [nx, ny, ...], silhouette spans per row and aspect. */
export interface Pic { r: Rect; h?: number[]; s?: number[]; a?: number; c?: number }
export type Photos = Record<string, Pic>;

/** Photographs in use while generating; null builds the procedural fittings. */
export let PH: Photos | null = null;
export const usePhotos = (p: Photos | null) => { PH = p; };

const surfs = new Map<string, Surf>();
/** Surface showing the sheet. `keep` is how much of the photograph's own light survives. */
export function ps(rough = 0.6, keep = 0.5, tint = 0xffffff, e = 0): Surf {
  const k = `${rough}/${keep}/${tint}/${e}`;
  let s = surfs.get(k);
  if (!s) surfs.set(k, (s = { c: tint, r: rough, m: keep, e, p: MP.photo }));
  return s;
}
export const pic = (n: string) => PH![n];

/** Part of a rect, in 0..1 with v up. */
export const sub = (r: Rect, u0: number, v0: number, u1: number, v1: number): Rect => [r[0] + (r[2] - r[0]) * u0, r[1] + (r[3] - r[1]) * v0, r[0] + (r[2] - r[0]) * u1, r[1] + (r[3] - r[1]) * v1];

function height(p: Pic, u: number, v: number) {
  const h = p.h; if (!h) return 0.5;
  const nx = h[0], ny = h[1], x = Math.min(nx - 1e-4, Math.max(0, u * nx)), y = Math.min(ny - 1e-4, Math.max(0, v * ny)), i = Math.floor(x), j = Math.floor(y), fx = x - i, fy = y - j;
  const at = (a: number, b: number) => h[2 + b * (nx + 1) + a] / 99;
  return (at(i, j) * (1 - fx) + at(i + 1, j) * fx) * (1 - fy) + (at(i, j + 1) * (1 - fx) + at(i + 1, j + 1) * fx) * fy;
}

/**
 * Grid surface. `f(s, t, out)` fills position and normal; uv runs over rect r.
 * The grid winds counter-clockwise in (s, t).
 */
function grid(b: Batch, r: Rect, nu: number, nv: number, f: (s: number, t: number, o: number[]) => void) {
  const k = b.count, o = [0, 0, 0, 0, 0, 1];
  for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
    const s = i / nu, t = j / nv; f(s, t, o);
    b.vert(o[0], o[1], o[2], o[3], o[4], o[5], r[0] + (r[2] - r[0]) * s, r[1] + (r[3] - r[1]) * t);
  }
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = k + j * (nu + 1) + i; b.tri(a, a + 1, a + nu + 2); b.tri(a, a + nu + 2, a + nu + 1); }
}

/** Upright relief facing +z, showing the window `w` of the picture. */
export function relief(b: Batch, n: string, x0: number, y0: number, x1: number, y1: number, z: number, amp = 0.04, w: Rect = [0, 0, 1, 1], nu = 12, nv = 8) {
  const p = pic(n), flip = w[2] < w[0];
  if (amp <= 0 || lo(b)) { nu = 1; nv = 1; amp = 0; }
  grid(b, sub(p.r, ...w), nu, nv, (s, t, o) => {
    const u = w[0] + (w[2] - w[0]) * s, v = w[1] + (w[3] - w[1]) * t, e = 0.04, d = flip ? -e : e;
    const edge = Math.min(1, Math.min(s, 1 - s, t, 1 - t) * 8);
    o[0] = x0 + (x1 - x0) * s; o[1] = y0 + (y1 - y0) * t; o[2] = z + amp * height(p, u, v) * edge;
    o[3] = amp ? -(height(p, u + d, v) - height(p, u - d, v)) * 0.5 : 0; o[4] = amp ? -(height(p, u, v + e) - height(p, u, v - e)) * 0.5 : 0; o[5] = 1;
  });
}

/** Horizontal bed of food or goods, heaped by `dome` and broken up by the picture's relief. */
export function bed(b: Batch, n: string, x: number, y: number, z: number, w: number, d: number, dome: number, amp: number, win: Rect = [0, 0, 1, 1], g = 6) {
  const p = pic(n);
  if (lo(b)) g = 2;
  const H = (s: number, t: number) => Math.pow(Math.max(0, Math.sin(s * Math.PI) * Math.sin(t * Math.PI)), 0.6) * (dome + amp * (height(p, win[0] + (win[2] - win[0]) * s, win[1] + (win[3] - win[1]) * t) - 0.5));
  grid(b, sub(p.r, ...win), g, g, (s, t, o) => {
    const e = 0.08;
    o[0] = x + (s - 0.5) * w; o[1] = y + H(s, t); o[2] = z + (0.5 - t) * d;
    o[3] = -(H(s + e, t) - H(s - e, t)) / (2 * e * w) * 0.6; o[4] = 1; o[5] = (H(s, t + e) - H(s, t - e)) / (2 * e * d) * 0.6;
  });
}

/** Round serving seen from above: a polar mesh whose rings follow `prof(t)` (t 0 centre, 1 rim) plus relief. */
export function serving(b: Batch, n: string, x: number, y: number, z: number, r: number, prof: (t: number) => number, amp: number, rings = 4, seg = 16, rot = 0, crop = 1) {
  const p = pic(n), R = p.r, k = b.count;
  if (lo(b)) { rings = 1; seg = 8; }
  const H = (t: number, a: number) => prof(t) + amp * height(p, 0.5 + Math.cos(a + rot) * t * 0.5 * crop, 0.5 + Math.sin(a + rot) * t * 0.5 * crop);
  const put = (t: number, a: number) => {
    const cs = Math.cos(a), sn = Math.sin(a), e = 0.06, sl = (H(Math.min(1, t + e), a) - H(Math.max(0, t - e), a)) / (2 * e * r) * 0.5;
    b.vert(x + cs * r * t, y + H(t, a), z - sn * r * t, -cs * sl, 1, sn * sl, R[0] + (R[2] - R[0]) * (0.5 + Math.cos(a + rot) * t * 0.5 * crop), R[1] + (R[3] - R[1]) * (0.5 + Math.sin(a + rot) * t * 0.5 * crop));
  };
  put(0, 0);
  for (let j = 1; j <= rings; j++) for (let i = 0; i < seg; i++) put(j / rings, (i / seg) * Math.PI * 2);
  for (let i = 0; i < seg; i++) {
    const q = (i + 1) % seg; b.tri(k, k + 1 + i, k + 1 + q);
    for (let j = 1; j < rings; j++) { const a = k + 1 + (j - 1) * seg, c = a + seg; b.tri(a + i, c + i, c + q); b.tri(a + i, c + q, a + q); }
  }
}

/**
 * Closed body lofted through the silhouette of a photograph, standing on y with height h.
 * `thick` is depth over width; `boxy` squares the section.
 */
export function body(b: Batch, n: string, x: number, y: number, z: number, h: number, thick = 0.7, seg = 10, boxy = 1, step = 1) {
  if (lo(b)) { seg = 6; step = Math.max(step, 3); }
  const p = pic(n), S = p.s!, R = p.r, rows = S.length / 2 - 1, w = h * p.a!, k = b.count;
  let m = 0;
  const count = Math.ceil(rows / step);
  for (let q = 0; q <= count; q++, m++) {
    const j = Math.min(rows, q * step);
    const t = j / rows, l = S[j * 2], r = S[j * 2 + 1], c = (l + r) / 2, hw = Math.max(0.01, (r - l) / 2) * (j === 0 || j === rows ? (boxy < 1 ? 0.97 : 0.85) : 1);
    const j0 = Math.max(0, j - 1), j1 = Math.min(rows, j + 1), slope = (((S[j1 * 2 + 1] - S[j1 * 2]) - (S[j0 * 2 + 1] - S[j0 * 2])) * 0.5 * w) / (((j1 - j0) / rows) * h);
    for (let i = 0; i < seg; i++) {
      const a = (i / seg) * Math.PI * 2, ca = Math.cos(a), sa = Math.sin(a);
      const ex = Math.sign(ca) * Math.abs(ca) ** boxy, ez = Math.sign(sa) * Math.abs(sa) ** boxy;
      // Pull the projection in from the outline so the flanks keep some texture.
      const u = c + ex * hw * 0.9;
      b.vert(x + (c - 0.5 + ex * hw) * w, y + t * h, z + ez * hw * w * thick, ca, Math.max(-0.8, Math.min(0.8, -slope)) * 0.6, sa / Math.max(thick, 0.4), R[0] + (R[2] - R[0]) * u, R[1] + (R[3] - R[1]) * t);
    }
  }
  for (let j = 0; j < m - 1; j++) for (let i = 0; i < seg; i++) { const a = k + j * seg + i, c = k + j * seg + ((i + 1) % seg); b.tri(a, a + seg, c + seg); b.tri(a, c + seg, c); }
  const top = k + (m - 1) * seg;
  for (let i = 1; i < seg - 1; i++) { b.tri(k, k + i, k + i + 1); b.tri(top, top + i + 1, top + i); }
}

/** Soft bag standing on y: a rounded, creased body that narrows toward its mouth. */
export function pouch(b: Batch, r: Rect, x: number, y: number, z: number, rx: number, h: number, rz: number, pinch: number, seed: number, sq = 2.4) {
  const seg = lo(b) ? 6 : 10, rows = lo(b) ? 2 : 4, k = b.count;
  for (let j = 0; j <= rows; j++) {
    const t = j / rows, rad = j === rows ? 0.12 : j === 0 ? 0.72 : 1 - pinch * Math.max(0, t - 0.3) ** 1.5 * 1.8;
    for (let i = 0; i <= seg; i++) {
      const a = ((i % seg) / seg) * Math.PI * 2, c = Math.cos(a), s = -Math.sin(a);
      const e = 1 / (Math.abs(c) ** sq + Math.abs(s) ** sq) ** (1 / sq);
      const q = Math.max(0.1, rad) * e * (1 + 0.09 * Math.sin(a * 3 + seed * 7 + t * 4) + 0.05 * Math.sin(a * 5 - seed * 3 + t * 7));
      b.vert(x + c * q * rx, y + h * t, z + s * q * rz, c, j === rows ? 1 : 0.3, s, r[0] + (r[2] - r[0]) * (1 - Math.abs((i / seg) * 2 - 1)), r[1] + (r[3] - r[1]) * t);
    }
  }
  for (let j = 0; j < rows; j++) for (let i = 0; i < seg; i++) { const q = k + j * (seg + 1) + i; b.tri(q, q + 1, q + seg + 2); b.tri(q, q + seg + 2, q + seg + 1); }
  const top = k + rows * (seg + 1);
  for (let i = 1; i < seg - 1; i++) b.tri(top, top + i, top + i + 1);
}

/** Hanging cloth facing +z, gathered into folds. */
export function drape(b: Batch, r: Rect, x: number, y: number, z: number, w: number, h: number, seed: number) {
  const n = lo(b) ? 1 : 10;
  grid(b, r, n, lo(b) ? 1 : 3, (s, t, o) => {
    const ph = s * 15 + seed, amp = 0.012 + 0.012 * (1 - t);
    o[0] = x + (s - 0.5) * w * (1.1 - 0.3 * t); o[1] = y + t * h + (1 - t) * 0.02 * Math.sin(s * 7 + seed); o[2] = z + Math.sin(ph) * amp;
    o[3] = -Math.cos(ph) * 0.7; o[4] = 0; o[5] = 1;
  });
}

/** Box clad on its sides and, optionally, its top. */
export function clad(b: Batch, r: Rect, x: number, y: number, z: number, w: number, h: number, d: number, top?: Rect) {
  const x0 = x - w / 2, x1 = x + w / 2, z0 = z - d / 2, z1 = z + d / 2, y1 = y + h;
  b.quad([x0, y, z1], [x1, y, z1], [x1, y1, z1], [x0, y1, z1], r).quad([x1, y, z0], [x0, y, z0], [x0, y1, z0], [x1, y1, z0], r);
  b.quad([x1, y, z1], [x1, y, z0], [x1, y1, z0], [x1, y1, z1], r).quad([x0, y, z0], [x0, y, z1], [x0, y1, z1], [x0, y1, z0], r);
  if (top) b.quad([x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], top);
}

/** Cylinder wall wrapped with a picture, mirrored so the seam closes. */
export function wrap(b: Batch, r: Rect, x: number, y: number, z: number, r0: number, r1: number, h: number, seg = 12) {
  const k = b.count;
  if (lo(b)) seg = 6;
  for (let i = 0; i <= seg; i++) {
    const a = (i / seg) * Math.PI * 2, c = Math.cos(a), s = -Math.sin(a), u = r[0] + (r[2] - r[0]) * (1 - Math.abs((i / seg) * 2 - 1));
    b.vert(x + c * r0, y, z + s * r0, c, 0, s, u, r[1]); b.vert(x + c * r1, y + h, z + s * r1, c, 0, s, u, r[3]);
  }
  for (let i = 0; i < seg; i++) { const j = k + i * 2; b.tri(j, j + 2, j + 3); b.tri(j, j + 3, j + 1); }
}

/** Turned solid following `prof` ([radius, height] from the bottom up) and wearing a picture. */
export function lathed(b: Batch, r: Rect, x: number, y: number, z: number, prof: [number, number][], seg = 12) {
  if (lo(b)) seg = Math.min(seg, 6);
  const k = b.count, n = prof.length, top = prof[n - 1][1] - prof[0][1] || 1;
  for (let j = 0; j < n; j++) {
    const [rad, h] = prof[j], a0 = prof[Math.max(0, j - 1)], a1 = prof[Math.min(n - 1, j + 1)], dr = a1[0] - a0[0], dy = a1[1] - a0[1];
    for (let i = 0; i <= seg; i++) {
      const a = (i / seg) * Math.PI * 2, c = Math.cos(a), s = -Math.sin(a);
      b.vert(x + c * rad, y + h, z + s * rad, c * dy, -dr, s * dy, r[0] + (r[2] - r[0]) * (1 - Math.abs((i / seg) * 2 - 1)), r[1] + (r[3] - r[1]) * ((h - prof[0][1]) / top));
    }
  }
  for (let j = 0; j < n - 1; j++) for (let i = 0; i < seg; i++) { const q = k + j * (seg + 1) + i; b.tri(q, q + 1, q + seg + 2); b.tri(q, q + seg + 2, q + seg + 1); }
}

/** Leaf cut to its silhouette, lying along +z from the origin with its edges curled up. Drawn on both sides. */
export function leafSheet(b: Batch, n: string, len: number, wid: number, lift: number, curl: number, seed: number) {
  const p = pic(n), S = p.s!, R = p.r, rows = S.length / 2 - 1, C = 8;
  for (const side of [1, -1]) {
    const k = b.count;
    for (let j = 0; j <= rows; j++) {
      const t = j / rows, q0 = Math.max(0, j - 1), q1 = Math.min(rows, j + 1);
      const l = (S[q0 * 2] + S[j * 2] * 2 + S[q1 * 2]) / 4, r = (S[q0 * 2 + 1] + S[j * 2 + 1] * 2 + S[q1 * 2 + 1]) / 4;
      for (let i = 0; i <= C; i++) {
        const u = l + ((r - l) * i) / C, e = (i / C) * 2 - 1;
        const y = lift * Math.sin(t * 2.9) + curl * e * e * (0.3 + t) * (1 - t * 0.6) + 0.002 * Math.sin(t * 13 + e * 4 + seed) * Math.abs(e);
        b.vert((u - 0.5) * wid, y, t * len, -e * 0.5 * side, side, -0.2 * side, R[0] + (R[2] - R[0]) * u, R[1] + (R[3] - R[1]) * t);
      }
    }
    for (let j = 0; j < rows; j++) for (let i = 0; i < C; i++) {
      const q = k + j * (C + 1) + i, w = q + C + 1;
      if (side > 0) { b.tri(q, w, w + 1); b.tri(q, w + 1, q + 1); } else { b.tri(q, w + 1, w); b.tri(q, q + 1, w + 1); }
    }
  }
}

/** One row of a chiller shelf: each drink bulges forward as its own rounded body. */
export function drinksRow(b: Batch, n: string, row: number, x0: number, x1: number, y0: number, y1: number, z: number, count = 8) {
  const r = sub(pic(n).r, 0, 1 - (row + 1) / 5, 1, 1 - row / 5);
  if (lo(b)) { b.quad([x0, y0, z], [x1, y0, z], [x1, y1, z], [x0, y1, z], r); return; }
  const w = (x1 - x0) / count;
  grid(b, r, count * 3, 2, (s, t, o) => {
    const a = (s * count) % 1, ph = (a - 0.5) * 2.4;
    o[0] = x0 + (x1 - x0) * s; o[1] = y0 + (y1 - y0) * t; o[2] = z + Math.cos(ph) * w * 0.45 * (t > 0.9 ? 0.6 : 1);
    o[3] = Math.sin(ph) * 0.7; o[4] = 0; o[5] = 1;
  });
}
