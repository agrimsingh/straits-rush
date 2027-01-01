// Small modelling helpers in a facade frame: x along the wall, y up, +z outward.
import { lift, offsetRing, type MeshBuilder, type Surface, type SurfaceSpec, type Ring, type Vec2, type Vec3 } from '../_kit/kit';
import { S, facade, glazing, spotted, tiles, washed } from './masonry';
import type { Fr } from './plan';

export type G = MeshBuilder;

/** Kit surface washed by floodlight, spared on upward faces. */
export const lit = (spec: SurfaceSpec, k = 1, color = 0xffb45e): Surface =>
  S({ ...spec, glow: { mode: 'flood', color, intensity: 0.42 * k, base: 1e5, reach: 10, wallsOnly: true } });

// Warm cast-granite and Shanghai plaster.
const STONE = 0xb3a693, TRIM = 0xbcaf9b, BASE = 0xb0a390, WHITE = 0xd6d1c6;
const PALE = 0xffc890;
const ash = { skin: 'ashlar' as const }, tr = { weather: 0.6, rough: 0.75 }, wh = { weather: 0.35, rough: 0.7, light: PALE };

export const M = {
  // Lit by the facade fittings.
  stone: facade(STONE, 1, ash),
  trim: facade(TRIM, 1.05, tr),
  base: facade(BASE, 1, { skin: 'rustic' }),
  baseTrim: facade(BASE, 1, tr),
  col: facade(0xc0b4a0, 1, { skin: 'drum', weather: 0.6, rough: 0.72 }),
  colFar: facade(0xc0b4a0, 1, { skin: 'fluted', weather: 0.6, rough: 0.72 }),
  soot: facade(0x857a6c, 0.7, tr),
  soffit: facade(0xc0b4a0, 1, { skin: 'coffer', weather: 0.3, wet: 0 }),
  recess: facade(STONE, 1, { ...ash, wet: 0 }),
  inner: facade(TRIM, 1, { ...tr, wet: 0 }),
  // Single fittings.
  turret: spotted(STONE, 1.0, { ...ash, w: 0.9, reach: 3.5, fill: 0.12 }),
  pilaster: spotted(WHITE, 0.8, { ...wh, w: 0.9, reach: 1.8, fill: 0.06 }),
  podium: spotted(BASE, 0.8, { skin: 'rustic', w: 1.0, reach: 3, fill: 0.08 }),
  // Even washes.
  wash: washed(TRIM, 0.6, tr),
  washStone: washed(STONE, 0.4, ash),
  washBase: washed(BASE, 0.1, { skin: 'rustic' }),
  washSoot: washed(0x857a6c, 0.25, tr),
  washSoffit: washed(0xc0b4a0, 1.8, { weather: 0.3, wet: 0 }),
  white: washed(WHITE, 0.06, wh),
  banded: washed(WHITE, 0.06, { ...wh, skin: 'banded' }),
  whiteLit: washed(WHITE, 0.8, wh),
  rail: washed(WHITE, 1.3, { ...wh, skin: 'rail', light: 0xffb060 }),
  railStone: washed(TRIM, 0.25, { ...tr, skin: 'rail' }),
  frame: washed(0xcfcabd, 0.2, { weather: 0.2, rough: 0.55 }),
  roof: tiles(0xb05a44, 0.04),
  cheek: washed(0xa39886, 0.12, tr),
  deck: S({ color: 0x857f76, pattern: 'concrete', cell: [3, 3], roughness: 0.9 }),
  wdeck: S({ color: 0xa29f98, pattern: 'concrete', cell: [3, 3], roughness: 0.9 }),
  pave: S({ color: 0x8d8578, pattern: 'tiles', cell: [0.8, 0.8], roughness: 0.8, glow: { mode: 'flood', color: 0xffb45e, intensity: 0.1, base: 1e5, reach: 10 } }),
  zinc: S({ color: 0x8a8f93, pattern: 'panels', cell: [0.6, 6], metalness: 0.5, roughness: 0.5, variation: 0.3 }),
  metal: S({ color: 0x3a3c3e, roughness: 0.5, metalness: 0.5 }),
  steel: lit({ color: 0xa3a6a6, roughness: 0.45, metalness: 0.4 }, 0.4),
  bulb: S({ color: 0xd2c3a0, roughness: 0.3, glow: { mode: 'emit', color: 0xffb45c, intensity: 3 } }),
  cove: S({ color: 0xa59c8c, roughness: 0.5, glow: { mode: 'emit', color: 0xffb866, intensity: 2.2 } }),
  hedge: S({ color: 0x3f5229, pattern: 'foliage', cell: [0.3, 0.3] }),
  bloom: S({ color: 0x8a4a52, pattern: 'foliage', cell: [0.25, 0.25] }),
  fabric: S({ color: 0xd4d1c8, roughness: 0.9, glow: { mode: 'flood', color: 0xffc890, intensity: 0.12, base: 1e5, reach: 10 } }),
  red: washed(0xb02c2e, 0.6, { weather: 0, light: 0xffe0c0 }),
  cloth: washed(0xd2d0c8, 0.2, { weather: 0, light: 0xffe0c0 }),
  water: S({ color: 0x3f8496, pattern: 'water', glow: { mode: 'emit', color: 0x40c0e0, intensity: 0.35 } }),
  clear: S({ color: 0x9fb4b8, roughness: 0.08, metalness: 0.3, opacity: 0.3, variation: 0 }),
  sky: S({ color: 0x6d7980, color2: 0xb0b2b4, pattern: 'curtain', coated: true, cell: [1.6, 2.4], fill: [0.92, 0.94], reflect: 0.6, glow: { mode: 'emit', color: 0xffc890, intensity: 0.06 } }),
  glass: glazing({ share: 0.55, gain: 0.6, spill: 0.35 }),
  bay: glazing({ share: 1, gain: 1.0, floor: 0.55, spill: 0.8, transom: 0.72, curtains: 0.6 }),
  bayLow: glazing({ share: 0.6, gain: 0.6, spill: 0.7, transom: 0.75, curtains: 0.8 }),
  glassDark: glazing({ share: 0.3, gain: 0.5, spill: 0.15 }),
  shop: glazing({ share: 0.7, gain: 0.6, floor: 0.08, glass: 0x403c36, frame: 0x8a8070, curtains: 0.3, spill: 0.2, recess: 0.35 }),
  dine: glazing({ share: 1, gain: 0.6, floor: 0.6, glass: 0x403a32, curtains: 0, spill: 0.4, recess: 0.1 }),
  upper: glazing({ share: 0.5, gain: 0.6, spill: 0.5 }),
  french: glazing({ share: 0.45, gain: 0.6, spill: 0.12, transom: 0.78, frame: 0xe0dcd2, recess: 0.35 }),
  hall: glazing({ share: 1, gain: 0.5, floor: 0.5, curtains: 0, spill: 0.3, recess: 0.15, frame: 0xe0dcd2 }),
};
const v = (b: G, x: number, y: number, z: number, nx: number, ny: number, nz: number, u: number, w: number) => b.vert(x, y, z, nx, ny, nz, u, w);
export const q4 = (b: G, a: number, c: number, d: number, e: number) => { b.tri(a, c, d); b.tri(a, d, e); };

/** Front-facing rectangle. With `cols` > 1 it is tessellated across so per-vertex light pools show. */
export function front(b: G, s: Surface, x0: number, x1: number, y0: number, y1: number, z: number, rows = 1, cols = 1) {
  b.begin(s);
  if (cols > 1) {
    let prev: number[] = [];
    for (let j = 0; j <= rows; j++) {
      const y = y0 + ((y1 - y0) * j) / rows, cur: number[] = [];
      for (let i = 0; i <= cols; i++) {
        const x = x0 + ((x1 - x0) * i) / cols;
        cur.push(v(b, x, y, z, 0, 0, 1, x, y));
        if (j && i) q4(b, prev[i - 1], prev[i], cur[i], cur[i - 1]);
      }
      prev = cur;
    }
    return;
  }
  let p = v(b, x0, y0, z, 0, 0, 1, x0, y0), q = v(b, x1, y0, z, 0, 0, 1, x1, y0);
  for (let i = 1; i <= rows; i++) {
    const y = y0 + ((y1 - y0) * i) / rows, r = v(b, x1, y, z, 0, 0, 1, x1, y), t = v(b, x0, y, z, 0, 0, 1, x0, y);
    q4(b, p, q, r, t); p = t; q = r;
  }
}
export function side(b: G, s: Surface, x: number, y0: number, y1: number, z0: number, z1: number, sx: 1 | -1, rows = 1) {
  b.begin(s);
  const [za, zb] = sx > 0 ? [z1, z0] : [z0, z1];
  let p = v(b, x, y0, za, sx, 0, 0, za, y0), q = v(b, x, y0, zb, sx, 0, 0, zb, y0);
  for (let i = 1; i <= rows; i++) {
    const y = y0 + ((y1 - y0) * i) / rows, r = v(b, x, y, zb, sx, 0, 0, zb, y), t = v(b, x, y, za, sx, 0, 0, za, y);
    q4(b, p, q, r, t); p = t; q = r;
  }
}
export function horiz(b: G, s: Surface, x0: number, x1: number, z0: number, z1: number, y: number, up = true) {
  b.begin(s);
  const [za, zb] = up ? [z1, z0] : [z0, z1], n = up ? 1 : -1;
  q4(b, v(b, x0, y, za, 0, n, 0, x0, za), v(b, x1, y, za, 0, n, 0, x1, za), v(b, x1, y, zb, 0, n, 0, x1, zb), v(b, x0, y, zb, 0, n, 0, x0, zb));
}
/** Box without its back face (unless `back`). flags: t top, b bottom, k back. */
export function blk(b: G, s: Surface, x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, flags = 'tb', rows = 1) {
  front(b, s, x0, x1, y0, y1, z1, rows);
  side(b, s, x0, y0, y1, z0, z1, -1, rows); side(b, s, x1, y0, y1, z0, z1, 1, rows);
  if (flags.includes('t')) horiz(b, s, x0, x1, z0, z1, y1);
  if (flags.includes('b')) horiz(b, s, x0, x1, z0, z1, y0, false);
  if (flags.includes('k')) { b.begin(s); q4(b, v(b, x1, y0, z0, 0, 0, -1, x1, y0), v(b, x0, y0, z0, 0, 0, -1, x0, y0), v(b, x0, y1, z0, 0, 0, -1, x0, y1), v(b, x1, y1, z0, 0, 0, -1, x1, y1)); }
}
let seed = 0;
export const reseed = () => { seed = 300; };
export const hash = (i: number) => Math.abs(Math.sin(i * 12.9898 + 4.1) * 43758.5453) % 1;
/** Glazed opening with nx × ny panes. Openings that share an id belong to one room. */
export function pane(b: G, s: Surface, x0: number, x1: number, y0: number, y1: number, z: number, nx = 3, ny = 3, id = seed++) {
  z += b.lod * 0.22; // keep clear of the wall at long range
  const q = (m: number) => Math.min(127, Math.max(2, Math.round(m * 10)));
  const packed = Math.min(15, nx) + 16 * Math.min(15, ny) + 256 * q(x1 - x0) + 32768 * q(y1 - y0);
  b.shade({ glow: packed, phase: Math.abs(id) % 997 }, () => {
    b.begin(s);
    q4(b, v(b, x0, y0, z, 0, 0, 1, 0, 0), v(b, x1, y0, z, 0, 0, 1, 1, 0), v(b, x1, y1, z, 0, 0, 1, 1, 1), v(b, x0, y1, z, 0, 0, 1, 0, 1));
  });
}
/** Wall panel lit by one fitting at (fx, fy). */
export function spot(b: G, s: Surface, x0: number, x1: number, y0: number, y1: number, z: number, fx: number, fy = y0) {
  z += b.lod * 0.06;
  b.shade({ phase: y1 - fy }, () => {
    b.begin(s);
    const p = (x: number, y: number) => v(b, x, y, z, 0, 0, 1, x - fx, y - fy);
    q4(b, p(x0, y0), p(x1, y0), p(x1, y1), p(x0, y1));
  });
}
/** Wall split into panels, one per fitting. */
export function spots(b: G, s: Surface, x0: number, x1: number, y0: number, y1: number, z: number, xs: readonly number[], fy = y0) {
  xs.forEach((x, i) => spot(b, s, i ? (xs[i - 1] + x) / 2 : x0, i < xs.length - 1 ? (x + xs[i + 1]) / 2 : x1, y0, y1, z, x, fy));
}
/** Pierced balustrade panel. */
export function rail(b: G, s: Surface, x0: number, x1: number, y0: number, y1: number, z: number, d = 0.25) {
  b.begin(s);
  q4(b, v(b, x0, y0, z, 0, 0, 1, x0, 0), v(b, x1, y0, z, 0, 0, 1, x1, 0), v(b, x1, y1, z, 0, 0, 1, x1, 1), v(b, x0, y1, z, 0, 0, 1, x0, 1));
  if (b.lod === 2) return;
  q4(b, v(b, x1, y0, z - d, 0, 0, -1, x1, 0), v(b, x0, y0, z - d, 0, 0, -1, x0, 0), v(b, x0, y1, z - d, 0, 0, -1, x0, 1), v(b, x1, y1, z - d, 0, 0, -1, x0, 1));
  horiz(b, s, x0, x1, z - d, z, y1);
}
/** Uplight wash: `a` at y0 falling to `c` over a few multiples of `reach`. */
export const wash = (y0: number, reach: number, a: number, c: number) => (_x: number, y: number) => c + (a - c) * Math.exp(-Math.max(0, y - y0) / reach);

/** Raised bar between two points on the wall plane. */
export function bar(b: G, s: Surface, a: Vec2, c: Vec2, w: number, z: number, d: number) {
  const dx = c[0] - a[0], dy = c[1] - a[1], l = Math.hypot(dx, dy), nx = (-dy / l) * w / 2, ny = (dx / l) * w / 2;
  strip(b, s, a, c, w, z + d);
  if (!b.near) return;
  for (const k of [1, -1]) {
    const p: Vec3 = [a[0] + nx * k, a[1] + ny * k, z], q: Vec3 = [c[0] + nx * k, c[1] + ny * k, z];
    oquad(b, s, [p, q, [q[0], q[1], z + d], [p[0], p[1], z + d]], [nx * k, ny * k, 0]);
  }
}
/** X brace inside a recessed panel. */
export function cross(b: G, x0: number, x1: number, y0: number, y1: number, z: number, s: Surface, back: Surface, w = 0.2) {
  front(b, back, x0, x1, y0, y1, z);
  if (b.lod === 2) return;
  bar(b, s, [x0 + w / 2, y0 + w / 2], [x1 - w / 2, y1 - w / 2], w, z, 0.1);
  bar(b, s, [x0 + w / 2, y1 - w / 2], [x1 - w / 2, y0 + w / 2], w, z, 0.12);
}

/** Window in a deep architrave. */
export function win(b: G, x: number, y: number, w: number, h: number, z = 0, nx = 2, ny = 3, o: { s?: Surface; t?: Surface; pediment?: boolean; sill?: boolean; id?: number } = {}) {
  const s = o.s ?? M.glass, t = o.t ?? M.trim, x0 = x - w / 2, x1 = x + w / 2;
  pane(b, s, x0, x1, y, y + h, z + 0.04, nx, ny, o.id);
  if (b.lod > 1) return;
  if (b.lod === 1) { if (o.sill !== false) front(b, t, x0 - 0.2, x1 + 0.2, y - 0.25, y, z + 0.32); return; }
  const e = 0.2, d = 0.32;
  blk(b, t, x0 - e, x0, y, y + h, z, z + d, ''); blk(b, t, x1, x1 + e, y, y + h, z, z + d, '');
  blk(b, t, x0 - e, x1 + e, y + h, y + h + e, z, z + d);
  if (o.sill !== false) {
    blk(b, t, x0 - e - 0.12, x1 + e + 0.12, y - 0.2, y, z, z + d + 0.14);
    if (w > 1) for (const c of [x0, x1]) blk(b, t, c - 0.12, c + 0.12, y - 0.55, y - 0.2, z, z + 0.25, 'b');
  }
  if (o.pediment) pediment(b, t, x, y + h + 0.35, w / 2 + 0.5, z, 0.5);
}
/** Triangular pediment on a projecting cornice. */
export function pediment(b: G, t: Surface, x: number, y: number, a: number, z: number, d: number, rise = a * 0.42) {
  blk(b, t, x - a, x + a, y, y + 0.22, z, z + d + 0.1);
  const y1 = y + 0.22, A: Vec3 = [x - a, y1, z + d], B: Vec3 = [x + a, y1, z + d], C: Vec3 = [x, y1 + rise, z + d];
  b.poly(t, [A, B, C]);
  b.quad(t, [A[0], y1, z], A, C, [x, C[1], z]); b.quad(t, B, [B[0], y1, z], [x, C[1], z], C);
  if (!b.near) return;
  for (const P of [A, B]) b.beam(t, [P[0], y1 + 0.05, z + d], [x, C[1] + 0.05, z + d], 0.3, 0.2);
  for (const k of [-1, 1]) blk(b, t, x + k * (a - 0.25) - 0.13, x + k * (a - 0.25) + 0.13, y - 0.6, y, z, z + d * 0.8, 'b');
}
export const on = (b: G, f: Fr, fn: () => void) => b.at(f.o[0], 0, f.o[1], f.rot, fn);

/** Sweep a moulding profile [offset, y] (bottom → top) around a closed ring. */
export function mould(b: G, s: Surface, ring: Ring, prof: readonly Vec2[], cap: boolean | Surface = false, base: boolean | Surface = false) {
  if (b.lod === 2 && prof.length > 2) prof = [prof[0], [Math.max(...prof.map((p) => p[0])) * 0.8, prof[prof.length - 1][1]]];
  b.loft(s, prof.map(([o, y]) => lift(offsetRing(ring, o), y)), { smooth: 0, smoothAlong: false, capEnd: cap, capStart: base });
}
/** Flat strip between two points on the wall plane, e.g. an X brace. */
export function strip(b: G, s: Surface, a: Vec2, c: Vec2, w: number, z: number) {
  const dx = c[0] - a[0], dy = c[1] - a[1], l = Math.hypot(dx, dy), nx = (-dy / l) * w / 2, ny = (dx / l) * w / 2;
  b.quad(s, [a[0] - nx, a[1] - ny, z], [c[0] - nx, c[1] - ny, z], [c[0] + nx, c[1] + ny, z], [a[0] + nx, a[1] + ny, z]);
}
/** Quad oriented so that its normal roughly agrees with `hint`. */
export function oquad(b: G, s: Surface, p: Vec3[], hint: Vec3, uv?: readonly [number, number, number, number]) {
  const [A, B, C, D] = p;
  const e = [C[0] - A[0], C[1] - A[1], C[2] - A[2]], f = [D[0] - B[0], D[1] - B[1], D[2] - B[2]];
  const n = [e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]];
  if (n[0] * hint[0] + n[1] * hint[1] + n[2] * hint[2] >= 0) b.quad(s, A, B, C, D, uv); else b.quad(s, B, A, D, C, uv);
}
export function otri(b: G, s: Surface, A: Vec3, B: Vec3, C: Vec3, hint: Vec3) {
  const e = [B[0] - A[0], B[1] - A[1], B[2] - A[2]], f = [C[0] - A[0], C[1] - A[1], C[2] - A[2]];
  const n = [e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]];
  b.poly(s, n[0] * hint[0] + n[1] * hint[1] + n[2] * hint[2] >= 0 ? [A, B, C] : [B, A, C]);
}
export const P3 = (p: Vec2, y: number): Vec3 => [p[0], y, p[1]];

/** Hipped roof over a rectangle in the current frame. */
export function hip(b: G, x0: number, x1: number, z0: number, z1: number, y: number, h: number, s: Surface = M.roof, inset = Math.min((x1 - x0) / 2, (z1 - z0) / 2) * 0.95) {
  const i = inset, t = y + h;
  const A: Vec3 = [x0, y, z1], B: Vec3 = [x1, y, z1], C: Vec3 = [x1, y, z0], D: Vec3 = [x0, y, z0];
  const P: Vec3 = [x0 + i, t, z1 - i], Q: Vec3 = [x1 - i, t, z1 - i], R: Vec3 = [x1 - i, t, z0 + i], T: Vec3 = [x0 + i, t, z0 + i];
  b.quad(s, A, B, Q, P); b.quad(s, B, C, R, Q); b.quad(s, C, D, T, R); b.quad(s, D, A, P, T);
  horiz(b, s, P[0], Q[0], T[2], P[2], t);
}
