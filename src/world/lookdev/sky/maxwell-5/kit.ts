// Shared frame, palette and modelling helpers for the Chinatown Complex rebuild.
import { M, Rng, S, STRIDE, Xf, rgb, scaleHex, type G, type Rect, type V } from '../../stretch/dress/geo';
import { ASPECT, RECTS } from './atlas';

/** Frame on the wing facing the Smith and Trengganu junction. +z looks up Smith Street, +x toward Temple Street. */
export const F = Xf.facing([-1032.6, 4, 81], 0.87, 0.493);

/** Cladding colours sampled from photographs: blue, peach, mint, yellow. */
export const CLAD = [0x3c64ac, 0xe49a80, 0x5cbca6, 0xe4d898];
export const RED = 0xc0584a, GREEN = 0x5aa88a, TRIM = 0x8a4c44, CONC = 0xb4b0a8;

export interface Look {
  /** Share of flats with a light on. */
  lit: number;
  /** Brightness of lit flat windows. */
  win: number;
  /** Brightness inside shops and halls. */
  shop: number;
  /** Light in the common corridors. */
  corr: number;
  /** Warm spill on the wall above the shop canopy. */
  spill: number;
  /** Afterglow kept on the slab faces turned from the sunset. */
  lift: number;
  /** Brightness of the upper galleries. */
  hall: number;
  /** Brightness of signs. */
  sign: number;
}
export const LOOK: Look = { lit: 0.17, win: 1.25, shop: 2.7, corr: 0.8, spill: 0.14, lift: 0.02, hall: 0.62, sign: 0.6 };

export interface Ctx {
  g: G;
  /** Pen for printed matter drawn from this model's own atlas. */
  p: G;
  r: Rng;
  look: Look;
  /** 0 near, 1 middle, 2 far. */
  lod: number;
  hi: boolean;
  img(group: string, i: number): Rect;
}

/** Printed panel from this model's atlas, lit like the main pen. */
export function print(c: Ctx, key: string, x0: number, y0: number, x1: number, y1: number, z: number, em = 0, tint = 0xffffff, surf: number = S.atlas) {
  const { g, p } = c;
  p.f = g.f; p.enc = g.enc; p.recv = g.recv; p.fill = g.fill; p.ao = g.ao;
  p.img(RECTS[key] ?? [0, 0, 1, 1], em, surf, tint);
  if (surf === S.screen) p.par = 1;
  p.panel(x0, y0, x1, y1, z);
}

/** Printed panel split into cells so baked light can fall across it. `q` windows the cell, v up. */
export function photo(c: Ctx, key: string, x0: number, y0: number, x1: number, y1: number, z: number, em = 0, nu = 3, nv = 2, q: Rect = [0, 0, 1, 1], tint = 0xffffff) {
  const { g, p } = c, r = RECTS[key] ?? [0, 0, 1, 1], w = r[2] - r[0], h = r[3] - r[1];
  p.f = g.f; p.enc = g.enc; p.recv = g.recv; p.fill = g.fill; p.ao = g.ao;
  p.img([r[0] + q[0] * w, r[1] + q[1] * h, r[0] + q[2] * w, r[1] + q[3] * h], em, S.atlas, tint);
  p.grid(c.lod ? 1 : nu, c.lod ? 1 : nv, (u, v) => [x0 + (x1 - x0) * u, y0 + (y1 - y0) * v, z]);
}
/** Fill a wall with a photograph at its own proportions. */
export function tile(c: Ctx, key: string, x0: number, x1: number, y0: number, y1: number, z: number, em = 0, flip = false) {
  const a = ASPECT[key] ?? 1.5, h = y1 - y0, n = Math.max(1, Math.round((x1 - x0) / (h * a))), w = (x1 - x0) / n;
  const s = Math.min(1, w / h / a);
  for (let i = 0; i < n; i++) {
    const o = (1 - s) * (n > 1 ? i / (n - 1) : 0.5), f = (i % 2 === 1) !== flip;
    photo(c, key, x0 + i * w, y0, x0 + (i + 1) * w, y1, z, em, 3, 2, f ? [o + s, 0, o, 1] : [o, 0, o + s, 1]);
  }
}
/** Two-sided cut-out card. */
export function card(c: Ctx, key: string, x0: number, y0: number, x1: number, y1: number, z: number, em = 0, surf: number = S.cut, tint = 0xffffff) {
  print(c, key, x0, y0, x1, y1, z, em, tint, surf); c.p.back(x0, y0, x1, y1, z - 0.01);
}

export const light = (hex: number, k: number): V => { const c = rgb(hex); return [c[0] * k, c[1] * k, c[2] * k]; };

/** Draw what follows as an enclosed, self-lit space. */
export function inside(g: G, hex: number, k: number, enc = 1) { g.enc = enc; g.recv = 0; g.fill = light(hex, k); }
export function outside(g: G) { g.enc = 0; g.recv = 1; g.fill = [0, 0, 0]; g.ao = 1; }

/** Rewrite emission, fill or occlusion of the vertices written since `from`. */
export function each(g: G, from: number, fn: (a: Float32Array, o: number) => void) {
  for (let i = from; i < g.b.n; i++) fn(g.b.a, i * STRIDE);
}
/** Give the two lower vertices of the last quad one emission and the upper two another. */
export function fade(g: G, lo: number, hi: number) {
  const a = g.b.a, o = (g.b.n - 4) * STRIDE;
  a[o + 13] = a[o + STRIDE + 13] = lo; a[o + 2 * STRIDE + 13] = a[o + 3 * STRIDE + 13] = hi;
}

/** A lamp inside an enclosed space, in the pen's frame. */
export interface Bulb { at: V; k: number; r: number }

/**
 * Relight what was drawn since `from` (on both pens) from a few lamps, so rooms hold pools of light and
 * fall off into their corners. `amb` is the share left everywhere.
 */
export function mark(c: Ctx): [number, number] { return [c.g.b.n, c.p.b.n]; }
export function relight(c: Ctx, from: [number, number], bulbs: Bulb[], amb: number, gain = 1) {
  const f = c.g.f, W = bulbs.map((b) => ({ p: f.p(...b.at), k: b.k, r2: b.r * b.r }));
  const fn = (a: Float32Array, o: number) => {
    if (a[o + 15] < 0.5) return;
    let e = amb;
    for (const b of W) {
      const dx = b.p[0] - a[o], dy = b.p[1] - a[o + 1], dz = b.p[2] - a[o + 2], d2 = dx * dx + dy * dy + dz * dz;
      if (d2 > b.r2) continue;
      const q = 1 - d2 / b.r2, nl = (dx * a[o + 3] + dy * a[o + 4] + dz * a[o + 5]) / Math.sqrt(d2 + 1e-4);
      e += b.k * q * q * (0.45 + 0.55 * Math.max(0, nl));
    }
    e *= gain; a[o + 16] *= e; a[o + 17] *= e; a[o + 18] *= e;
  };
  each(c.g, from[0], fn); each(c.p, from[1], fn);
}

/** Subdivided upright panel facing +z, for baked gradients. */
export function sheet(g: G, x0: number, y0: number, x1: number, y1: number, z: number, nu = 3, nv = 2) {
  g.grid(nu, nv, (u, v) => [x0 + (x1 - x0) * u, y0 + (y1 - y0) * v, z], x1 - x0, y1 - y0);
}
/** Subdivided level panel; `down` faces it downward. */
export function deck(g: G, x0: number, z0: number, x1: number, z1: number, y: number, down: boolean, nu = 3, nv = 2) {
  g.grid(nu, nv, (u, v) => [x0 + (x1 - x0) * u, y, down ? z0 + (z1 - z0) * v : z1 - (z1 - z0) * v], x1 - x0, z1 - z0);
}
/** Subdivided side panel at x, facing +x when `dir` > 0. */
export function flank(g: G, x: number, y0: number, y1: number, z0: number, z1: number, dir: number, nu = 3, nv = 2) {
  g.grid(nu, nv, (u, v) => [x, y0 + (y1 - y0) * v, dir > 0 ? z1 - (z1 - z0) * u : z0 + (z1 - z0) * u], z1 - z0, y1 - y0);
}

/** Frame on the plan edge a→b. Local +x runs a→b and +z faces out when the outline runs counter-clockwise seen from above. */
export function edge(a: readonly [number, number], b: readonly [number, number], y = 0): { f: Xf; L: number } {
  const dx = b[0] - a[0], dz = b[1] - a[1], L = Math.hypot(dx, dz);
  return { f: F.at(a[0], y, a[1], Math.atan2(-dz, dx)), L };
}

const jit = (i: number) => { const v = Math.sin(i * 127.1 + 311.7) * 43758.5453; return v - Math.floor(v); };

/** One cladding panel standing proud of a dark backing. Each colour has its own finish. */
export function clad(c: Ctx, x0: number, y0: number, x1: number, y1: number, z: number, k: number, seed = 0, d = 0.14) {
  const g = c.g, t = jit(seed), q = jit(seed + 57), warm = k & 1;
  const hex = scaleHex(CLAD[k & 3], 0.93 + 0.12 * q), mat = warm ? M.paint : M.panel;
  g.m(mat, hex, 0, (warm ? 0.62 : 0.4) + (t - 0.5) * 0.16);
  if (c.lod > 0) { g.panel(x0, y0, x1, y1, z + d); return; }
  const e = 0.035, f = z + d * (0.6 + 0.8 * t);
  g.panel(x0 + e, y0 + e, x1 - e, y1 - e, f, 0.88, 1);
  g.quad([x0 + e, y0 + e, z], [x1 - e, y0 + e, z], [x1 - e, y0 + e, f], [x0 + e, y0 + e, f], 0.7, 0.7);
  g.quad([x0 + e, y0 + e, z], [x0 + e, y0 + e, f], [x0 + e, y1 - e, f], [x0 + e, y1 - e, z], 0.88, 1);
  g.quad([x1 - e, y0 + e, f], [x1 - e, y0 + e, z], [x1 - e, y1 - e, z], [x1 - e, y1 - e, f], 0.88, 1);
}

export type Hole = [number, number, number, number];

/** Chequer of large panels in aligned columns. Neighbours never share a colour. Holes [x0, x1, y0, y1] stay open. */
export function chequer(c: Ctx, x0: number, y0: number, x1: number, y1: number, z: number, pw = 3.4, ph = 2.2, shift = 0, holes: Hole[] = []) {
  const nx = Math.max(1, Math.round((x1 - x0) / pw)), ny = Math.max(1, Math.round((y1 - y0) / ph));
  const w = (x1 - x0) / nx, h = (y1 - y0) / ny, g = c.g;
  if (c.lod === 0) { g.m(M.concrete, 0x8a8680); wall(g, x0, x1, y0, y1, z + 0.01, holes, 0.7, 0.8); }
  const seed0 = Math.round(x0 * 7 + y0 * 13 + shift * 101);
  const grid: number[][] = [];
  for (let j = 0; j < ny; j++) {
    grid.push([]);
    for (let i = 0; i < nx; i++) {
      // The real wall alternates blue/mint and peach/yellow in a loose diagonal.
      const s = seed0 + i * 11 + j * 5, cool = (i + j + shift) % 2 === 0;
      let k = cool ? (jit(s) < 0.55 ? 0 : 2) : jit(s) < 0.55 ? 1 : 3;
      if (i > 1 && j > 0 && grid[j - 1][i - 1] === k && grid[j][i - 2] === k) k = (k + 2) & 3;
      grid[j].push(k);
      let parts: Hole[] = [[x0 + i * w, x0 + (i + 1) * w, y0 + j * h, y0 + (j + 1) * h]];
      for (const o of holes) parts = parts.flatMap((q) => cut(q, o));
      for (const q of parts) if (q[1] - q[0] > 0.12 && q[3] - q[2] > 0.12) clad(c, q[0], q[2], q[1], q[3], z, k, s);
    }
  }
}
function cut(q: Hole, o: Hole): Hole[] {
  if (o[0] >= q[1] || o[1] <= q[0] || o[2] >= q[3] || o[3] <= q[2]) return [q];
  const out: Hole[] = [], a = Math.max(q[0], o[0]), b = Math.min(q[1], o[1]);
  if (o[0] > q[0]) out.push([q[0], o[0], q[2], q[3]]);
  if (o[1] < q[1]) out.push([o[1], q[1], q[2], q[3]]);
  if (o[2] > q[2]) out.push([a, b, q[2], o[2]]);
  if (o[3] < q[3]) out.push([a, b, o[3], q[3]]);
  return out;
}

/** Reveals of an opening cut `d` deep behind the plane z. */
export function reveal(g: G, x0: number, y0: number, x1: number, y1: number, z: number, d: number, ao = 0.6, sill = true) {
  const b = z - d;
  g.quad([x0, y0, z], [x0, y0, b], [x0, y1, b], [x0, y1, z], ao, ao);
  g.quad([x1, y0, b], [x1, y0, z], [x1, y1, z], [x1, y1, b], ao, ao);
  g.under(x0, b, x1, z, y1, ao * 0.8);
  if (sill) g.top(x0, b, x1, z, y0, ao + 0.15);
}

/** Wall in the plane z with rectangular holes [x0, x1, y0, y1]. */
export function wall(g: G, x0: number, x1: number, y0: number, y1: number, z: number, holes: [number, number, number, number][], ao0 = 1, ao1 = 1) {
  const xs = [...new Set([x0, x1, ...holes.flatMap((h) => [h[0], h[1]])])].filter((x) => x >= x0 && x <= x1).sort((a, b) => a - b);
  const ao = (y: number) => ao0 + ((ao1 - ao0) * (y - y0)) / (y1 - y0);
  for (let i = 0; i < xs.length - 1; i++) {
    const a = xs[i], b = xs[i + 1], m = (a + b) / 2;
    const hs = holes.filter((h) => h[0] < m && h[1] > m).sort((p, q) => p[2] - q[2]);
    let y = y0;
    for (const h of [...hs, [0, 0, y1, y1]]) {
      if (h[2] > y + 1e-3) g.panel(a, y, b, h[2], z, ao(y), ao(h[2]));
      y = Math.max(y, h[3]);
    }
  }
}

/** Railing along x. */
export function rail(c: Ctx, x0: number, x1: number, y: number, z: number, hex: number, h = 1.0, gap = 0.3) {
  const g = c.g; g.m(M.paint, hex, 0, 0.5);
  g.bx(x0, y + h - 0.06, z - 0.03, x1, y + h, z + 0.03, 32);
  if (c.lod > 0) { g.panel(x0, y + h * 0.5, x1, y + h * 0.5 + 0.06, z); return; }
  g.panel(x0, y + 0.12, x1, y + 0.17, z);
  const st = c.hi ? gap * 0.6 : gap;
  for (let x = x0; x <= x1 + 0.01; x += st) { g.panel(x - 0.02, y, x + 0.02, y + h, z); g.quad([x, y, z + 0.03], [x, y, z - 0.03], [x, y + h, z - 0.03], [x, y + h, z + 0.03]); }
}

/** Fluorescent batten. */
export function tube(g: G, x: number, y: number, z: number, len = 1.2, hex = 0xf4f6ff, em = 4, along = false) {
  g.glow(hex, em);
  if (along) g.bx(x - 0.05, y - 0.06, z - len / 2, x + 0.05, y, z + len / 2, 4);
  else g.bx(x - len / 2, y - 0.06, z - 0.05, x + len / 2, y, z + 0.05, 4);
}

/** Cheap lantern for dense shop displays. */
export function lantern(g: G, x: number, y: number, z: number, r: number, hex: number, em: number, tall = false) {
  const h = r * (tall ? 1.25 : 0.85), k = r * 0.5;
  g.m(S.lantern, hex, em, 0).lathe(x, y, z, [[k, -h], [r, -h * 0.4], [r, h * 0.4], [k, h]], g.q < 0.7 ? 9 : 8, { unit: true });
}

/** Air-con condenser against a wall. */
export function condenser(c: Ctx, x: number, y: number, z: number) {
  const g = c.g;
  g.flat(0xc8c8c2, 0.6).bx(x - 0.42, y, z, x + 0.42, y + 0.58, z + 0.32, 32 | 4);
  g.img(c.img('ac', 0)).panel(x - 0.4, y + 0.02, x + 0.4, y + 0.56, z + 0.33);
}

/** Flight of steps rising from z1 (street) back to z0 (landing at height h). */
export function steps(g: G, x0: number, x1: number, z0: number, h: number, n: number, tread = 0.32, hex = 0x9a9894) {
  g.m(M.granite, hex);
  for (let k = 0; k < n; k++) {
    const y = h * (1 - (k + 1) / (n + 1)), z = z0 + k * tread;
    g.bx(x0, -0.3, z, x1, y, z + tread, 8 | 32, 0.75);
  }
}
