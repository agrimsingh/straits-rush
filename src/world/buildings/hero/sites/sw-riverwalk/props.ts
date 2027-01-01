import { LOCAL } from '../../api';
import type { HeroFrame, HeroMesh, HeroModule, HeroSurface } from '../../api';
import type { Vec3 } from '../../../core/types';
import { at, BOX, cylAt, facePoly, hash, norm3, tube } from './kit';
import { ind, M, tile } from './look';

const L = LOCAL;
const sf = (s: HeroSurface, inside: boolean) => (inside ? ind(s) : s);

/** Lumpy shrub: a jittered low-poly dome. */
function shrub(m: HeroMesh, c: Vec3, r: number, seed: number, tall = 0.8, surf: HeroSurface = M.leaf, seg = 6) {
  m.use(surf);
  const rings = [[0.55, 0], [1, 0.4], [0.7, 0.85]];
  const pos: Vec3[] = [], nrm: Vec3[] = [], uv: [number, number][] = [], idx: number[] = [];
  rings.forEach(([k, y], j) => {
    for (let i = 0; i <= seg; i++) {
      const ii = i % seg, a = ((ii + j * 0.5) / seg) * Math.PI * 2, q = k * r * (0.75 + 0.5 * hash(seed, ii, j));
      const dx = Math.cos(a), dz = -Math.sin(a);
      pos.push([c[0] + dx * q, c[1] + (y + (hash(seed, j, ii + 20) - 0.5) * 0.2) * r * tall * 1.3, c[2] + dz * q]);
      nrm.push(norm3([dx * k, y * 1.2 - 0.1, dz * k])); uv.push([a * r, y * r * 1.3]);
      if (i < seg && j < 2) { const b = j * (seg + 1) + i, t = b + seg + 1; idx.push(b, b + 1, t + 1, b, t + 1, t); }
    }
  });
  const top = pos.length; pos.push([c[0], c[1] + r * tall * 1.35, c[2]]); nrm.push([0, 1, 0]); uv.push([0, r * 1.5]);
  for (let i = 0; i < seg; i++) { const b = 2 * (seg + 1) + i; idx.push(b, b + 1, top); }
  m.raw(pos, nrm, uv, idx);
}

/** Folded leaf blades. */
export function blades(m: HeroMesh, c: Vec3, r: number, n: number, seed: number, tall = 1, inside = false) {
  for (let i = 0; i < n; i++) {
    const a = hash(seed, i, 1) * Math.PI * 2, e = 0.25 + hash(seed, i, 2) * 1.0, l = r * (0.6 + hash(seed, i, 3) * 0.6), w = l * 0.2;
    const dx = Math.cos(a), dz = Math.sin(a), hz = Math.cos(e) * l, vy = Math.sin(e) * l * tall;
    const tip: Vec3 = [c[0] + dx * hz, c[1] + vy * 0.8, c[2] + dz * hz];
    const mid: Vec3 = [c[0] + dx * hz * 0.5, c[1] + vy * 0.75, c[2] + dz * hz * 0.5];
    const A: Vec3 = [mid[0] - dz * w, mid[1] - w * 0.4, mid[2] + dx * w], B: Vec3 = [mid[0] + dz * w, mid[1] - w * 0.4, mid[2] - dx * w];
    m.use(sf(i % 3 ? M.leaf : M.leaf2, inside));
    for (const g of [1, -1]) { facePoly(m, [c, A, tip, B], [0, g, 0]); }
  }
}

const LEAF = tile('leaf', { mat: 'foliage', tint: '#4c6a30', bounce: 0.4 }, 0);
const BLOOM = tile('bloom', { mat: 'foliage', tint: '#6a5a40', bounce: 0.4 }, 0);
export const bushMod = (m: HeroMesh, v: number) => m.module(`bush${v}`, (q) => {
  if (v === 9) { shrub(q, [0, 0, 0], 0.9, 3, 0.8, M.leaf, 5); return; }
  const s = v === 3 ? BLOOM : LEAF;
  shrub(q, [0, 0, 0], 0.7, v * 7 + 1, 0.9, s);
  shrub(q, [0.6, -0.05, 0.1], 0.5, v * 7 + 2, 0.8, LEAF, 5);
  shrub(q, [-0.55, -0.05, -0.1], 0.5, v * 7 + 3, 0.8, s, 5);
  blades(q, [0, 0.3, 0], 0.9, 5, v + 40);
});

export const palmMod = (m: HeroMesh, v: number) => m.module(`palm${v}`, (q) => {
  if (v === 9) {
    q.use(M.trunk); tube(q, [0, 0, 0], [0, 5, 0], 0.16, 3, 0.12);
    q.use(M.leaf);
    for (let i = 0; i < 6; i++) { const a = i * 1.047, x = Math.cos(a), z = Math.sin(a); for (const g of [1, -1]) facePoly(q, [[0, 5, 0], [x * 1.2 - z * 0.4, 5.4, z * 1.2 + x * 0.4], [x * 2.2, 4.5, z * 2.2], [x * 1.2 + z * 0.4, 5.4, z * 1.2 - x * 0.4]], [0, g, 0]); }
    return;
  }
  const h = 4 + v * 1.5, lean = 0.3 - v * 0.3;
  q.use(M.trunk); tube(q, [0, 0, 0], [lean, h, 0], 0.16, 5, 0.11);
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2 + hash(v, i) * 0.4, dx = Math.cos(a), dz = Math.sin(a), l = 2.0 + hash(v, i, 2) * 0.8, up = (i % 2 ? 0.2 : 0.9) + hash(v, i, 3) * 0.5;
    const pt = (t: number, o: number): Vec3 => [lean + dx * l * t - dz * o, h + up * Math.sin(t * 2.4) - t * t * 0.9 - Math.abs(o) * 0.6, dz * l * t + dx * o];
    q.use(i % 2 ? M.leaf : M.leaf2);
    for (let k = 0; k < 2; k++) {
      const t0 = k / 2, t1 = (k + 1) / 2, w0 = 0.12 + 0.44 * Math.sin(t0 * 3.1), w1 = 0.06 + 0.44 * Math.sin(t1 * 3.1);
      for (const g of [1, -1]) for (const sd of [1, -1]) facePoly(q, [pt(t0, 0), pt(t1, 0), pt(t1, w1 * sd), pt(t0, w0 * sd)], [0, g, 0]);
    }
  }
});

function chair(m: HeroMesh, f: HeroFrame, s: number, d: number, y: number, ds: number, dd: number, fab: HeroSurface, leg: HeroSurface) {
  const o = at(f, s, 0, d), p = at(f, s + ds, 0, d + dd), l = Math.hypot(p[0] - o[0], p[2] - o[2]);
  const n: [number, number] = [(p[0] - o[0]) / l, (p[2] - o[2]) / l], g: HeroFrame = { o: [o[0], o[2]], n, t: [n[1], -n[0]], len: 0 };
  m.use(fab); m.box(g, -0.22, y + 0.42, -0.21, 0.22, y + 0.47, 0.21, 16 | 1 | 12);
  m.box(g, -0.21, y + 0.55, -0.24, 0.21, y + 0.88, -0.2, 3 | 16);
  m.use(leg);
  for (const a of [-0.18, 0.18]) for (const b of [-0.18, 0.18]) m.box(g, a - 0.025, y, b - 0.025, a + 0.025, y + (b < 0 ? 0.6 : 0.42), b + 0.025, a < 0 ? 6 : 9);
}

const SETS: [HeroSurface, HeroSurface][] = [
  [{ mat: 'fabric', tint: '#d8d2c6' }, { mat: 'fabric', tint: '#74382e' }],
  [M.timber, { mat: 'fabric', tint: '#3d4a44' }],
  [{ mat: 'marble', tint: '#cfc8bc' }, { mat: 'fabric', tint: '#a0784a' }],
];
/** Round dining table with four chairs. */
export const dineMod = (m: HeroMesh, v: number, inside: boolean): HeroModule => m.module(`dine${v}${inside ? 'i' : 'o'}`, (q) => {
  const [top, fab] = SETS[v % 3], leg = sf(M.plantDark, inside), r = v === 0 ? 0.7 : 0.5;
  if (v === 0) q.use(leg); else cylAt(q.use(leg), L, 0, 0, 0.05, 0, 0.72, 4, 0.05, false);
  if (v !== 0) cylAt(q, L, 0, 0, 0.28, 0, 0.03, 5);
  cylAt(q.use(sf(top, inside)), L, 0, 0, r, v === 0 ? 0.5 : 0.71, 0.75, 8);
  const n = v === 0 ? 6 : 4, o = r + 0.32;
  for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2 + 0.4; chair(q, L, Math.cos(a) * o, Math.sin(a) * o, 0, -Math.cos(a), -Math.sin(a), sf(fab, inside), leg); }
});

export const pendantMod = (m: HeroMesh, inside: boolean) => m.module(`pend${inside}`, (q) => {
  q.use(sf(M.plantDark, inside)); tube(q, [0, 0, 0], [0, -0.6, 0], 0.012, 3);
  cylAt(q.use(sf(M.bronze, inside)), L, 0, 0, 0.26, -0.8, -0.6, 6, 0.08, false);
  cylAt(q.use(M.lamp), L, 0, 0, 0.11, -0.86, -0.72, 5, 0.11, false);
});

export const potMod = (m: HeroMesh, inside: boolean) => m.module(`pot${inside}`, (q) => {
  cylAt(q.use(sf(M.graniteDark, inside)), L, 0, 0, 0.25, 0, 0.55, 6, 0.33);
  blades(q, [0, 0.5, 0], 0.9, 8, 5, 1.5, inside);
});

export function downlight(m: HeroMesh, p: Vec3, r = 0.13, s: HeroSurface = M.lamp) {
  m.use(s); facePoly(m, [0, 1, 2, 3].map((k): Vec3 => [p[0] + Math.cos(k * 1.5708) * r * 1.1, p[1] - 0.02, p[2] + Math.sin(k * 1.5708) * r * 1.1]), [0, -1, 0]);
}

/** Balustrade that stays clean at a distance: posts and rails around a see-through infill. */
export function railing(m: HeroMesh, f: HeroFrame, s0: number, s1: number, y: number, d: number, h = 1.05, _pitch = 0.3, surf: HeroSurface = M.railSoft) {
  m.use(surf);
  m.box(f, s0, y + h - 0.07, d - 0.04, s1, y + h, d + 0.04, 1 | 16 | 32);
  m.box(f, s0, y + 0.1, d - 0.02, s1, y + 0.15, d + 0.02, 1 | 16);
  const n = Math.max(1, Math.round((s1 - s0) / 2.0));
  for (let i = 0; i <= n; i++) { const s = s0 + ((s1 - s0) * i) / n; m.box(f, s - 0.04, y, d - 0.04, s + 0.04, y + h - 0.05, d + 0.04, 1 | 8); }
  m.use(M.mesh); m.rect(f, s0, y + 0.15, s1, y + h - 0.07, d);
}

/** Double glass door. */
export function doors(m: HeroMesh, f: HeroFrame, c: number, y: number, d: number, w = 2.0, h = 2.5) {
  m.use(M.frame);
  for (const k of [-1, 1]) m.box(f, c + k * w / 2 - 0.05, y, d - 0.06, c + k * w / 2 + 0.05, y + h, d + 0.06, 13);
  m.box(f, c - w / 2 - 0.05, y + h, d - 0.07, c + w / 2 + 0.05, y + h + 0.14, d + 0.07, BOX);
  m.box(f, c - 0.03, y, d - 0.03, c + 0.03, y + h, d + 0.03, 13);
  m.box(f, c - w / 2, y, d - 0.03, c + w / 2, y + 0.15, d + 0.03, 17);
  m.use(M.glass); m.rect(f, c - w / 2, y + 0.15, c + w / 2, y + h, d);
  m.use(M.steel);
  for (const k of [-1, 1]) m.box(f, c + k * 0.14 - 0.015, y + 0.8, d + 0.06, c + k * 0.14 + 0.015, y + 1.7, d + 0.09, 13);
}

/** Glazed screen with mullions and a transom. */
export function screen(m: HeroMesh, f: HeroFrame, s0: number, s1: number, y0: number, y1: number, d: number, pitch = 1.5, tr = 2.6) {
  if (s1 - s0 < 0.1) return;
  m.use(M.glass); m.rect(f, s0, y0, s1, y1, d);
  m.use(M.frame);
  const n = Math.max(1, Math.round((s1 - s0) / pitch));
  for (let i = 0; i <= n; i++) { const s = s0 + ((s1 - s0) * i) / n; m.box(f, s - 0.04, y0, d - 0.05, s + 0.04, y1, d + 0.06, 13); }
  if (y0 + tr < y1 - 0.2) m.box(f, s0, y0 + tr, d - 0.04, s1, y0 + tr + 0.08, d + 0.05, 49);
  m.box(f, s0, y0, d - 0.05, s1, y0 + 0.12, d + 0.06, 17);
}

/** Chinese lantern. */
export const lanternMod = (m: HeroMesh) => m.module('lantern', (q) => {
  q.use(ind(M.plantDark)); tube(q, [0, 0, 0], [0, -0.35, 0], 0.012, 3);
  q.use({ mat: 'emissive', tint: '#c85a3a', glow: 0.55, glowColor: '#f0643a' });
  q.cyl(0, 0, 0.12, -0.85, -0.7, 6, 0.24, false); q.cyl(0, 0, 0.24, -0.7, -0.5, 6, 0.24, false); q.cyl(0, 0, 0.24, -0.5, -0.35, 6, 0.12, false);
});

/** Stacked seafood tanks on a tiled plinth, facing +d. */
export const tankMod = (m: HeroMesh) => m.module('tanks', (q) => {
  q.use(ind({ mat: 'terracotta-floor', tint: '#9a6c56' })); q.box(L, -1.3, 0, -0.35, 1.3, 0.7, 0.35, 29);
  q.use(ind(M.plantDark)); q.box(L, -1.3, 0.7, -0.35, 1.3, 2.2, -0.3, 29);
  for (let j = 0; j < 2; j++) {
    const y = 0.75 + j * 0.72;
    q.use(M.tank); q.box(L, -1.22, y, -0.3, 1.22, y + 0.58, 0.28, 13);
    q.use(ind(M.plantDark)); q.box(L, -1.3, y + 0.58, -0.3, 1.3, y + 0.72, 0.33, BOX);
    for (const s of [-1.26, 0, 1.26]) q.box(L, s - 0.04, y - 0.05, 0.25, s + 0.04, y + 0.6, 0.33, 13);
    q.use(ind({ mat: 'paint', tint: '#b8643a' }));
    for (let i = 0; i < 5; i++) { const s = -1 + i * 0.48 + hash(i, j) * 0.1; q.box(L, s, y + 0.05 + hash(j, i) * 0.25, 0.28, s + 0.2, y + 0.15 + hash(j, i) * 0.25, 0.3, 1); }
  }
});

/** A-frame menu stand. */
export const menuMod = (m: HeroMesh) => m.module('menu', (q) => {
  q.use(M.timberDark); q.box(L, -0.3, 0, -0.2, 0.3, 0.06, 0.2); q.box(L, -0.04, 0, -0.04, 0.04, 0.9, 0.04, 15);
  q.box(L, -0.35, 0.9, -0.05, 0.35, 1.5, 0.05);
  q.use({ mat: 'paint', tint: '#e8dcc0', glow: 0.3, glowColor: '#ffd8a0' }); q.rect(L, -0.3, 0.95, 0.3, 1.45, 0.06);
  q.use({ mat: 'paint', tint: '#a8402a' }); q.rect(L, -0.24, 1.25, 0.24, 1.4, 0.07);
});
