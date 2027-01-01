// Railings, fittings and parked cars of the car park.
import { Rng } from '../../../core/geom';
import type { Hex, Vec2, Vec3 } from '../../../core/types';
import { frameOn, LOCAL } from '../../api';
import type { HeroFrame, HeroSurface } from '../../api';
import type { Hole, Kit } from './kit';
import { C, lamp, M, paint } from './look';

export const out = (f: HeroFrame, k = 1): Vec3 => [f.n[0] * k, 0, f.n[1] * k];
export const xz = (f: HeroFrame, s: number, d: number): Vec2 => [f.o[0] + f.t[0] * s + f.n[0] * d, f.o[1] + f.t[1] * s + f.n[1] * d];
/** Frame perpendicular to f at s, covering d..d+len; faces +s when dir > 0. */
export const across = (f: HeroFrame, s: number, d: number, len: number, dir: number): HeroFrame =>
  dir > 0 ? frameOn(xz(f, s, d + len), xz(f, s, d)) : frameOn(xz(f, s, d), xz(f, s, d + len));
export const rngAt = (a: number, b = 0) => new Rng(Math.round(a * 131 + b * 7919) * 2654435 + 2008);

/** Fine horizontal rails on flat posts fixed to the face of a parapet whose top is at h. */
export function railing(k: Kit, f: HeroFrame, s0: number, s1: number, h: number, d: number, ht = 0.85, rich = true) {
  if (k.far || s1 - s0 < 0.3) return;
  k.use(M.rail);
  if (!k.near) {
    k.rect(f, s0, h + ht - 0.08, s1, h + ht, d); k.rect(f, s0, h + ht * 0.45, s1, h + ht * 0.45 + 0.06, d);
    return;
  }
  const n = rich ? 5 : 4;
  for (let i = 1; i <= n; i++) {
    const y = h + (ht * i) / n, t = i === n ? 0.05 : 0.035;
    k.box(f, s0, y - t, d - 0.04, s1, y, d, rich ? 49 : 17);
  }
  const post = k.mod(`post${ht}`, (q) => { q.use(M.rail); q.box(LOCAL, -0.03, -0.22, -0.06, 0.03, ht, 0.025, 29); });
  const m = Math.max(1, Math.round((s1 - s0) / (rich ? 1.6 : 2.7)));
  for (let i = 0; i < m; i++) k.put(post, f, s0 + ((i + 0.5) * (s1 - s0)) / m, h, d);
}

/** Batten fitting hung under a soffit at h. */
export function batten(k: Kit, f: HeroFrame, s: number, h: number, d: number, c: Hex = C.cool) {
  if (!k.near) return;
  const m = k.mod(`bat${c}`, (q) => {
    q.use(M.dark); q.box(LOCAL, -0.65, -0.1, -0.06, 0.65, -0.04, 0.06, 3);
    q.use(lamp(c, 2.0, '#8a8a86')); q.box(LOCAL, -0.6, -0.17, -0.05, 0.6, -0.1, 0.05, 47);
  });
  k.put(m, f, s, h, d);
}

/** Warm wall pack. */
export function wallPack(k: Kit, f: HeroFrame, s: number, h: number, d = 0) {
  if (!k.near) return;
  const m = k.mod('pack', (q) => {
    q.use(M.dark); q.box(LOCAL, -0.14, -0.02, 0, 0.14, 0.16, 0.16, 29);
    q.use(lamp(C.warm, 2.4)); q.box(LOCAL, -0.11, -0.1, 0.02, 0.11, -0.02, 0.17, 45);
  });
  k.put(m, f, s, h, d);
}

export function contact(k: Kit, f: HeroFrame, s: number, d: number, rs: number, rd: number, h: number, a = 0.5) {
  if (!k.near) return;
  k.use({ mat: 'glass-clear', contact: [a, 0.5] }); k.floor(f, s - rs, d - rd, s + rs, d + rd, h + 0.015);
}

/** Double steel door in a shallow recess. */
export function door(k: Kit, f: HeroFrame, s: number, w = 1.6, ht = 2.2, m: HeroSurface = M.door) {
  if (k.far) return;
  const a = s - w / 2, b = s + w / 2;
  k.use(m); k.rect(f, a, 0, b, ht, 0.02);
  if (!k.near) return;
  k.use(M.mull); k.box(f, a - 0.05, 0, 0, a, ht + 0.05, 0.07, 29); k.box(f, b, 0, 0, b + 0.05, ht + 0.05, 0.07, 29); k.box(f, a, ht, 0, b, ht + 0.05, 0.07, 49);
  k.use(M.dark);
  k.rect(f, s - 0.012, 0, s + 0.012, ht, 0.03);
  k.rect(f, a + w * 0.25 - 0.06, 1.3, a + w * 0.25 + 0.06, 1.6, 0.03);
  k.use(M.steel); for (const x of [s - 0.12, s + 0.12]) k.box(f, x - 0.02, 0.9, 0.02, x + 0.02, 1.2, 0.08, 29);
}

export function vent(k: Kit, f: HeroFrame, [s0, h0, s1, h1]: Hole, d = 0) {
  if (!k.near) return;
  k.use(M.void); k.rect(f, s0, h0, s1, h1, d + 0.01);
  k.use(M.mull);
  for (let y = h0 + 0.03; y < h1 - 0.05; y += 0.1) k.quad(k.p(f, s0, y, d + 0.07), k.p(f, s1, y, d + 0.07), k.p(f, s1, y + 0.08, d + 0.01), k.p(f, s0, y + 0.08, d + 0.01));
  k.box(f, s0 - 0.05, h1, d, s1 + 0.05, h1 + 0.05, d + 0.09, 61);
}

export function pipe(k: Kit, f: HeroFrame, s: number, h0: number, h1: number, d = 0.1, r = 0.06) {
  if (!k.near) return;
  k.use(M.mull); k.post(f, s, d, r, h0, h1, 6, r, false);
  for (let y = h0 + 1; y < h1; y += 2.4) k.box(f, s - r - 0.02, y, 0, s + r + 0.02, y + 0.05, d + r + 0.02, 29);
}

const BODY: Hex = '#010203';
const PAINTS: Hex[] = ['#747573', '#5c5f62', '#2a2d31', '#80807b', '#402222', '#262e3c', '#4a4d4f', '#66625a'];

/** Smooth-shaded car along local d, nose toward +d. */
function carBody(q: Kit, suv: boolean) {
  const body: HeroSurface = { mat: 'paint', tint: BODY, rough: 0.4, metal: 0.2, detail: 0, ao: 0.7, glow: 0.06, glowColor: C.cool };
  const glass: HeroSurface = { mat: 'spandrel', tint: '#1c1f22', rough: 0.2, metal: 0.2, ao: 0.6 };
  const tyre: HeroSurface = { mat: 'paint', tint: '#151516', rough: 0.9, detail: 0 };
  const skin = (rows: Vec3[][], toward: Vec3) => q.grid(rows, toward, false);
  // [z, half width, bottom, top]
  const st = [[-2.25, 0.62, 0.38, 0.78], [-2.15, 0.8, 0.3, 0.92], [-1.85, 0.88, 0.26, 0.98], [-0.8, 0.9, 0.25, 0.98], [0.9, 0.9, 0.25, 0.93], [1.75, 0.87, 0.26, 0.84], [2.1, 0.78, 0.28, 0.74], [2.25, 0.58, 0.34, 0.62]];
  const sec = ([z, w, y0, y1]: number[]): Vec3[] => {
    const half: [number, number][] = [[w * 0.9, y0], [w, y0 + 0.18], [w, y1 - 0.16], [w * 0.93, y1 - 0.03], [w * 0.6, y1]];
    return [...half.map(([x, y]): Vec3 => [-x, y, z]), ...half.slice().reverse().map(([x, y]): Vec3 => [x, y, z])];
  };
  const R = st.map(sec);
  q.use(body); skin(R, [-1, 0, 0]);
  q.polyT(R[0], [0, 0, -1]); q.polyT(R[R.length - 1], [0, 0, 1]);
  const top = suv ? 1.62 : 1.42, b0 = suv ? -2.05 : -1.6, b1 = suv ? -1.85 : -0.95;
  // Cabin: [z, roof height]
  const cab = [[b0, 0.96], [(b0 + b1) / 2, (0.96 + top) / 2 + 0.04], [b1, top - 0.03], [(b1 + 0.3) / 2, top], [0.3, top - 0.04], [0.7, (0.93 + top) / 2 + 0.03], [1.1, 0.92]];
  const csec = ([z, y]: number[]): Vec3[] => {
    const w = 0.8 - (y - 0.93) * 0.32;
    return [[-0.8, 0.9, z], [-w, y - 0.04, z], [-w * 0.7, y, z], [w * 0.7, y, z], [w, y - 0.04, z], [0.8, 0.9, z]];
  };
  const K = cab.map(csec);
  q.use(glass); skin(K, [-1, 0, 0]);
  q.use(body);
  const up = (p: Vec3): Vec3 => [p[0] * 1.01, p[1] + 0.012, p[2]];
  skin(K.slice(2, 5).map((r) => r.slice(1, 5).map(up)), [-0.3, 1, 0]);
  for (const sx of [-1, 1]) {
    const w = 0.8 - (top - 0.93) * 0.32;
    for (const z of [-0.25, b1 + 0.05]) q.quadT([sx * 0.815, 0.93, z - 0.05], [sx * 0.815, 0.93, z + 0.05], [sx * (w + 0.015), top - 0.05, z + 0.04], [sx * (w + 0.015), top - 0.05, z - 0.04], [sx, 0, 0]);
  }
  q.use(tyre);
  for (const z of [-1.4, 1.4]) for (const sx of [-1, 1]) {
    const c: Vec3[] = Array.from({ length: 10 }, (_, i): Vec3 => [sx * 0.915, 0.32 + Math.sin((i / 10) * 6.283) * 0.32, z + Math.cos((i / 10) * 6.283) * 0.32]);
    q.polyT(c, [sx, 0, 0]);
    q.box(LOCAL, sx * 0.8 - 0.1, 0, z - 0.22, sx * 0.8 + 0.1, 0.3, z + 0.22, 3);
  }
  q.use(paint('#5a201e', { rough: 0.3, detail: 0, bounce: 0 }));
  for (const x of [-0.42, 0.42]) q.box(LOCAL, x - 0.17, 0.64, -2.27, x + 0.17, 0.74, -2.24, 2);
}

export function car(k: Kit, f: HeroFrame, s: number, h: number, d: number, r: Rng, rot = 0) {
  if (!k.near) return;
  const suv = r.chance(0.35), c = r.pick(PAINTS);
  const m = k.mod(suv ? 'suv' : 'car', (q) => carBody(q, suv));
  const [x, , z] = k.p(f, s, 0, d), a = rot + r.range(-0.04, 0.04), cs = Math.cos(a), sn = Math.sin(a);
  const t: Vec2 = [f.t[0] * cs - f.t[1] * sn, f.t[0] * sn + f.t[1] * cs];
  k.m.place(m, { o: [x, z], t, n: [-t[1], t[0]], len: 1 }, 0, k.g + h, 0, { surf: (q) => (q.tint === BODY ? { tint: c } : undefined) });
  contact(k, f, s, d, 1.4, 2.8, h, 0.6);
}
