// Modelling on curved facade paths: s along the path, y up, o outward.
import type { MeshBuilder, Surface, Vec3 } from '../../_kit/kit';
import type { V } from '../plan';
import type { Path } from './layout';

export type G = MeshBuilder;
type Off = number | ((s: number) => number);
const off = (o: Off, s: number) => (typeof o === 'number' ? o : o(s));
export const stepOf = (b: G) => b.pick(0.45, 1.3, 3.5);
const q4 = (b: G, a: number, c: number, d: number, e: number) => { b.tri(a, c, d); b.tri(a, d, e); };

export interface SkinOpts { inward?: boolean; uv?: [number, number]; step?: number; rows?: number; st?: number[] }

/** Vertical skin following the path. */
export function skin(b: G, m: Surface, p: Path, s0: number, s1: number, y0: number, y1: number, o: Off = 0, k: SkinOpts = {}) {
  if (s1 - s0 < 1e-3 || y1 - y0 < 1e-3) return;
  const st = k.st ?? (typeof o === 'number' ? p.st(s0, s1, k.step ?? stepOf(b)) : even(s0, s1, k.step ?? stepOf(b)));
  const rows = k.rows ?? 1, sg = k.inward ? -1 : 1;
  const [u0, v0] = k.uv ?? [-p.u0, 0];
  b.begin(m);
  let prev: number[] = [];
  for (const s of st) {
    const [x, z] = p.at(s, off(o, s)), n = p.n(s), cur: number[] = [];
    for (let j = 0; j <= rows; j++) cur.push(b.vert(x, y0 + ((y1 - y0) * j) / rows, z, n[0] * sg, 0, n[1] * sg, s - u0, y0 + ((y1 - y0) * j) / rows - v0));
    if (prev.length) for (let j = 0; j < rows; j++) {
      if (sg > 0) q4(b, prev[j], cur[j], cur[j + 1], prev[j + 1]); else q4(b, cur[j], prev[j], prev[j + 1], cur[j + 1]);
    }
    prev = cur;
  }
}
export const even = (s0: number, s1: number, step: number) => {
  const n = Math.max(1, Math.ceil((s1 - s0) / step - 1e-6));
  return Array.from({ length: n + 1 }, (_, i) => s0 + ((s1 - s0) * i) / n);
};

/** Horizontal strip between two offsets. */
export function shelf(b: G, m: Surface, p: Path, s0: number, s1: number, y: number, o0: Off, o1: Off, up = true, step?: number) {
  if (s1 - s0 < 1e-3) return;
  const st = typeof o0 === 'number' && typeof o1 === 'number' ? p.st(s0, s1, step ?? stepOf(b)) : even(s0, s1, step ?? stepOf(b));
  b.begin(m);
  let A = -1, B = -1;
  for (const s of st) {
    const i = off(o0, s), j = off(o1, s), a = p.at(s, i), c = p.at(s, j), ny = up ? 1 : -1;
    const C = b.vert(a[0], y, a[1], 0, ny, 0, s + p.u0, i), D = b.vert(c[0], y, c[1], 0, ny, 0, s + p.u0, j);
    if (A >= 0) { if (up) q4(b, B, D, C, A); else q4(b, A, C, D, B); }
    A = C; B = D;
  }
}

/** Face across the path at s, facing +s (dir 1) or -s. */
export function cheek(b: G, m: Surface, p: Path, s: number, y0: number, y1: number, o0: number, o1: number, dir: 1 | -1) {
  const d = p.d(s), a = p.at(s, dir > 0 ? o1 : o0), c = p.at(s, dir > 0 ? o0 : o1);
  b.begin(m);
  const nx = d[0] * dir, nz = d[1] * dir, w = o1 - o0;
  q4(b, b.vert(a[0], y0, a[1], nx, 0, nz, 0, y0), b.vert(c[0], y0, c[1], nx, 0, nz, w, y0), b.vert(c[0], y1, c[1], nx, 0, nz, w, y1), b.vert(a[0], y1, a[1], nx, 0, nz, 0, y1));
}

/** Curved block. faces: f front, t top, b bottom, e ends, k back. */
export function slab(b: G, m: Surface, p: Path, s0: number, s1: number, y0: number, y1: number, o0: number, o1: number, faces = 'ftbe') {
  if (faces.includes('f')) skin(b, m, p, s0, s1, y0, y1, o1);
  if (faces.includes('t')) shelf(b, m, p, s0, s1, y1, o0, o1, true);
  if (faces.includes('b')) shelf(b, m, p, s0, s1, y0, o0, o1, false);
  if (faces.includes('e')) { cheek(b, m, p, s0, y0, y1, o0, o1, -1); cheek(b, m, p, s1, y0, y1, o0, o1, 1); }
  if (faces.includes('k')) skin(b, m, p, s0, s1, y0, y1, o0, { inward: true });
}

/**
 * Sweep a profile of [o, y] points along the path. Order the profile so the outside is on the right
 * when walking it in (o right, y up), i.e. counter-clockwise: underside outward, then up the front, then back over the top.
 * `taper` scales the projection along s.
 */
export function mould(b: G, m: Surface, p: Path, s0: number, s1: number, prof: readonly [number, number][], k: { taper?: (s: number) => number; caps?: boolean; step?: number; base?: number } = {}) {
  const st = k.taper ? even(s0, s1, k.step ?? stepOf(b)) : p.st(s0, s1, k.step ?? stepOf(b));
  const base = k.base ?? 0;
  const O = (o: number, s: number) => (k.taper ? base + (o - base) * k.taper(s) : o);
  b.begin(m);
  let v = 0;
  for (let e = 0; e < prof.length - 1; e++) {
    const [oa, ya] = prof[e], [ob, yb] = prof[e + 1], l = Math.hypot(ob - oa, yb - ya);
    if (l < 1e-5) continue;
    const no = (yb - ya) / l, ny = -(ob - oa) / l;
    let A = -1, B = -1;
    for (const s of st) {
      const n = p.n(s), a = p.at(s, O(oa, s)), c = p.at(s, O(ob, s));
      const C = b.vert(a[0], ya, a[1], n[0] * no, ny, n[1] * no, s + p.u0, v), D = b.vert(c[0], yb, c[1], n[0] * no, ny, n[1] * no, s + p.u0, v + l);
      if (A >= 0) q4(b, A, C, D, B);
      A = C; B = D;
    }
    v += l;
  }
  if (k.caps ?? true) for (const [s, dir] of [[s0, -1], [s1, 1]] as const) {
    const pts: Vec3[] = prof.map(([o, y]) => p.p3(s, y, O(o, s)));
    b.poly(m, dir > 0 ? pts.reverse() : pts);
  }
}

/** Rounded-ended projection for eyebrows and canopies. */
export const roundEnds = (s0: number, s1: number, r: number, min = 0.02) => (s: number) => {
  const m = Math.min(s - s0, s1 - s);
  return m >= r ? 1 : Math.max(min, Math.sqrt(Math.max(0, 1 - (1 - m / r) ** 2)));
};

/** Thin cantilevered eyebrow with a chamfered nose. */
export function brow(b: G, m: Surface, p: Path, s0: number, s1: number, y: number, depth: number, th = 0.14, taper?: (s: number) => number) {
  const c = 0.025;
  const prof: [number, number][] = b.lod === 0
    ? [[-0.05, y], [depth - c, y], [depth, y + c], [depth, y + th - c], [depth - c, y + th], [-0.05, y + th + 0.02]]
    : [[-0.05, y], [depth, y], [depth, y + th], [-0.05, y + th]];
  mould(b, m, p, s0, s1, prof, { taper: b.lod === 0 ? taper : undefined, step: taper ? 0.3 : undefined });
}

export interface Hole { s0: number; s1: number; y0: number; y1: number }

/** Wall skin with rectangular openings. */
export function pierced(b: G, m: Surface, p: Path, s0: number, s1: number, y0: number, y1: number, holes: Hole[], o = 0) {
  const hs = holes.filter((h) => h.s1 > s0 && h.s0 < s1 && h.y1 > y0 && h.y0 < y1);
  const cuts = [...new Set([s0, s1, ...hs.flatMap((h) => [Math.max(s0, h.s0), Math.min(s1, h.s1)])])].sort((a, c) => a - c);
  // merge neighbouring columns that share the same solid spans
  const spans = (s: number) => {
    const col = hs.filter((h) => h.s0 <= s && h.s1 >= s).sort((a, c) => a.y0 - c.y0), out: [number, number][] = [];
    let y = y0;
    for (const h of col) { if (h.y0 > y) out.push([y, h.y0]); y = Math.max(y, h.y1); }
    if (y < y1) out.push([y, y1]);
    return out;
  };
  let start = cuts[0], cur = spans((cuts[0] + cuts[1]) / 2);
  for (let i = 1; i < cuts.length; i++) {
    const next = i < cuts.length - 1 ? spans((cuts[i] + cuts[i + 1]) / 2) : null;
    if (next && next.join() === cur.join()) continue;
    for (const [a, c] of cur) skin(b, m, p, start, cuts[i], a, c, o);
    start = cuts[i]; if (next) cur = next;
  }
}

/** Reveals of an opening, from o back to o - depth. */
export function reveal(b: G, m: Surface, p: Path, h: Hole, depth: number, o = 0, sill = true) {
  cheek(b, m, p, h.s0, h.y0, h.y1, o - depth, o, 1);
  cheek(b, m, p, h.s1, h.y0, h.y1, o - depth, o, -1);
  shelf(b, m, p, h.s0, h.s1, h.y1, o - depth, o, false);
  if (sill) shelf(b, m, p, h.s0, h.s1, h.y0, o - depth, o, true);
}

/** Run fn in a local frame on the path: x along, +z outward. */
export function on(b: G, p: Path, s: number, y: number, o: number, fn: () => void) {
  const f = p.frame(s, o);
  b.at(f.o[0], y, f.o[1], f.rot, fn);
}

/** Box in the current frame without hidden faces. */
export function bx(b: G, m: Surface, x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, faces = 'flrtb') {
  b.begin(m);
  const F4 = (a: Vec3, c: Vec3, d: Vec3, e: Vec3, n: Vec3, w: number, h: number) =>
    q4(b, b.vert(...a, ...n, 0, 0), b.vert(...c, ...n, w, 0), b.vert(...d, ...n, w, h), b.vert(...e, ...n, 0, h));
  const w = x1 - x0, h = y1 - y0, d = z1 - z0;
  if (faces.includes('f')) F4([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], [0, 0, 1], w, h);
  if (faces.includes('k')) F4([x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], [0, 0, -1], w, h);
  if (faces.includes('l')) F4([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], [-1, 0, 0], d, h);
  if (faces.includes('r')) F4([x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [1, 0, 0], d, h);
  if (faces.includes('t')) F4([x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], [0, 1, 0], w, d);
  if (faces.includes('b')) F4([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], [0, -1, 0], w, d);
}
/** Centred box standing at (x, y, z). */
export const cb = (b: G, m: Surface, x: number, y: number, z: number, w: number, h: number, d: number, faces = 'flrkt') =>
  bx(b, m, x - w / 2, x + w / 2, y, y + h, z - d / 2, z + d / 2, faces);

export const along3 = (p: Path, s0: number, s1: number, y: number, o: number, step: number): Vec3[] => p.line(s0, s1, o, step).map((q: V) => [q[0], y, q[1]]);
