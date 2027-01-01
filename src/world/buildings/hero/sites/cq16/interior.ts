// Furnished ground-floor interiors behind clear glass.
import type { HeroFrame, HeroMesh, HeroRoom, HeroSurface } from '../../api';
import { Rng } from '../../../core/geom';
import type { Hex } from '../../../core/types';
import { ALL, FIN, LEDGE, LOCAL, P, S, arc, bx, disc, face, goods, light, place, pn, rc } from './kit';
import type { C } from './kit';

export type Fit = 'dining' | 'cafe' | 'retail' | 'lobby';
export interface Shop { s0: number; s1: number; h?: number; d: number; depth: number; fit: Fit; name?: string; color?: Hex; sign?: Hex; k?: number; door?: number; slats?: boolean; live?: boolean; seed?: number }

const ROOM: Record<Fit, HeroRoom> = { dining: 'restaurant', cafe: 'cafe', retail: 'shop', lobby: 'lobby' };
const warm = (k: number): Hex => (k > 4200 ? '#eef2ff' : k > 3400 ? '#ffe6c8' : '#ffd3a0');

/** Inward-facing shell of a room. */
export function shell(m: HeroMesh, f: HeroFrame, s0: number, s1: number, h0: number, h1: number, back: number, front: number, floor: HeroSurface, wall: HeroSurface, ceil: HeroSurface = S.inCeil) {
  m.use(floor).quad(P(f, s0, h0, front), P(f, s1, h0, front), P(f, s1, h0, back), P(f, s0, h0, back));
  m.use(ceil).quad(P(f, s0, h1, back), P(f, s1, h1, back), P(f, s1, h1, front), P(f, s0, h1, front));
  m.use(wall); rc(m, f, s0, h0, s1, h1, back);
  m.quad(P(f, s0, h0, front), P(f, s0, h0, back), P(f, s0, h1, back), P(f, s0, h1, front));
  m.quad(P(f, s1, h0, back), P(f, s1, h0, front), P(f, s1, h1, front), P(f, s1, h1, back));
}

function chair(q: HeroMesh, x: number, z: number, dir: number, seat: HeroSurface) {
  // dir = +1 when the sitter faces +s.
  q.use(S.inWoodDark);
  for (const a of [-0.18, 0.18]) for (const b of [-0.18, 0.18]) q.box(LOCAL, x + a - 0.02, 0, z + b - 0.02, x + a + 0.02, 0.44, z + b + 0.02, 15);
  q.use(seat).box(LOCAL, x - 0.22, 0.44, z - 0.22, x + 0.22, 0.5, z + 0.22, 31);
  const bk = x - dir * 0.2; q.box(LOCAL, bk - 0.03, 0.5, z - 0.21, bk + 0.03, 0.92, z + 0.21, 31);
}
export const tableSet = (m: HeroMesh, round: boolean) => m.module('table' + round, (q) => {
  q.use(S.inDark); arc(q, 0, 0, 0.05, 0, 0.72, 6); arc(q, 0, 0, 0.25, 0, 0.03, 8); q.cap(disc(0, 0, 0.25, 8), 0.03);
  if (round) { q.use(S.inFloor); arc(q, 0, 0, 0.4, 0.72, 0.76, 12); q.cap(disc(0, 0, 0.4, 12), 0.76); }
  else q.use(S.inWood).box(LOCAL, -0.4, 0.72, -0.6, 0.4, 0.77, 0.6, 63);
  const seat = round ? S.inFabric2 : S.inFabric;
  if (round) { chair(q, -0.7, 0, 1, seat); chair(q, 0.7, 0, -1, seat); }
  else for (const z of [-0.3, 0.3]) { chair(q, -0.68, z, 1, seat); chair(q, 0.68, z, -1, seat); }
  q.use(goods('#f2efe8'));
  for (const x of [-0.22, 0.22]) { arc(q, x, 0.05, 0.11, 0.77, 0.79, 8); q.cap(disc(x, 0.05, 0.11, 8), 0.79); }
});
export const pendant = (m: HeroMesh) => m.module('pendant', (q) => {
  q.use(S.inDark).box(LOCAL, -0.01, 0.25, -0.01, 0.01, 1.4, 0.01, 15);
  q.use(S.lampIn); arc(q, 0, 0, 0.2, 0, 0.28, 10, 0, Math.PI * 2, 0.06); q.cap(disc(0, 0, 0.2, 10), 0, true);
});
export const planter = (m: HeroMesh) => m.module('planter', (q) => {
  q.use(S.inDark); arc(q, 0, 0, 0.25, 0, 0.5, 10, 0, Math.PI * 2, 0.3); q.cap(disc(0, 0, 0.3, 10), 0.5);
  const r = new Rng(4);
  for (let i = 0; i < 16; i++) {
    const a = i * 2.4, l = r.range(0.3, 0.6), h = r.range(1.0, 1.7), cx = Math.cos(a), cz = Math.sin(a);
    q.use(i % 2 ? S.leaf : S.leaf2);
    const b: [number, number, number] = [0, 0.5, 0], t: [number, number, number] = [cx * l, h, cz * l];
    const mid: [number, number, number] = [cx * l * 0.5 - cz * 0.12, h * 0.8, cz * l * 0.5 + cx * 0.12], mid2: [number, number, number] = [cx * l * 0.5 + cz * 0.12, h * 0.78, cz * l * 0.5 - cx * 0.12];
    for (const tri of [[b, mid, t], [b, t, mid2]]) { q.poly(tri); q.poly([tri[0], tri[2], tri[1]]); }
  }
});
const sofa = (m: HeroMesh) => m.module('sofa', (q) => {
  q.use(S.inFabric2).box(LOCAL, -1, 0.1, -0.4, 1, 0.45, 0.4, 31);
  q.box(LOCAL, -1, 0.45, -0.4, 1, 0.85, -0.2, 31);
  for (const x of [-1, 0.82]) q.box(LOCAL, x, 0.45, -0.2, x + 0.18, 0.65, 0.4, 31);
  q.use(S.inFabric3).box(LOCAL, -0.7, 0.45, -0.2, -0.3, 0.8, -0.08, 29);
  q.use(S.inDark).box(LOCAL, -0.9, 0, -0.3, 0.9, 0.1, 0.3, 15);
});
const GOODS: Hex[] = ['#b5452f', '#d9b44a', '#3f7a5a', '#3d5f8f', '#e6e0d2', '#8a4f7d'];
const shelf = (m: HeroMesh, v: number) => m.module('shelf' + v, (q) => {
  const r = new Rng(20 + v);
  q.use(S.inWall).box(LOCAL, 0, 0, 0, 1.6, 2.1, 0.05, 29);
  for (let j = 0; j < 5; j++) {
    const h = 0.15 + j * 0.4;
    q.use(S.inSteel).box(LOCAL, 0, h, 0.05, 1.6, h + 0.03, 0.45, 61);
    for (let s = 0.05; s < 1.45; s += 0.26) { const hh = r.range(0.16, 0.3); q.use(goods(r.pick(GOODS))).box(LOCAL, s, h + 0.03, 0.1, s + 0.22, h + hh, 0.4, 29); }
  }
});

export function door(m: HeroMesh, f: HeroFrame, s: number, h: number, d: number, w = 2, ht = 2.6) {
  m.use(S.dark);
  for (const x of [s - w / 2, s, s + w / 2]) bx(m, f, x - 0.05, h, d - 0.05, x + 0.05, h + ht, d + 0.07, FIN);
  bx(m, f, s - w / 2, h + ht - 0.08, d - 0.05, s + w / 2, h + ht, d + 0.07, LEDGE);
  bx(m, f, s - w / 2, h, d - 0.05, s + w / 2, h + 0.12, d + 0.07, 17);
  m.use(S.steel);
  for (const x of [s - 0.18, s + 0.18]) bx(m, f, x - 0.02, h + 0.8, d + 0.07, x + 0.02, h + 1.6, d + 0.13, ALL);
}

export function shop(c: C, f: HeroFrame, o: Shop) {
  const m = c.m, { s0, s1, d, depth, fit } = o, h1 = o.h ?? 4.2, h0 = 0.12, k = o.k ?? (fit === 'retail' ? 4800 : fit === 'lobby' ? 3800 : 3000);
  const w = s1 - s0, mid = (s0 + s1) / 2, back = d - depth, seed = o.seed ?? Math.round(s0 * 7 + w);
  const gh = o.name ? h1 - 0.8 : h1;
  if (o.name) {
    m.use({ mat: 'paint', tint: o.color ?? '#2a2c2f', wear: 0 }); bx(m, f, s0, gh, d - 0.1, s1, h1, d + 0.12, c.lod ? 1 : 49);
    const sw = Math.min(w - 1, o.name.length * 0.42 + 0.6);
    m.sign(f, mid - sw / 2, P(f, 0, gh + 0.14)[1], mid + sw / 2, P(f, 0, h1 - 0.14)[1], d + 0.15, { text: o.name, color: o.sign ?? '#ffffff', glow: 1.3, font: 'sans', weight: 700 });
  }
  if (c.lod === 0) light(m, P(f, mid, gh - 0.4, d + 1.2), warm(k), 1.0, 10, !!o.live);
  if (c.lod) { pn(m, f, s0, h0, s1, gh, d, { room: ROOM[fit], tint: '#8090a0', lit: 0.85, kelvin: k, reflect: 0.25, depth, seed, ...(w > 8 ? { cell: [w / 2, gh - h0] as [number, number], litShare: 1 } : {}) }); return; }
  const food = fit === 'dining' || fit === 'cafe';
  shell(m, f, s0, s1, h0, gh, back, d, fit === 'dining' ? S.inWoodFloor : S.inFloor, fit === 'dining' ? S.inWoodDark : S.inWall, fit === 'dining' ? S.inWoodDark : S.inCeil);
  m.use(S.clear); rc(m, f, s0, h0, s1, gh, d);
  // Shopfront framing.
  m.use(S.dark);
  const n = Math.max(2, Math.round(w / 1.6));
  for (let j = 0; j <= n; j++) { const s = s0 + (w * j) / n; bx(m, f, s - 0.04, h0, d - 0.06, s + 0.04, gh, d + 0.06, FIN); }
  bx(m, f, s0, 2.75, d - 0.06, s1, 2.83, d + 0.06, LEDGE);
  bx(m, f, s0, h0, d - 0.06, s1, h0 + 0.1, d + 0.06, 17);
  bx(m, f, s0, gh - 0.08, d - 0.06, s1, gh, d + 0.06, 33);
  door(m, f, o.door ?? mid, h0, d + 0.02);
  if (o.slats) for (const [a, b] of [[s0 + 0.1, s0 + 1.7], [s1 - 1.7, s1 - 0.1]]) {
    m.use(S.timber); rc(m, f, a, h0, b, 2.2, d + 0.08);
    for (let s = a; s < b - 0.05; s += 0.16) bx(m, f, s, h0, d + 0.08, s + 0.1, 2.2, d + 0.14, FIN);
    m.use(S.grid); bx(m, f, a, 1.1, d + 0.1, b, 1.16, d + 0.17, LEDGE); bx(m, f, a, 2.2, d + 0.1, b, 2.26, d + 0.17, LEDGE);
    for (const s of [a, (a + b) / 2, b]) bx(m, f, s - 0.03, h0, d + 0.1, s + 0.03, 2.26, d + 0.17, FIN);
  }
  // Ceiling lights.
  m.use(k > 4200 ? S.lampCool : S.lampIn);
  for (let z = d - 1.2; z > back + 0.6; z -= 2.2) for (let s = s0 + 1; s < s1 - 0.8; s += 2) bx(m, f, s, gh - 0.03, z, s + (food ? 0.3 : 1.1), gh, z + 0.3, 32);
  light(m, P(f, mid, gh - 0.5, d - depth * 0.45), warm(k), 1.3, Math.max(8, w));
  if (w > 9) light(m, P(f, s0 + w * 0.2, gh - 0.5, d - 2), warm(k), 0.9, 8);

  const r = new Rng(seed);
  if (food) {
    const c0 = s0 + 1, c1 = s1 - 1.2, cd = back + 1.3;
    m.use(S.inWood); bx(m, f, c0, h0, cd, c1, 1.05, cd + 0.7, 31);
    m.use(S.inFloor); bx(m, f, c0 - 0.05, 1.05, cd - 0.05, c1 + 0.05, 1.11, cd + 0.78, 31);
    m.use(S.inSteel); bx(m, f, c0 + 0.5, 1.11, cd + 0.1, c0 + 1.3, 1.55, cd + 0.55, 31);
    m.use(S.inDark); bx(m, f, c1 - 1, 1.11, cd + 0.3, c1 - 0.6, 1.4, cd + 0.4, 31);
    for (let j = 0; j < 3; j++) {
      const h = 1.4 + j * 0.42;
      m.use(S.inWood); bx(m, f, c0, h, back, c1, h + 0.04, back + 0.32, 49);
      for (let s = c0 + 0.1; s < c1 - 0.2; s += 0.22) { m.use(goods(r.pick(['#6b3a1e', '#2f5a3a', '#c9a45a', '#e8e2d4']))); bx(m, f, s, h + 0.04, back + 0.08, s + 0.09, h + 0.3, back + 0.2, 29); }
    }
    m.use({ mat: 'emissive', tint: '#f0dcb8', glow: 0.5, glowColor: '#ffcf90', indoor: 0.7 }); rc(m, f, c0, 2.75, c1, Math.min(gh - 0.1, 3.2), back + 0.03);
    m.use(S.inWood);
    for (let z = back + 0.3; z < d - 0.4; z += 0.28) bx(m, f, s0, 0.9, z, s0 + 0.06, gh, z + 0.14, 11);
    // Banquette along the right wall.
    m.use(S.inFabric); bx(m, f, s1 - 0.6, h0, cd + 1.5, s1, 0.55, d - 0.6, 23); bx(m, f, s1 - 0.18, 0.55, cd + 1.5, s1, 1.2, d - 0.6, 23);
    const t = tableSet(m, fit === 'cafe'), pd = pendant(m);
    for (let z = d - 1.5; z > cd + 2; z -= 2.3) for (let s = s0 + 1.6; s < s1 - 1.4; s += 2.6) { place(m, t, f, s, h0, z); place(m, pd, f, s, 2.2, z); }
    place(m, planter(m), f, s0 + 0.5, h0, d - 0.5);
  } else if (fit === 'retail') {
    let v = 0;
    for (let s = s0 + 0.3; s + 1.6 < s1; s += 1.7) place(m, shelf(m, v++ % 3), f, s, h0, back);
    for (let s = s0 + 1.2; s + 1.6 < s1 - 2.5; s += 2.8) place(m, shelf(m, v++ % 3), f, s, h0, back + 2.6, { scale: [1, 0.7, 1] });
    m.use(goods(o.color ?? '#2f7a5a')); bx(m, f, s1 - 2.6, h0, d - 3, s1 - 0.6, 1.0, d - 2.3, 31);
    rc(m, f, s0, 2.5, s1, 3.0, back + 0.03);
    m.use(S.screen); rc(m, f, s0 + 0.5, 0.6, s0 + 1.5, 2.3, d - 0.5);
  } else {
    m.use(S.inWood);
    for (let s = s0 + 0.2; s < s1 - 0.2; s += 0.4) bx(m, f, s, h0, back, s + 0.25, gh, back + 0.08, FIN);
    m.use(S.inFloor); bx(m, f, mid - 1.8, h0, back + 1.5, mid + 1.8, 1.1, back + 2.2, 31);
    m.use(S.lampIn); rc(m, f, mid - 1.7, 0.2, mid + 1.7, 0.28, back + 2.21);
    m.use(S.inSteel);
    for (let j = -2; j <= 2; j++) bx(m, f, mid + j * 1.1 - 0.1, h0, back + 3.4, mid + j * 1.1 + 0.1, 1.05, back + 4.6, 31);
    if (depth > 7) {
      place(m, sofa(m), f, s0 + 1.8, h0, d - 3.2);
      m.use(S.inWoodDark); bx(m, f, s0 + 1.2, h0, d - 2.3, s0 + 2.4, 0.5, d - 1.7, 31);
    }
    place(m, planter(m), f, s1 - 0.7, h0, d - 0.8); place(m, planter(m), f, s0 + 0.7, h0, d - 0.8);
  }
}

/** Escalator climbing inland from (s, d) in frame f. */
export function escalator(c: C, f: HeroFrame, s: number, d: number, rise: number) {
  const m = c.m, run = rise * 1.73, d1 = d - 1.4, d2 = d1 - run, hw = 0.8;
  const slab = (a: number, b: number, o0: number, o1: number) => {
    // Sloped box between offsets o0 and o1 above the pitch line.
    const q = (x: number, t: number, o: number) => P(f, x, rise * t + o, d1 - run * t);
    const n: [number, number, number] = [f.n[0], 1, f.n[1]], l: [number, number, number] = [-f.t[0], 0, -f.t[1]], rr: [number, number, number] = [f.t[0], 0, f.t[1]];
    face(m, [q(a, 0, o1), q(b, 0, o1), q(b, 1, o1), q(a, 1, o1)], n);
    face(m, [q(a, 0, o0), q(b, 0, o0), q(b, 1, o0), q(a, 1, o0)], [-n[0], -1, -n[2]]);
    face(m, [q(a, 0, o0), q(a, 1, o0), q(a, 1, o1), q(a, 0, o1)], l);
    face(m, [q(b, 0, o0), q(b, 1, o0), q(b, 1, o1), q(b, 0, o1)], rr);
  };
  m.use(S.steel); slab(s - hw, s + hw, -0.9, 0);
  bx(m, f, s - hw, 0, d1, s + hw, 0.15, d, 29);
  bx(m, f, s - hw, rise - 0.9, d2 - 1.5, s + hw, rise, d2, 63);
  if (c.lod) return;
  m.use(S.dark);
  const n = Math.round(rise / 0.21);
  for (let i = 0; i < n; i++) { const z = d1 - (run * i) / n, h = (rise * (i + 1)) / n; bx(m, f, s - 0.5, h - 0.21, z - run / n, s + 0.5, h, z + 0.02, 17); }
  for (const x of [s - 0.68, s + 0.68]) {
    m.use(S.steel); slab(x - 0.12, x + 0.12, 0, 0.25);
    m.use(S.rail); slab(x - 0.02, x + 0.02, 0.25, 1.0);
    m.use(S.dark); slab(x - 0.05, x + 0.05, 1.0, 1.07);
    bx(m, f, x - 0.05, 1.0, d1, x + 0.05, 1.07, d - 0.4, 63);
    m.use(S.rail); bx(m, f, x - 0.02, 0.15, d1, x + 0.02, 1.0, d - 0.4, 13);
  }
}
