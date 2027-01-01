import type { HeroFrame, HeroMesh, HeroSurface } from '../../api';
import type { Vec3 } from '../../../core/types';
import { ALL, at, BOX, face, facePoly, hash, post, tube } from './kit';
import { M } from './look';

const cylAt = (m: HeroMesh, f: HeroFrame, s: number, d: number, r: number, h0: number, h1: number, seg = 10, r1 = r, top = true) => { const p = at(f, s, 0, d); m.cyl(p[0], p[2], r, h0, h1, seg, r1, top); };

/** Leafy clump made of folded blades. */
export function clump(m: HeroMesh, c: Vec3, r: number, n: number, seed: number, tall = 1) {
  for (let i = 0; i < n; i++) {
    const a = hash(seed, i, 1) * Math.PI * 2, e = -0.2 + hash(seed, i, 2) * 1.6, l = r * (0.35 + hash(seed, i, 3) * 0.3), w = l * 0.4;
    const o = r * hash(seed, i, 4) * 0.7, dx = Math.cos(a), dz = Math.sin(a), ce = Math.cos(e), se = Math.sin(e) * tall;
    const b: Vec3 = [c[0] + dx * o * ce, c[1] + o * se, c[2] + dz * o * ce];
    const mid: Vec3 = [b[0] + dx * ce * l * 0.5, b[1] + se * l * 0.6, b[2] + dz * ce * l * 0.5], tip: Vec3 = [b[0] + dx * ce * l, b[1] + se * l * 0.7, b[2] + dz * ce * l];
    const L: Vec3 = [mid[0] - dz * w, mid[1] - w * 0.4, mid[2] + dx * w], R: Vec3 = [mid[0] + dz * w, mid[1] - w * 0.4, mid[2] - dx * w];
    m.use(i % 3 ? M.leaf : M.leaf2);
    for (const g of [1, -1]) { face(m, b, L, tip, R, [dx * g * 0.5, g, dz * g * 0.5]); }
  }
}

export function potted(m: HeroMesh, f: HeroFrame, s: number, d: number, y: number, seed: number, k = 1) {
  cylAt(m.use(M.inPot), f, s, d, 0.26 * k, y, y + 0.55 * k, 12, 0.34 * k);
  m.use(M.timberDark); tube(m, at(f, s, y + 0.55 * k, d), at(f, s, y + 1.5 * k, d), 0.03, 4);
  clump(m, at(f, s, y + 0.6 * k, d), 0.5 * k, 30, seed);
  clump(m, at(f, s, y + 1.1 * k, d), 0.55 * k, 44, seed + 1, 1.1);
  clump(m, at(f, s, y + 1.55 * k, d), 0.45 * k, 36, seed + 2, 1.1);
}

export function table(m: HeroMesh, f: HeroFrame, s: number, d: number, y: number, r = 0.45, h = 0.74, top: HeroSurface = M.marble) {
  cylAt(m.use(M.inDark), f, s, d, 0.25, y, y + 0.03, 8);
  cylAt(m, f, s, d, 0.04, y, y + h, 6, 0.04, false);
  cylAt(m.use(top), f, s, d, r, y + h, y + h + 0.04, 12);
}

/** Chair facing direction (ds, dd) in the frame. */
export function chair(m: HeroMesh, f: HeroFrame, s: number, d: number, y: number, ds: number, dd: number, fab: HeroSurface = M.fabric) {
  const o = at(f, s, 0, d), q = at(f, s + ds, 0, d + dd), l = Math.hypot(q[0] - o[0], q[2] - o[2]);
  const n: [number, number] = [(q[0] - o[0]) / l, (q[2] - o[2]) / l], g: HeroFrame = { o: [o[0], o[2]], n, t: [n[1], -n[0]], len: 0 };
  m.use(fab); m.box(g, -0.23, y + 0.4, -0.22, 0.23, y + 0.47, 0.22, ALL);
  m.box(g, -0.23, y + 0.47, -0.24, 0.23, y + 0.88, -0.18, ALL);
  m.use(M.timberDark);
  for (const a of [-0.19, 0.19]) for (const b of [-0.18, 0.18]) m.box(g, a - 0.02, y, b - 0.02, a + 0.02, y + 0.4, b + 0.02, 15);
}

export function cafeSet(m: HeroMesh, f: HeroFrame, s: number, d: number, y: number, fab: HeroSurface = M.fabric) {
  table(m, f, s, d, y);
  chair(m, f, s - 0.75, d, y, 1, 0, fab); chair(m, f, s + 0.75, d, y, -1, 0, fab); chair(m, f, s, d - 0.75, y, 0, 1, fab);
}

/** Sofa facing +d. */
export function sofa(m: HeroMesh, f: HeroFrame, s: number, d: number, y: number, w: number, fab: HeroSurface) {
  m.use(fab);
  m.box(f, s - w / 2, y + 0.12, d - 0.45, s + w / 2, y + 0.42, d + 0.45, ALL);
  m.box(f, s - w / 2, y + 0.42, d - 0.45, s + w / 2, y + 0.85, d - 0.22, ALL);
  for (const a of [s - w / 2, s + w / 2 - 0.18]) m.box(f, a, y + 0.42, d - 0.22, a + 0.18, y + 0.62, d + 0.45, 29);
  m.use(M.inDark); m.box(f, s - w / 2 + 0.1, y, d - 0.35, s + w / 2 - 0.1, y + 0.12, d + 0.35, 15);
}

export function pendant(m: HeroMesh, f: HeroFrame, s: number, d: number, top: number, drop: number) {
  const h = top - drop;
  m.use(M.inDark); tube(m, at(f, s, top, d), at(f, s, h + 0.25, d), 0.01, 3);
  cylAt(m.use(M.bronze), f, s, d, 0.3, h, h + 0.25, 10, 0.08);
  cylAt(m.use(M.lamp), f, s, d, 0.12, h - 0.08, h + 0.05, 8);
  const p = at(f, s, h, d);
  facePoly(m, [0, 1, 2, 3, 4, 5, 6, 7].map((k): Vec3 => [p[0] + Math.cos(k * 0.785) * 0.28, h + 0.02, p[2] + Math.sin(k * 0.785) * 0.28]), [0, -1, 0]);
}

export function downlight(m: HeroMesh, p: Vec3, r = 0.12) {
  m.use(M.lamp);
  facePoly(m, [0, 1, 2, 3, 4, 5].map((k): Vec3 => [p[0] + Math.cos(k * 1.0472) * r, p[1] - 0.015, p[2] + Math.sin(k * 1.0472) * r]), [0, -1, 0]);
}

export function bollard(m: HeroMesh, p: Vec3) {
  m.use(M.granite); m.cyl(p[0], p[2], 0.14, p[1], p[1] + 0.8, 10, 0.14, false);
  m.use(M.spider); m.cyl(p[0], p[2], 0.145, p[1] + 0.8, p[1] + 0.86, 10, 0.12);
}

/** Double glass door with pulls, in the plane d. */
export function doors(m: HeroMesh, f: HeroFrame, c: number, y: number, d: number, w = 2.2, h = 2.6) {
  m.use(M.alu);
  m.box(f, c - w / 2 - 0.08, y, d - 0.06, c - w / 2, y + h, d + 0.06, 13);
  m.box(f, c + w / 2, y, d - 0.06, c + w / 2 + 0.08, y + h, d + 0.06, 13);
  m.box(f, c - w / 2 - 0.08, y + h, d - 0.08, c + w / 2 + 0.08, y + h + 0.18, d + 0.08, ALL);
  for (const k of [-1, 1]) {
    const a = k < 0 ? c - w / 2 : c + 0.01, b = k < 0 ? c - 0.01 : c + w / 2;
    m.use(M.glass); m.rect(f, a, y + 0.12, b, y + h - 0.1, d);
    m.use(M.spider);
    m.box(f, a, y, d - 0.03, b, y + 0.12, d + 0.03, 31); m.box(f, a, y + h - 0.1, d - 0.03, b, y + h, d + 0.03, 47);
    const x = c + k * 0.12;
    tube(m, at(f, x, y + 0.8, d + 0.1), at(f, x, y + 1.7, d + 0.1), 0.018, 6, 0.018, true);
    for (const hh of [0.9, 1.6]) tube(m, at(f, x, y + hh, d), at(f, x, y + hh, d + 0.1), 0.012, 4);
  }
}

/** Flight of steps climbing inward from depth d. */
export function steps(m: HeroMesh, f: HeroFrame, s0: number, s1: number, d: number, y0: number, y1: number, n: number, tread = 0.32, surf: HeroSurface = M.tread) {
  const r = (y1 - y0) / n;
  for (let i = 0; i < n; i++) {
    const dd = d - i * tread, h = y0 + (i + 1) * r;
    m.use(surf); m.box(f, s0, h - r, dd - tread, s1, h, dd, 29);
  }
  return d - n * tread;
}

export function handrail(m: HeroMesh, a: Vec3, b: Vec3, hgt = 0.95) {
  m.use(M.spider);
  tube(m, [a[0], a[1] + hgt, a[2]], [b[0], b[1] + hgt, b[2]], 0.025, 6, 0.025, true);
  const n = Math.max(1, Math.round(Math.hypot(b[0] - a[0], b[2] - a[2]) / 1.4));
  for (let i = 0; i <= n; i++) { const t = i / n, p: Vec3 = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]; tube(m, p, [p[0], p[1] + hgt, p[2]], 0.02, 5); }
}

/** Ramp rising from a to b along a frame, between depths d0 and d1. */
export function ramp(m: HeroMesh, f: HeroFrame, s0: number, s1: number, d0: number, d1: number, base: number, h0: number, h1: number) {
  m.use(M.granite);
  face(m, at(f, s0, h0, d1), at(f, s1, h1, d1), at(f, s1, h1, d0), at(f, s0, h0, d0), [0, 1, 0]);
  const out: Vec3 = [f.n[0], 0, f.n[1]];
  face(m, at(f, s0, base, d1), at(f, s1, base, d1), at(f, s1, h1, d1), at(f, s0, Math.max(h0, base + 0.001), d1), out);
  face(m, at(f, s0, base, d0), at(f, s1, base, d0), at(f, s1, h1, d0), at(f, s0, Math.max(h0, base + 0.001), d0), [-out[0], 0, -out[2]]);
  handrail(m, at(f, s0, h0, d1 - 0.05), at(f, s1, h1, d1 - 0.05));
}

export function turnstile(m: HeroMesh, f: HeroFrame, s: number, d: number, y: number) {
  m.use(M.inSteel); post(m, f, s, d, 0.22, 1.4, y, y + 1.0, 0.05, true);
  m.use(M.glass); face(m, at(f, s + 0.11, y + 0.4, d), at(f, s + 0.5, y + 0.4, d), at(f, s + 0.5, y + 1.3, d), at(f, s + 0.11, y + 1.3, d), [f.n[0], 0, f.n[1]]);
  m.use(M.exit); m.box(f, s - 0.06, y + 0.8, d + 0.7, s + 0.06, y + 0.86, d + 0.72, 1);
}

export function shelves(m: HeroMesh, f: HeroFrame, s0: number, s1: number, y: number, d: number, seed: number) {
  m.use(M.timberDark); m.box(f, s0, y, d, s1, y + 0.9, d + 0.5);
  for (let j = 0; j < 4; j++) {
    const h = y + 1.3 + j * 0.45;
    m.use(M.timber); m.box(f, s0, h, d, s1, h + 0.04, d + 0.3, BOX);
    for (let s = s0 + 0.2, i = 0; s < s1 - 0.2; s += 0.22 + hash(seed, i, j) * 0.2, i++) {
      m.use([M.fabric, M.fabric3, M.bronze, M.fabric2, M.marble][Math.floor(hash(seed, i, j + 9) * 5)]);
      m.box(f, s, h + 0.04, d + 0.08, s + 0.12, h + 0.18 + hash(seed, j, i) * 0.14, d + 0.22);
    }
  }
  m.use(M.lampSoft); m.box(f, s0, y + 3.0, d, s1, y + 3.05, d + 0.1, BOX);
}
