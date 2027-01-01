// Repeated parts: furniture, fittings and signs.
import { ALL, arc, art, glowSign, hash, inside, lamp, M, mod, paint, S, wood } from './kit';
import type { Hex, HeroSurface, Pen, Vec2, Vec3 } from './kit';

export const KEY: HeroSurface = paint('#ff00ff');
export const KEY2: HeroSurface = paint('#00ff00');
/** Recolour the marker surfaces of a module. */
export const tint = (a: HeroSurface, b?: HeroSurface) => (s: HeroSurface) => (s.tint === '#ff00ff' ? a : s.tint === '#00ff00' ? b : undefined);
// ---------- furniture (indoor) ----------
/** Interior surface: a share of ambient fill plus warm light from the room's fittings. */
export const IN = (mat: HeroSurface['mat'], c: Hex, g = 0.45, o: Partial<HeroSurface> = {}) => inside(mat, c, { indoor: 0.55, fill: 0.1, glow: g * 0.6, glowColor: '#ffe2c0', ...o });
/** Chair facing direction `ang` (0 faces -d, i.e. the sitter looks inward). */
export function chair(k: Pen, s: number, h: number, d: number, ang: number, col: Hex, kind: 'wood' | 'slat' = 'wood', outdoor = false) {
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
  const mk = (mat: HeroSurface['mat'], c: Hex) => (outdoor ? S(mat, c, { wear: 0.1, detail: mat === 'timber' ? 0.7 : 0.4 }) : IN(mat, c));
  const j = hash(Math.round(s * 20), Math.round(d * 20), 5) - 0.5;
  k.rot(s + j * 0.08, d + j * 0.06, ang + j * 0.4).place(md, 0, h, 0, { surf: tint(mk('paint', col), mk('steel-dark', '#2e2c2a')) });
}

/** Painted display or shelving block facing +d. */
export function cabinet(k: Pen, s0: number, h0: number, s1: number, h1: number, d0: number, d1: number, tile: string, body: HeroSurface, g = 0.6) {
  k.use(body); k.box(s0, h0, d0, s1, h1, d1, 28);
  k.use(lit(tile, g)); k.rect(s0, h0, s1, h1, d1);
}
/** Interior artwork lit by the room. */
export const lit = (tile: string, g = 0.5, o: Partial<HeroSurface> = {}) => art(tile, { indoor: 0.75, fill: 0.15, glow: g * 0.5, glowColor: '#ffe8cc', wear: 0, ...o });

export function pendant(k: Pen, s: number, h: number, d: number, col: Hex) {
  const md = mod(k.m, 'pendant', (q) => {
    q.use(IN('steel-dark', '#222222')); q.box(-0.012, -0.6, -0.012, 0.012, 0, 0.012, 15);
    q.use(KEY); q.lathe(0, -0.9, 0, [[0, 0], [0.11, 0.04], [0.16, 0.155], [0.11, 0.27], [0, 0.31]], 10);
  });
  k.place(md, s, h, d, { scale: [0.8, 0.8, 0.8], surf: tint(lamp(col, 1.4, { indoor: 0.8 })) });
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

/** Meter cabinet with a conduit rising to `to`. */
export function meter(k: Pen, s: number, h: number, to: number) {
  k.use(paint('#a8a8a0', { wear: 0.4, rough: 0.6 })); k.box(s - 0.25, h, 0, s + 0.25, h + 0.6, 0.14, 62); k.panel(s - 0.25, h, s + 0.25, h + 0.6, 0.14, 0.16, 0.02);
  k.use(M.darkGlass); k.rect(s - 0.12, h + 0.32, s + 0.12, h + 0.48, 0.165);
  k.use(paint('#b4b0a6', { wear: 0.4 })); k.box(s - 0.03, h + 0.6, 0, s + 0.03, to, 0.06, 13);
}

/** Painted sign or board with a thin backing. */
export function plate(k: Pen, s0: number, h0: number, s1: number, h1: number, d: number, tile: string, edge: Hex = '#3a302a', g = 0.4, th = 0.04) {
  if (th) { k.use(paint(edge, { rough: 0.6 })); k.box(s0, h0, d, s1, h1, d + th, 60); }
  k.use(art(tile, { indoor: 0.5, glow: g * 0.7, glowColor: '#fff4e8', wear: 0, rough: 0.85 })); k.rect(s0, h0, s1, h1, d + th + (th ? 0 : 0.008));
}

/** Menu board on a stand, turned toward oncoming traffic. */
export function standee(k: Pen, s: number, h: number, d: number, tile: string, ang = -0.7, t = 1.3) {
  const F = k.rot(s, d, ang, 0.7, h);
  F.use(M.iron); F.box(0.05, 0, -0.2, 0.65, 0.05, 0.15, 31); F.box(0.32, 0, -0.08, 0.38, 0.45, -0.03, 15);
  F.use(paint('#3a3430')); F.box(-0.03, 0.42, -0.05, 0.73, 0.48 + t, 0, 62);
  plate(F, 0, 0.45, 0.7, 0.45 + t, 0, tile, '#000000', 0.35, 0);
}

// ---------- bistro furniture and planting ----------
const TONES = ['#4a6a34', '#5c7c3c', '#6e8a46', '#3e5c30'].map((c) => S('foliage', c, { wear: 0, rough: 0.75, scale: 0.3, fill: 0.1 }));
/** Two-sided folded leaf from a to b. */
function bladeLeaf(q: Pen, a: Vec3, b: Vec3, w: number, lift = 0.05) {
  const dx = b[0] - a[0], dz = b[2] - a[2], l = Math.hypot(dx, dz) || 1, px = (-dz / l) * w, pz = (dx / l) * w;
  const m: Vec3 = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2 + lift, (a[2] + b[2]) / 2];
  const L: Vec3 = [m[0] + px, m[1] - 0.02, m[2] + pz], R: Vec3 = [m[0] - px, m[1] - 0.02, m[2] - pz];
  for (const f of [1, -1]) q.q(a, L, b, R, [dx * 0.3, f, dz * 0.3]);
}

/** Rattan bar stool. */
export function barStool(k: Pen, s: number, h: number, d: number, ang = 0) {
  const md = mod(k.m, 'barstool', (q) => {
    q.use(wood('#b8925e', { fill: 0.1 })); q.cyl(0, 0, 0.19, 0.72, 0.76, 10);
    const leg = (i: number, y: number): Vec3 => { const a = i * 1.5708 + 0.78, r = 0.22 - y * 0.1; return [Math.cos(a) * r, y, Math.sin(a) * r]; };
    for (let i = 0; i < 4; i++) { q.tube(leg(i, 0), leg(i, 0.72), 0.018, 5); q.tube(leg(i, 0.28), leg(i + 1, 0.28), 0.013, 4); q.tube(leg(i, 0.3), leg(i + 1, 0.6), 0.01, 3); }
    q.use(S('fabric', '#8a8478', { rough: 0.95 })); q.cyl(0, 0, 0.17, 0.76, 0.79, 10);
  });
  k.rot(s, d, ang + (hash(Math.round(s * 10), Math.round(d * 10)) - 0.5) * 0.8).place(md, 0, h, 0);
}

/** Outdoor table on a dark trestle. */
export function trestle(k: Pen, s0: number, s1: number, d0: number, d1: number, y: number, h: number, col: Hex = '#6a4c38') {
  k.use(wood(col, { fill: 0.08 })); k.box(s0, y + h - 0.05, d0, s1, y + h, d1, ALL);
  k.use(M.iron);
  for (const x of [s0 + 0.15, s1 - 0.15]) {
    k.tube([x, y, d0 + 0.05], [x, y + h - 0.05, (d0 + d1) / 2], 0.022, 4); k.tube([x, y, d1 - 0.05], [x, y + h - 0.05, (d0 + d1) / 2], 0.022, 4);
  }
  k.tube([s0 + 0.15, y + h * 0.6, (d0 + d1) / 2], [s1 - 0.15, y + h * 0.6, (d0 + d1) / 2], 0.018, 4);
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

/** Slender potted tree. */
export function sapling(k: Pen, s: number, h: number, d: number, size = 1, v = 0) {
  const md = mod(k.m, `sapling${v % 2}`, (q) => {
    pot(q, 0.2, 0.5, '#2a2826');
    q.use(wood('#5a4a3a')); q.tube([0, 0.45, 0], [0.05, 2.3, 0], 0.025, 5, 0.012);
    // clusters of leaves around a few branch tips
    for (let b = 0; b < 24; b++) {
      const t = b / 23, g = b * 2.4 + v, y = 1.3 + t * 1.1 + (hash(b, v, 9) - 0.5) * 0.2, r = (0.1 + 0.22 * Math.sin(0.5 + t * 2.4)) * (0.6 + hash(b, v, 8) * 0.6);
      const o: Vec3 = [Math.cos(g) * r, y, Math.sin(g) * r];
      q.use(wood('#5a4a3a')); q.tube([0.03, y - 0.25, 0], o, 0.008, 3);
      for (let i = 0; i < 16; i++) {
        const a = i * 2.4 + b, u = 1 - (2 * (i + 0.5)) / 16, w = Math.sqrt(1 - u * u), L = 0.15 + hash(b, i, 4) * 0.08, r0 = 0.03 + hash(b, i, 5) * 0.07;
        const d: Vec3 = [Math.cos(a) * w, u * 0.8, Math.sin(a) * w];
        q.use(TONES[(i + b) % 4]); bladeLeaf(q, [o[0] + d[0] * r0, o[1] + d[1] * r0, o[2] + d[2] * r0], [o[0] + d[0] * L, o[1] + d[1] * L - 0.04, o[2] + d[2] * L], 0.055, 0.02);
      }
    }
  });
  k.rot(s, d, v * 1.3).place(md, 0, h, 0, { scale: [size, size, size] });
}

/** Clump of tall palms on the verge beside the gable wall. */
export function clump(k: Pen, s: number, d: number, v: number, size = 1) {
  const md = mod(k.m, `clump${v % 2}`, (q) => {
    for (let i = 0; i < 7; i++) {
      const g = i * 2.4 + v * 1.1, c = Math.cos(g), sn = Math.sin(g), T = 2.6 + hash(i, v, 11) * 2.2, o = 0.2 + hash(i, v, 12) * 0.5;
      const top: Vec3 = [c * o, T, sn * o];
      q.use(paint('#6e6a4c', { rough: 0.8, wear: 0.3 })); q.tube([c * 0.12, -0.2, sn * 0.12], top, 0.035, 5, 0.025);
      for (let f = 0; f < 5; f++) {
        const b = g + f * 1.26, u = Math.cos(b), w = Math.sin(b), L = 1.0 + hash(i, f, v) * 0.4;
        const P = (t: number): Vec3 => [top[0] + u * L * t, top[1] + 0.55 * Math.sin(t * 2.6) - 0.2 * t, top[2] + w * L * t];
        for (let j = 1; j < 8; j++) {
          const a = P(j / 8), l = 0.42 * Math.sin((j / 8.5) * 3.14) + 0.1;
          q.use(TONES[(i + f + j) % 4]);
          for (const sd of [-1, 1]) bladeLeaf(q, a, [a[0] - w * l * sd + u * 0.2, a[1] - 0.22, a[2] + u * l * sd + w * 0.2], 0.06);
        }
      }
    }
  });
  k.rot(s, d, v * 1.9).place(md, 0, 0, 0, { scale: [size, size, size] });
}

/** Round projecting sign. */
export function discSign(k: Pen, s: number, h: number, tile: string, edge: Hex, r = 0.32, gap = 0.12, glow = 1.0) {
  const out = arc(r, r, r, 0, 6.2832, 20).slice(0, 20);
  const A = k.sub(s, gap + 2 * r, s, gap, h), B = k.sub(s, gap, s, gap + 2 * r, h);
  if (!k.lod) { k.use(M.iron); k.box(s - 0.03, h + r - 0.04, 0, s + 0.03, h + r + 0.04, gap + 0.05, ALL); }
  A.use(S('panel', edge, { rough: 0.55 })); A.slab(out, -0.05, 0.05, true);
  for (const F of [A, B]) { F.use(glowSign(tile, glow)); F.pic(out.map(([x, y]) => [r + (x - r) * 0.94, r + (y - r) * 0.94] as Vec2), 0.058); }
}
