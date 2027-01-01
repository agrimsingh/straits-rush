// Repeated parts: furniture, fittings and planting.
import { ALL, arc, hash, M, mod, paint, S, wood } from './kit';
import type { Hex, HeroSurface, Pen, Vec3 } from './kit';

export const KEY: HeroSurface = paint('#ff00ff');
export const KEY2: HeroSurface = paint('#00ff00');
/** Recolour the marker surfaces of a module. */
export const tint = (a: HeroSurface, b?: HeroSurface) => (s: HeroSurface) => (s.tint === '#ff00ff' ? a : s.tint === '#00ff00' ? b : undefined);
/** Chair facing direction `ang` (0 faces -d, i.e. the sitter looks inward). */
export function chair(k: Pen, s: number, h: number, d: number, ang: number, col: Hex, kind: 'wood' | 'slat' = 'wood') {
  const md = mod(k.m, `chair-${kind}`, (q) => {
    q.use(KEY);
    if (kind === 'slat') {
      // bistro chair with a slatted seat and back
      for (let i = 0; i < 4; i++) q.box(-0.2, 0.43, -0.2 + i * 0.1, 0.2, 0.45, -0.12 + i * 0.1, 51);
      for (const y of [0.66, 0.78]) q.box(-0.2, y, 0.19, 0.2, y + 0.08, 0.21, 51);
      for (const x of [-0.18, 0.18]) { q.tube([x, 0, -0.22], [x, 0.44, -0.16], 0.016, 5); q.tube([x, 0, 0.24], [x, 0.86, 0.2], 0.016, 5); q.tube([x, 0.2, -0.19], [x, 0.2, 0.23], 0.012, 4); }
      return;
    }
    q.box(-0.21, 0.42, -0.21, 0.21, 0.47, 0.21, ALL);
    q.box(-0.2, 0.72, 0.17, 0.2, 0.88, 0.21, ALL); q.box(-0.2, 0.47, 0.17, -0.16, 0.72, 0.21, 15); q.box(0.16, 0.47, 0.17, 0.2, 0.72, 0.21, 15);
    q.use(KEY2);
    for (const x of [-0.18, 0.18]) for (const z of [-0.18, 0.18]) q.box(x - 0.02, 0, z - 0.02, x + 0.02, 0.42, z + 0.02, 15);
  });
  const mk = (mat: HeroSurface['mat'], c: Hex) => S(mat, c, { wear: 0.1, detail: 0.4, bounce: 0.3 });
  const j = hash(Math.round(s * 20), Math.round(d * 20), 5) - 0.5;
  k.rot(s + j * 0.08, d + j * 0.06, ang + j * 0.4).place(md, 0, h, 0, { surf: tint(mk('paint', col), mk('steel-dark', '#2e2c2a')) });
}

export function acUnit(k: Pen, s: number, h: number, d = 0) {
  if (k.lod) { k.use(M.ac); k.box(s - 0.42, h, d, s + 0.42, h + 0.58, d + 0.4); return; }
  const md = mod(k.m, 'ac', (q) => {
    q.use(M.ac); q.box(-0.42, 0, 0.08, 0.42, 0.58, 0.38, 62); q.panel(-0.42, 0, 0.42, 0.58, 0.38, 0.4, 0.02);
    q.use(S('paint', '#3a3c3e', { rough: 0.8 })); q.shape(arc(-0.12, 0.29, 0.22, 0, 6.2832, 12).slice(0, 12), 0.405);
    q.use(M.ac); q.shape(arc(-0.12, 0.29, 0.06, 0, 6.2832, 8).slice(0, 8), 0.412);
    q.use(M.acGrill); q.rect(0.18, 0.1, 0.36, 0.48, 0.405);
    q.use(M.iron); q.box(-0.3, -0.05, 0, -0.26, 0, 0.42, ALL); q.box(0.26, -0.05, 0, 0.3, 0, 0.42, ALL);
    q.use(paint('#b8b4aa', { wear: 0.4 })); q.box(0.42, 0.15, 0, 0.6, 0.23, 0.2, 57); q.box(0.52, 0.15, 0, 0.6, 1.4, 0.08, 13);
  });
  k.place(md, s, h, d);
}

const TONES = ['#4a6a34', '#5c7c3c', '#6e8a46', '#3e5c30'].map((c) => S('foliage', c, { wear: 0, rough: 0.75, scale: 0.3, fill: 0.1 }));
/** Two-sided folded leaf from a to b. */
function bladeLeaf(q: Pen, a: Vec3, b: Vec3, w: number, lift = 0.05) {
  const dx = b[0] - a[0], dz = b[2] - a[2], l = Math.hypot(dx, dz) || 1, px = (-dz / l) * w, pz = (dx / l) * w;
  const m: Vec3 = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2 + lift, (a[2] + b[2]) / 2];
  const L: Vec3 = [m[0] + px, m[1] - 0.02, m[2] + pz], R: Vec3 = [m[0] - px, m[1] - 0.02, m[2] - pz];
  for (const f of [1, -1]) q.q(a, L, b, R, [dx * 0.3, f, dz * 0.3]);
}

function pot(q: Pen, r: number, h: number, col: Hex) {
  q.use(S('plaster', col, { wear: 0.3, rough: 0.8 })); q.lathe(0, 0, 0, [[r * 0.7, 0], [r, h * 0.8], [r * 1.04, h], [r * 0.94, h]], 12);
  q.use(S('soil', '#3a2e26')); q.lathe(0, h - 0.04, 0, [[r * 0.96, 0], [0, 0.01]], 10);
}

/** Potted palm with arching fronds. */
export function palm(k: Pen, s: number, h: number, d: number, size = 1, v = 0) {
  const md = mod(k.m, `palm${v % 2}`, (q) => {
    pot(q, 0.26, 0.5, '#2e2c2a');
    for (let i = 0; i < 11; i++) {
      const g = i * 2.4 + v, c = Math.cos(g), sn = Math.sin(g), T = 1.0 + hash(i, v, 7) * 0.9, out = 0.35 + hash(i, v, 8) * 0.45;
      const P = (t: number): Vec3 => [c * (0.06 + out * t * t), 0.45 + T * Math.sin(t * 1.9), sn * (0.06 + out * t * t)];
      q.use(paint('#6a7a44', { rough: 0.7 })); q.tube(P(0), P(0.45), 0.014, 4);
      for (let j = 0; j < 9; j++) {
        const t = 0.4 + j * 0.065, a = P(t), L = 0.34 * (1 - j * 0.06);
        q.use(TONES[(i + j) % 4]);
        for (const sd of [-1, 1]) bladeLeaf(q, a, [a[0] - sn * L * sd + c * 0.15, a[1] - 0.12, a[2] + c * L * sd + sn * 0.15], 0.035);
      }
    }
  });
  k.rot(s, d, v * 2.1).place(md, 0, h, 0, { scale: [size, size, size] });
}

