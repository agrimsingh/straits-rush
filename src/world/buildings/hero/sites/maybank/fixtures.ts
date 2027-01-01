// Furniture and small fittings of Maybank Tower's lobby, colonnade and service lane.
import { at } from '../../api';
import type { HeroFrame, HeroSurface } from '../../api';
import type { Vec2, Vec3 } from '../../../core/types';
import { K, S, T } from './kit';

export const paint = (tint: string, rough = 0.6, o: Partial<HeroSurface> = {}): HeroSurface => ({ mat: 'paint', tint, rough, detail: 0.2, wear: 0.1, ...o });
export const X = {
  white: paint('#d6d5d0'),
  grey: paint('#7d8083', 0.55),
  black: paint('#26272a', 0.5),
  lacquer: paint('#1c1c1e', 0.3),
  brass: paint('#a88a52', 0.45, { metal: 0.6 }),
  cane: { mat: 'fabric', tint: '#b39a74' } as HeroSurface,
  rug: { mat: 'fabric', tint: '#8f8a82' } as HeroSurface,
  mat: { mat: 'fabric', tint: '#3d3e40' } as HeroSurface,
  exit: { mat: 'emissive', tint: '#5f9a70', glow: 0.5, glowColor: '#7fd49a' } as HeroSurface,
  alarm: { mat: 'emissive', tint: '#a33028', glow: 0.4, glowColor: '#ff4030' } as HeroSurface,
  screen: { mat: 'emissive', tint: '#6f8296', glow: 0.35, glowColor: '#a8c0dc' } as HeroSurface,
};

/** Frame turned by `a` radians about the point (s, d) of `f`. */
export function turned(f: HeroFrame, s: number, d: number, a: number): HeroFrame {
  const o = at(f, s, 0, d), c = Math.cos(a), n = Math.sin(a), t: [number, number] = [f.t[0] * c - f.t[1] * n, f.t[0] * n + f.t[1] * c];
  return { o: [o[0], o[2]], t, n: [-t[1], t[0]], len: 1 };
}
/** Frame at a local point whose front faces along (du, dv). */
export function facing(k: K, u: number, v: number, du: number, dv: number): HeroFrame {
  const l = Math.hypot(du, dv); du /= l; dv /= l;
  // outward normal of a run along (tu, tv) is (tv, -tu)
  return k.f([u, v], [u - dv, v + du]);
}

export function tube(k: K, f: HeroFrame, s: number, d: number, r: number, y0: number, y1: number, seg = 10, r1 = r, top = true) {
  const q = at(f, s, 0, d); k.m.cyl(q[0], q[2], r, k.g + y0, k.g + y1, seg, r1, top);
}

/** Flat quad on the floor. */
export function floor(k: K, f: HeroFrame, s0: number, s1: number, d0: number, d1: number, y: number) {
  const P = (s: number, d: number) => at(f, s, k.g + y, d);
  k.m.quad(P(s0, d1), P(s1, d1), P(s1, d0), P(s0, d0));
}

/** Square-section beam swept through world points. `w` across, `h` deep. */
export function beam(k: K, pts: Vec3[], w: number, h = w, side?: Vec3) {
  const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const cr = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const nm = (a: Vec3): Vec3 => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
  const rings = pts.map((p, i) => {
    const t = nm(sub(pts[Math.min(i + 1, pts.length - 1)], pts[Math.max(i - 1, 0)]));
    const ref: Vec3 = side ?? (Math.abs(t[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0]);
    const a = nm(cr(t, ref)), b = cr(a, t);
    const c = (x: number, y: number): Vec3 => [p[0] + a[0] * x * w / 2 + b[0] * y * h / 2, p[1] + a[1] * x * w / 2 + b[1] * y * h / 2, p[2] + a[2] * x * w / 2 + b[2] * y * h / 2];
    return [c(1, 1), c(-1, 1), c(-1, -1), c(1, -1)];
  });
  for (let i = 0; i < rings.length - 1; i++) for (let j = 0; j < 4; j++) {
    const q = (j + 1) % 4;
    k.m.quad(rings[i][j], rings[i + 1][j], rings[i + 1][q], rings[i][q]);
  }
}

/** Lumpy sphere in world coordinates. */
export function blob(k: K, c: Vec3, r: number, squash = 0.8, seed = 1, seg = 10, rows = 6) {
  const pos: Vec3[] = [], nrm: Vec3[] = [], uv: Vec2[] = [], idx: number[] = [];
  for (let j = 0; j <= rows; j++) for (let i = 0; i <= seg; i++) {
    const e = (j / rows - 0.5) * Math.PI, a = (i / seg) * Math.PI * 2;
    const n: Vec3 = [Math.cos(e) * Math.cos(a), Math.sin(e), -Math.cos(e) * Math.sin(a)];
    const q = r * (1 + 0.12 * Math.sin(n[0] * 5 + seed) * Math.sin(n[2] * 4 + n[1] * 3 + seed * 2));
    pos.push([c[0] + n[0] * q, c[1] + n[1] * q * squash, c[2] + n[2] * q]); nrm.push(n); uv.push([a * r, e * r]);
    if (i < seg && j < rows) { const o = j * (seg + 1) + i; idx.push(o, o + 1, o + seg + 2, o, o + seg + 2, o + seg + 1); }
  }
  k.m.raw(pos, nrm, uv, idx);
}

/** Dome camera hanging from a ceiling at height y. */
export function camera(k: K, f: HeroFrame, s: number, y: number, d: number) {
  k.use(X.white); tube(k, f, s, d, 0.1, y - 0.1, y, 10);
  k.use(S.dark); tube(k, f, s, d, 0.04, y - 0.2, y - 0.1, 8, 0.09);
}

/** Café chair facing +d: dark frame, cane back, cushion. */
export function cafeChair(k: K, f: HeroFrame, y: number, seat: HeroSurface = S.fabric) {
  k.use(X.black);
  for (const [a, b] of [[-0.2, -0.2], [0.2, -0.2], [-0.2, 0.2], [0.2, 0.2]]) k.box(f, a - 0.015, y, b - 0.015, a + 0.015, y + (b < 0 ? 0.85 : 0.45), b + 0.015, 15);
  k.use(seat).box(f, -0.22, y + 0.42, -0.22, 0.22, y + 0.49, 0.22, 63);
  k.use(X.cane).box(f, -0.2, y + 0.58, -0.23, 0.2, y + 0.84, -0.2, 19);
}

/** Round café table with chairs. */
export function cafeTable(k: K, f: HeroFrame, y: number, n = 2, top: HeroSurface = S.marble, seat: HeroSurface = S.fabric, r = 0.4) {
  k.use(top); tube(k, f, 0, 0, r, y + 0.72, y + 0.75, 14);
  k.use(X.black); tube(k, f, 0, 0, 0.035, y, y + 0.72, 6, 0.035, false); tube(k, f, 0, 0, 0.22, y, y + 0.02, 10);
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2, g = turned(f, 0, 0, a);
    cafeChair(k, turned(g, 0, r + 0.3, Math.PI), y, seat);
  }
}

/** Upholstered seat facing +d. */
export function sofa(k: K, f: HeroFrame, s: number, y: number, d: number, w = 0.8, cloth: HeroSurface = S.fabric) {
  const h = w / 2;
  k.use(cloth).bev(f, s - h, y + 0.18, d - 0.4, s + h, y + 0.45, d + 0.4, 0.05);
  k.bev(f, s - h, y + 0.4, d - 0.45, s + h, y + 0.85, d - 0.27, 0.05); k.box(f, s - h, y + 0.18, d - 0.45, s + h, y + 0.8, d + 0.35, 2);
  k.use(X.black);
  for (const o of [-h, h - 0.05]) k.box(f, s + o, y + 0.15, d - 0.42, s + o + 0.05, y + 0.62, d + 0.4, 63);
  for (const o of [-h + 0.05, h - 0.09]) for (const z of [-0.35, 0.3]) k.box(f, s + o, y, d + z, s + o + 0.04, y + 0.18, d + z + 0.04, 15);
}

/** Grand piano with its keyboard toward +d. */
export function piano(k: K, f: HeroFrame, y: number) {
  const out: Vec2[] = [[-0.75, 0], [0.75, 0], [0.72, -0.6], [0.4, -1.1], [0.1, -1.7], [-0.3, -2.0], [-0.65, -1.85], [-0.75, -1.4]];
  const ring = (lift: (s: number) => number, base: number) => out.map(([s, d]) => at(f, s, k.g + y + base + lift(s), d));
  k.use(X.lacquer);
  const lo = ring(() => 0, 0.68), hi = ring(() => 0, 1.0);
  for (let i = 0; i < out.length; i++) { const j = (i + 1) % out.length; k.m.quad(lo[i], lo[j], hi[j], hi[i]); }
  k.m.cap(out.map(([s, d]): Vec2 => { const p = at(f, s, 0, d); return [p[0], p[2]]; }), k.g + y + 0.98);
  k.m.cap(out.map(([s, d]): Vec2 => { const p = at(f, s, 0, d); return [p[0], p[2]]; }), k.g + y + 0.68, true);
  const lid = ring((s) => (s + 0.75) * 0.7, 1.02);
  k.m.poly(lid); k.m.poly([...lid].reverse());
  beam(k, [at(f, 0.6, k.g + y + 1, -0.6), at(f, 0.6, k.g + y + 1.95, -0.6)], 0.03);
  for (const [s, d] of [[-0.6, -0.2], [0.6, -0.2], [-0.35, -1.7]]) tube(k, f, s, d, 0.05, y, y + 0.7, 6, 0.07, false);
  k.box(f, -0.75, y + 0.66, 0, 0.75, y + 0.74, 0.3, 63);
  k.use(X.white).box(f, -0.65, y + 0.74, 0.05, 0.65, y + 0.76, 0.28, 17);
  k.use(X.lacquer).box(f, -0.4, y, 0.6, 0.4, y + 0.5, 0.95, 31);
}

/** Cash machine in a bronze surround. */
export function atm(k: K, f: HeroFrame, s: number, y: number, d = 0) {
  k.use(X.brass).box(f, s - 0.5, y, d, s + 0.5, y + 2.4, d + 0.5);
  k.use(X.black).box(f, s - 0.36, y, d + 0.5, s + 0.36, y + 1.8, d + 0.6);
  k.use(X.screen).rect(f, s - 0.22, y + 1.15, s + 0.22, y + 1.5, d + 0.61);
  k.use(X.grey).box(f, s - 0.3, y + 0.95, d + 0.6, s + 0.3, y + 1.0, d + 0.8, 61);
  k.use(S.lampDim).rect(f, s - 0.4, y + 1.95, s + 0.4, y + 2.0, d + 0.51);
}

/** Entrance fittings: mat and exit sign. `d` is the glass line. */
export function doorway(k: K, f: HeroFrame, s: number, y: number, d: number, half = 1.2) {
  k.use(X.mat); floor(k, f, s - half, s + half, d - 1.6, d - 0.15, y + 0.03);
  k.use(X.exit).box(f, s - 0.2, y + 3.05, d - 0.12, s + 0.2, y + 3.22, d - 0.06, 63);
}
