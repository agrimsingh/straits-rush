// Facade vocabulary shared by the houses of 17–22 North Canal Road.
import type { HeroRoom, HeroWindow } from '../../api';
import { ALL, arc, art, BOT, FRONT, hash, joinery, lamp, M, mod, paint, S, shadeHex, TOP, wood } from './kit';
import type { Hex, HeroSurface, Pen, Vec3 } from './kit';
import { KEY, tint } from './props';

/** Horizontal moulding whose top sits at h. */
export function course(k: Pen, s0: number, s1: number, h: number, e: number, t: number, surf: HeroSurface, d = 0) {
  k.use(surf);
  if (k.lod > 0) { if (k.lod === 1 || t > 0.2) k.box(s0, h - t, d, s1, h, d + e, FRONT | TOP | BOT); return; }
  k.mould(s0, s1, [[d, h - t], [d + e - 0.02, h - t], [d + e, h - t + 0.02], [d + e, h - 0.02], [d + e - 0.02, h], [d, h + 0.01]]);
}

/** Potted plant with arching leaves. */
export function plant(k: Pen, s: number, h: number, d: number, size = 1, pot: Hex = '#8a5440', v = 0) {
  const md = mod(k.m, `plant${v % 3}`, (q) => {
    q.use(KEY); q.lathe(0, 0, 0, [[0.13, 0], [0.18, 0.28], [0.2, 0.28], [0.2, 0.33], [0.17, 0.33]], 10);
    q.use(S('soil', '#3a2e26')); q.lathe(0, 0.3, 0, [[0.18, 0], [0, 0.01]], 8);
    const tones = ['#4e6a38', '#5e7a40', '#6a8448'].map((c) => S('foliage', c, { wear: 0, rough: 0.8, scale: 0.3 }));
    const n = 22 + (v % 3) * 4;
    for (let i = 0; i < n; i++) {
      const g = i * 2.4 + v, up = 0.35 + hash(i, v, 1) * 0.6, out = 0.2 + hash(i, v, 2) * 0.3, w = 0.05 + hash(i, v, 3) * 0.04;
      const c = Math.cos(g), sn = Math.sin(g);
      const P = (t: number, o: number): Vec3 => { const r = out * t * t + 0.03, y = 0.3 + up * Math.sin(t * 2.1) * 1.05; return [c * r - sn * o, y, sn * r + c * o]; };
      q.use(tones[i % 3]);
      const ts = [0, 0.4, 0.75, 1], ws = [0.2, 1, 0.8, 0.05];
      for (let j = 0; j < 3; j++) for (const f of [1, -1]) q.q(P(ts[j], -w * ws[j]), P(ts[j], w * ws[j]), P(ts[j + 1], w * ws[j + 1]), P(ts[j + 1], -w * ws[j + 1]), [c * f, 0.6 * f, sn * f]);
    }
  });
  k.rot(s, d, v * 1.7).place(md, 0, h, 0, { scale: [size, size, size], surf: tint(S('plaster', pot, { wear: 0.3, rough: 0.8 })) });
}

/** One shutter leaf, 0.55 x 1.6 m, hinged at s = 0. `glazed` leaves carry four panes over louvres. */
function leaf(k: Pen, glazed: boolean) {
  return mod(k.m, glazed ? 'leaf-g' : 'leaf-l', (q) => {
    const W = 0.55, H = 1.6, t = 0.065, z = 0.022;
    q.use(KEY);
    q.box(0, 0, -z, t, H, z, ALL); q.box(W - t, 0, -z, W, H, z, ALL);
    const rail = (h: number, r = 0.07) => q.box(t, h, -z, W - t, h + r, z, FRONT | TOP | BOT | 2);
    const slats = (h0: number, h1: number) => {
      const n = Math.round((h1 - h0) / 0.075), p = (h1 - h0) / n;
      for (let i = 0; i < n; i++) {
        const y = h0 + i * p, A: Vec3 = [t, y, 0.016], B: Vec3 = [W - t, y, 0.016], C: Vec3 = [W - t, y + p * 1.15, -0.016], D: Vec3 = [t, y + p * 1.15, -0.016];
        q.q(A, B, C, D, [0, 0.5, 1]); q.q(A, B, C, D, [0, -0.5, -1]);
      }
    };
    rail(0, 0.1); rail(H - 0.08);
    if (glazed) {
      slats(0.1, 0.85); rail(0.85, 0.08); rail(1.2, 0.04);
      q.box(W / 2 - 0.02, 0.93, -0.015, W / 2 + 0.02, H - 0.08, 0.015, 15);
      q.use(S('spandrel', '#3a4448', { rough: 0.15 })); q.box(t, 0.93, -0.004, W - t, H - 0.08, 0.004, 3);
    } else { slats(0.1, 0.55); rail(0.55); slats(0.62, 1.05); rail(1.05); slats(1.12, H - 0.08); }
  });
}

/** A pair of shutters hinged at the jambs; swing in radians, 0 closed. */
export function shutters(k: Pen, s0: number, h0: number, s1: number, h1: number, d: number, glazed: boolean, col: Hex, a: number, b = a) {
  const w = (s1 - s0) / 2, o = { scale: [w / 0.55, (h1 - h0) / 1.6, 1] as Vec3, surf: tint(joinery(col, { fill: 0.1, wear: 0.15 })) };
  const md = leaf(k, glazed);
  k.rot(s0, d, a).place(md, 0, h0, 0, o);
  k.rot(s1 - Math.cos(b) * w, d + Math.sin(b) * w, -b).place(md, 0, h0, 0, o);
}

/** Fill the corners above a semicircular or segmental head inside the box [s0, s1] x [spring, top]. */
export function spandrel(k: Pen, c: number, spring: number, r: number, ry: number, top: number, d0: number, d1 = 0, n = 12) {
  const A = arc(c, spring, r, 0, Math.PI, n, ry);
  for (let i = 0; i < n; i++) {
    const p = A[i], q = A[i + 1];
    k.q([q[0], q[1], d1], [p[0], p[1], d1], [p[0], top, d1], [q[0], top, d1], [0, 0, 1]);
    k.q([p[0], p[1], d0], [q[0], q[1], d0], [q[0], q[1], d1], [p[0], p[1], d1], [c - (p[0] + q[0]) / 2, spring - (p[1] + q[1]) / 2 - 0.01, 0]);
  }
}
/** Downpipe with a swan neck from the gutter at `out`. */
export function downpipe(k: Pen, s: number, h0: number, h1: number, out: number, d = 0.22) {
  if (k.lod) return;
  k.use(paint('#dcdcd8', { wear: 0.2, rough: 0.55, fill: 0.08 }));
  k.pipe([[s, h1 + 0.05, out], [s, h1 - 0.3, out], [s, h1 - 0.7, d], [s, h0, d]], 0.055, 8, 0.12);
  k.box(s - 0.13, h1 - 0.25, out - 0.12, s + 0.13, h1 + 0.05, out + 0.1, 61);
  for (let y = h0 + 1.5; y < h1 - 1; y += 2.2) { k.cyl(s, d, 0.065, y, y + 0.05, 8, 0.065, false); k.box(s - 0.02, y + 0.01, 0, s + 0.02, y + 0.04, d, 60); }
}

// ---------- surfaces ----------
/** Painted plaster carrying the generated wall texture. */
export const wall = (c: Hex, o: Partial<HeroSurface> = {}): HeroSurface => ({ mat: 'plaster', tint: c, sculpt: 'wall', age: 0.12, bounce: 0.25, ...o });
/** Plain trim in the same paint. */
export const trim = (c: Hex, o: Partial<HeroSurface> = {}): HeroSurface => S('plaster', shadeHex(c, 0.93), { wear: 0.12, rough: 0.85, detail: 0.4, age: 0.12, bounce: 0.25, ...o });
export const TILE: HeroSurface = S('clay-roof', '#b06a4c', { wear: 0.25, fill: 0.1, rough: 0.85 });
export const RIDGE: HeroSurface = S('plaster', '#a8644a', { wear: 0.3, fill: 0.1 });
export const FLOOR: HeroSurface = S('terracotta-floor', '#a06850', { rough: 0.7, wear: 0.3, bounce: 0.4 });
const FAR = S('paint', '#3c3e40', { rough: 0.4 });
const FARLIT = S('paint', '#4a4440', { glow: 0.5, glowColor: '#ffd8a8' });

export function room(seed: number, lit: number, r: HeroRoom = 'office', kelvin = 3000, blind?: number): HeroWindow {
  return { room: r, lit: lit * 0.8, kelvin, blind: blind ?? 0.15 + hash(seed, 3) * 0.5, depth: 6, seed, tint: '#4e5558', reflect: 0.5 };
}

export interface Win { n?: number; rows?: number; col?: Hex; g?: number; lit?: number; r?: HeroRoom; blind?: number; sill?: HeroSurface | null; transom?: number; gain?: number }

/** Recessed timber window with `n` lights, each split by glazing bars. */
export function win(k: Pen, o: number[], surf: HeroSurface, seed: number, w: Win = {}) {
  const [s0, h0, s1, h1] = o, n = w.n ?? 2, rows = w.rows ?? 3, col = w.col ?? '#262424', g = w.g ?? -0.22, lit = w.lit ?? 0;
  const W = s1 - s0, H = h1 - h0;
  if (k.lod === 2) { k.use(lit ? FARLIT : FAR); k.rect(s0, h0, s1, h1, 0.04); return; }
  const pane = { ...room(seed, lit, w.r ?? 'office', 3000, w.blind), reflect: 0.35 };
  k.use({ ...surf, ao: 0.85 }); k.reveal(s0, h0, s1, h1, g, 0);
  if (w.sill !== null && !k.lod) { k.use(w.sill ?? trim(surf.tint!)); k.box(s0 - 0.1, h0 - 0.1, 0, s1 + 0.1, h0, 0.1, 61); }
  if (k.lod) { k.pane(s0, h0, s1, h1, g, { ...pane, bars: [n, Math.min(rows, 4)], frameColor: col, grade: { gain: w.gain ?? 0.8, bar: 0.08 } }); return; }
  k.pane(s0, h0, s1, h1, g, { ...pane, grade: { gain: w.gain ?? 0.7, steady: 0.5, recess: [0.2, -g] } });
  const key = `win${W.toFixed(2)}x${H.toFixed(2)}x${n}x${rows}x${w.transom ?? 0}`;
  const md = mod(k.m, key, (q) => {
    q.use(KEY);
    const t = 0.09, z = 0.08;
    q.box(0, 0, 0, t, H, z, 9); q.box(W - t, 0, 0, W, H, z, 5); q.box(t, 0, 0, W - t, t, z, 17); q.box(t, H - t, 0, W - t, H, z, 33);
    for (let i = 1; i < n; i++) { const x = (W * i) / n; q.box(x - 0.05, t, 0, x + 0.05, H - t, z, 13); }
    for (let j = 1; j < rows; j++) { const y = (H * j) / rows; q.box(t, y - 0.016, 0, W - t, y + 0.016, 0.035, 49); }
    if (w.transom) { const y = H * w.transom; q.box(t, y - 0.045, 0, W - t, y + 0.045, z, 49); }
  });
  k.place(md, s0, h0, g, { surf: tint(joinery(col, { bounce: 0.3, fill: 0.05 })) });
}

/** Window with a pair of louvred shutters. */
export function shuttered(k: Pen, o: number[], surf: HeroSurface, seed: number, col: Hex, a: number, b = a, lit = 0) {
  const [s0, h0, s1, h1] = o;
  if (k.lod === 2 && !a && !b) { k.use(S('paint', col)); k.rect(s0, h0, s1, h1, 0.04); return; }
  win(k, o, surf, seed, { lit, r: 'restaurant', g: -0.2, rows: 2 });
  if (k.lod === 2) return;
  if (k.lod) {
    k.use(joinery(col));
    const lw = (s1 - s0) / 2;
    for (const [x, sg, an] of [[s0, 1, a], [s1, -1, b]]) {
      const ex = x + sg * Math.cos(an) * lw, ez = 0.02 + Math.sin(an) * lw;
      k.both([x, h0, 0.02], [ex, h0, ez], [ex, h1, ez], [x, h1, 0.02], [-sg * Math.sin(an), 0, Math.cos(an)]);
    }
    return;
  }
  shutters(k, s0, h0, s1, h1, 0.02, false, col, a, b);
}

/** Shop opening showing one of the generated interiors behind a frame. */
export function shop(k: Pen, o: number[], i: number, g = -0.5, col: Hex = '#2a2624', n = 3, glass = true) {
  const [s0, h0, s1, h1] = o;
  if (k.lod === 2) { k.use(FARLIT); k.rect(s0, h0, s1, h1, 0.04); return; }
  k.use(S('paint', '#3a3430', { bounce: 0.4, ao: 0.8 })); k.reveal(s0, h0, s1, h1, g, 0);
  k.use(art(`room${i}`, { glow: 1.1, glowColor: '#ffe8cc', indoor: 0.6, bounce: 0 })); k.rect(s0, h0, s1, h1, g);
  if (k.lod) return;
  if (glass) { k.use(M.glass); k.rect(s0, h0, s1, h1, g + 0.25); }
  k.use(joinery(col, { bounce: 0.3 }));
  const z = g + 0.22;
  for (let j = 0; j <= n; j++) { const x = s0 + ((s1 - s0) * j) / n; k.box(Math.max(s0, x - 0.05), h0, z, Math.min(s1, x + 0.05), h1, z + 0.08, 13); }
  k.box(s0, h1 - 0.55, z, s1, h1 - 0.47, z + 0.08, 49); k.box(s0, h0, z, s1, h0 + 0.12, z + 0.08, 17);
}

/** Wall with openings; flat at LOD2. */
export function shell(k: Pen, s0: number, h0: number, s1: number, h1: number, holes: number[][], surf: HeroSurface, d = 0) {
  k.use(surf);
  if (k.lod === 2) k.rect(s0, h0, s1, h1, d); else k.wall(s0, h0, s1, h1, holes, d);
}

/** Pilaster with a base and a stepped capital. */
export function pilaster(k: Pen, a: number, b: number, h0: number, h1: number, surf: HeroSurface, e = 0.14) {
  if (k.lod === 2) return;
  k.use(surf); k.box(a, h0, 0, b, h1, e, 13);
  if (k.lod) return;
  k.box(a - 0.04, h0, 0, b + 0.04, h0 + 0.3, e + 0.05, 29);
  k.box(a - 0.04, h1 - 0.3, 0, b + 0.04, h1 - 0.16, e + 0.05, 45);
  k.box(a - 0.09, h1 - 0.16, 0, b + 0.09, h1, e + 0.1, 61);
}

/** Canvas awning in one or more bays, each with an optional lettered valance. */
export function awning(k: Pen, s0: number, s1: number, h: number, proj: number, drop: number, top: HeroSurface, col: Hex, valance?: HeroSurface, bays = 1) {
  const y = h - drop, v = 0.3, under = S('fabric', col, { rough: 0.9, bounce: 0.5 });
  k.use(top); k.m.quad(k.p(s0, y, proj), k.p(s1, y, proj), k.p(s1, h, 0), k.p(s0, h, 0), [s0, 0]);
  k.use(under); k.m.quad(k.p(s1, y - 0.01, proj), k.p(s0, y - 0.01, proj), k.p(s0, h - 0.01, 0), k.p(s1, h - 0.01, 0));
  for (let i = 0; i < bays; i++) {
    const a = s0 + ((s1 - s0) * i) / bays, b = s0 + ((s1 - s0) * (i + 1)) / bays;
    k.use(valance && k.lod < 2 ? valance : under); k.rect(a, y - v, b, y, proj);
  }
  if (k.lod) return;
  k.use(under); k.back(s0, y - v, s1, y, proj - 0.01);
  k.use(M.iron); k.box(s0, h - 0.08, 0, s1, h + 0.06, 0.12, 61);
  for (let x = s0 + 0.1; x <= s1; x += (s1 - s0 - 0.2) / Math.max(1, Math.round((s1 - s0) / 3))) k.tube([x, h - 0.9, 0.03], [x, y - 0.04, proj - 0.03], 0.025, 4);
}

/** Gable roof between s0 and s1, from depth d0 (front) back to d1. */
export function gableRoof(k: Pen, s0: number, s1: number, d0: number, d1: number, eave: number, ridge: number, surf = TILE) {
  const c = (d0 + d1) / 2;
  k.use(surf);
  k.m.quad(k.p(s0, eave, d0), k.p(s1, eave, d0), k.p(s1, ridge, c), k.p(s0, ridge, c), [s0, 0]);
  k.m.quad(k.p(s1, eave, d1), k.p(s0, eave, d1), k.p(s0, ridge, c), k.p(s1, ridge, c), [s0, 0]);
  if (k.lod < 2) { k.use(RIDGE); k.box(s0, ridge - 0.12, c - 0.14, s1, ridge + 0.1, c + 0.14, 19); }
}

/** Gable end wall at s. */
export function gableEnd(k: Pen, s: number, d0: number, d1: number, lo: number, eave: number, ridge: number, surf: HeroSurface, dir: 1 | -1) {
  k.use(surf); k.profile([[d0, lo], [d0, eave], [(d0 + d1) / 2, ridge], [d1, eave], [d1, lo]], s, dir);
}

/** Small floodlight on a ledge. */
export function flood(k: Pen, s: number, h: number) {
  if (k.lod) return;
  k.use(M.iron); k.box(s - 0.03, h, 0.05, s + 0.03, h + 0.12, 0.2, 13); k.box(s - 0.16, h + 0.1, 0.1, s + 0.16, h + 0.3, 0.3, ALL);
  k.use(lamp('#ffd8a8', 0.8)); k.flat(s - 0.12, s + 0.12, 0.13, 0.27, h + 0.305);
}

/** High cafe table on a black steel frame with four stools. */
export function highTable(k: Pen, s: number, d: number, len = 1.8) {
  const md = mod(k.m, `high${len}`, (q) => {
    const a = len / 2, top = wood('#8a5a3a', { bounce: 0.4 });
    q.use(top); q.box(-a, 0.98, -0.35, a, 1.04, 0.35, ALL);
    q.use(M.iron);
    for (const x of [-a + 0.08, a - 0.08]) for (const z of [-0.28, 0.28]) q.box(x - 0.025, 0, z - 0.025, x + 0.025, 0.98, z + 0.025, 15);
    q.box(-a + 0.08, 0.25, -0.02, a - 0.08, 0.29, 0.02, 51);
    for (const x of [-a * 0.5, a * 0.5]) for (const z of [-0.62, 0.62]) {
      q.use(top); q.box(x - 0.17, 0.7, z - 0.15, x + 0.17, 0.74, z + 0.15, ALL);
      q.use(M.iron);
      for (const i of [-0.14, 0.14]) for (const j of [-0.12, 0.12]) q.box(x + i - 0.015, 0, z + j - 0.015, x + i + 0.015, 0.7, z + j + 0.015, 15);
    }
  });
  if (!k.lod) k.place(md, s, 0, d);
}

/** Sign board with a backing. */
export function board(k: Pen, s0: number, h0: number, s1: number, h1: number, d: number, surf: HeroSurface, edge: Hex = '#2c2826') {
  if (k.lod === 2) return;
  k.use(paint(edge)); k.box(s0, h0, d, s1, h1, d + 0.06, 60);
  k.use(surf); k.rect(s0, h0, s1, h1, d + 0.06);
}
