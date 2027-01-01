// Shared helpers: atlas materials, tiled photo quads, plan frames and beams.
import { at, frameOn } from '../../api';
import type { HeroAtlas, HeroFrame, HeroMesh, HeroRect, HeroSurface } from '../../api';
import type { PhotoGlaze } from '../../photoglaze-api';
import type { Hex, Vec2, Vec3 } from '../../../core/types';
import { orient, triangulate } from '../../../core/geom';
import { REGIONS } from './regions';

export const ATLAS: HeroAtlas = { albedo: 'b-r1/as_albedo.png', regions: REGIONS, fallback: '#5c626c', maxSize: 2048 };

/** Tuning shared by the whole cluster. */
export const TUNE = {
  /** Gain at which the atlas shows its painted dusk colours. */
  glow: 0.25,
  /** Per-building trim. */
  sky: 1.2,
  cs: 1.1,
  /** 'clad' follows the October photographs, 'grid' the later Anson Road face. */
  look: 'grid' as 'clad' | 'grid',
};

// The light-box mode needs one glazing style in use on every LOD.
export const GLAZING: PhotoGlaze = {
  lightBox: 0.3,
  lightBoxPeak: 0.7,
  styles: { keep: { retire: 5000 } },
};

export interface K { m: HeroMesh; lod: number; g: number }

export const hash = (a: number, b: number, c = 0) => { const x = Math.sin(a * 127.1 + b * 311.7 + c * 74.7) * 43758.5453; return x - Math.floor(x); };
export const q2 = (v: number) => Math.round(v * 200) / 200;

/** Photo surface shown in its painted dusk colours; UVs come from `tex`. */
export const lit = (k = 1, glowColor: Hex = '#ffffff'): HeroSurface =>
  ({ mat: 'paint', atlas: { scan: 0 }, rough: 0.85, metal: 0, wear: 0, glow: q2(k * TUNE.glow), glowColor });
/** Flat colour from the atlas for modelled members built with quads and boxes. */
export const sw = (name: string, k = 1): HeroSurface =>
  ({ mat: 'paint', atlas: { region: name, scan: 0 }, rough: 0.85, metal: 0, wear: 0, glow: q2(k * TUNE.glow), glowColor: '#ffffff' });
/** Shade by facing: the dusk sky is brightest in the west. */
export const shade = (n: Vec2) => 0.62 + 0.62 * Math.max(0, n[0] * -0.93 + n[1] * 0.37) + 0.16 * Math.max(0, -n[1]);

/** Tile layout: cells across, cells up, metres per cell across and up. */
export const TILES: Record<string, [number, number, number, number]> = {
  conc: [1, 1, 16, 16], beige: [1, 1, 4, 8], net: [1, 1, 14, 14], netband: [1, 1, 14, 4.5],
  frame: [3, 3, 8, 4.4], frameL: [3, 3, 8, 4.4], netframe: [3, 3, 8, 4.4], netframeL: [3, 3, 8, 4.4], bay: [3, 3, 8, 4.4],
  cw: [6, 4, 3, 4.4], cw2: [6, 4, 3, 4.4], cw3: [6, 4, 3, 4.4],
  site: [1, 1, 48, 12], hoard: [1, 1, 30, 7], screen: [1, 1, 18, 11], stone: [1, 1, 6, 12],
  csLow: [52, 19, 1.5, 4.8], csUp: [52, 8, 1.5, 4.8], csEnd: [22, 10, 1.5, 4.8], csBand: [52, 3, 1.5, 4.2],
  terrace: [1, 1, 52, 13], soffit: [1, 1, 24, 6], lobbyT: [1, 1, 36, 6], pav: [10, 1, 3.3, 14],
  ip: [4, 6, 7, 3.7], sl: [5, 6, 4.6, 4.1], pod: [3, 3, 8, 4.5],
};

export type UV = [number, number, number, number];
const FULL: UV = [0, 0, 1, 1];

/** Quad with explicit UVs inside a tile. */
export function texQuad(m: HeroMesh, tile: string, p: [Vec3, Vec3, Vec3, Vec3], uv: UV = FULL, n?: Vec3, split = 0) {
  const R: HeroRect = REGIONS[tile];
  const U = (u: number) => R[0] + (R[2] - R[0]) * u, V = (v: number) => R[1] + (R[3] - R[1]) * v;
  const e1: Vec3 = [p[1][0] - p[0][0], p[1][1] - p[0][1], p[1][2] - p[0][2]], e2: Vec3 = [p[3][0] - p[0][0], p[3][1] - p[0][1], p[3][2] - p[0][2]];
  const w = Math.hypot(...e1), h = Math.hypot(...e2);
  if (w < 1e-4 || h < 1e-4) return;
  let N = n;
  if (!N) { const c: Vec3 = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]], l = Math.hypot(...c) || 1; N = [c[0] / l, c[1] / l, c[2] / l]; }
  const nu = split ? Math.max(1, Math.round(w / split)) : 1, nv = split ? Math.max(1, Math.round(h / split)) : 1;
  const pos: Vec3[] = [], nrm: Vec3[] = [], tuv: Vec2[] = [], idx: number[] = [];
  for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
    const s = i / nu, t = j / nv;
    pos.push([0, 1, 2].map((k) => (p[0][k] * (1 - s) + p[1][k] * s) * (1 - t) + (p[3][k] * (1 - s) + p[2][k] * s) * t) as Vec3);
    nrm.push(N); tuv.push([U(uv[0] + (uv[2] - uv[0]) * s), V(uv[1] + (uv[3] - uv[1]) * t)]);
    if (i < nu && j < nv) { const a = j * (nu + 1) + i; idx.push(a, a + 1, a + nu + 2, a, a + nu + 2, a + nu + 1); }
  }
  m.raw(pos, nrm, tuv, idx);
}

export function tex(m: HeroMesh, tile: string, f: HeroFrame, s0: number, h0: number, s1: number, h1: number, d = 0, uv: UV = FULL, split = 0) {
  texQuad(m, tile, [at(f, s0, h0, d), at(f, s1, h0, d), at(f, s1, h1, d), at(f, s0, h1, d)], uv, [f.n[0], 0, f.n[1]], split);
}

/** Fills a rectangle with whole cells of a tile, starting at a cell offset. */
export function cells(m: HeroMesh, tile: string, f: HeroFrame, s0: number, h0: number, s1: number, h1: number, d = 0, nx = 0, ny = 0, ox = 0, oy = 0, split = 0) {
  const [cx, cy, cw, ch] = TILES[tile];
  nx = nx || Math.max(1, Math.round((s1 - s0) / cw)); ny = ny || Math.max(1, Math.round((h1 - h0) / ch));
  const w = (s1 - s0) / nx, h = (h1 - h0) / ny;
  for (let j = 0; j < ny;) {
    const v = (j + oy) % cy, nv = Math.min(cy - v, ny - j);
    for (let i = 0; i < nx;) {
      const u = (i + ox) % cx, nu = Math.min(cx - u, nx - i);
      tex(m, tile, f, s0 + i * w, h0 + j * h, s0 + (i + nu) * w, h0 + (j + nv) * h, d, [u / cx, v / cy, (u + nu) / cx, (v + nv) / cy], split);
      i += nu;
    }
    j += nv;
  }
}

/** Repeats an unstructured tile at roughly its real size. */
export function tile(m: HeroMesh, t: string, f: HeroFrame, s0: number, h0: number, s1: number, h1: number, d = 0, split = 0) {
  const [, , cw, ch] = TILES[t];
  const nx = Math.max(1, Math.ceil((s1 - s0) / cw - 0.15)), ny = Math.max(1, Math.ceil((h1 - h0) / ch - 0.15));
  const w = (s1 - s0) / nx, h = (h1 - h0) / ny, fu = Math.min(1, w / cw), fv = Math.min(1, h / ch);
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const flip = (i + j) % 2 === 1 && t !== 'site' && t !== 'terrace' && t !== 'lobbyT';
    tex(m, t, f, s0 + i * w, h0 + j * h, s0 + (i + 1) * w, h0 + (j + 1) * h, d, flip ? [fu, 0, 0, fv] : [0, 0, fu, fv], split);
  }
}

/** Box whose outer faces carry a photo tile. */
export function texBox(m: HeroMesh, t: string, f: HeroFrame, s0: number, h0: number, d0: number, s1: number, h1: number, d1: number, sides = 13, k = 0) {
  const [, , cw, ch] = TILES[t];
  const fu = Math.min(1, (s1 - s0) / cw), fv = Math.min(1, (h1 - h0) / ch), fd = Math.min(1, (d1 - d0) / cw);
  const o = hash(s0, h0) * (1 - fu), P = (s: number, h: number, d: number) => at(f, s, h, d);
  if (k) m.use(lit(k * shade(f.n)));
  if (sides & 1) texQuad(m, t, [P(s0, h0, d1), P(s1, h0, d1), P(s1, h1, d1), P(s0, h1, d1)], [o, 0, o + fu, fv]);
  if (k && sides & 4) m.use(lit(k * 0.8 * shade([-f.t[0], -f.t[1]])));
  if (sides & 4) texQuad(m, t, [P(s0, h0, d0), P(s0, h0, d1), P(s0, h1, d1), P(s0, h1, d0)], [0, 0, fd, fv]);
  if (k && sides & 8) m.use(lit(k * 0.8 * shade(f.t)));
  if (sides & 8) texQuad(m, t, [P(s1, h0, d1), P(s1, h0, d0), P(s1, h1, d0), P(s1, h1, d1)], [0, 0, fd, fv]);
  if (k && sides & 16) m.use(lit(k * 1.2));
  if (sides & 16) texQuad(m, t, [P(s0, h1, d1), P(s1, h1, d1), P(s1, h1, d0), P(s0, h1, d0)], [o, 0, o + fu, fd]);
  if (k && sides & 32) m.use(lit(k * 0.5));
  if (sides & 32) texQuad(m, t, [P(s0, h0, d0), P(s1, h0, d0), P(s1, h0, d1), P(s0, h0, d1)], [o, 0, o + fu, fd]);
}

/** Box in a flat swatch colour, each face shaded by its facing. */
export function sbox(m: HeroMesh, name: string, f: HeroFrame, s0: number, h0: number, d0: number, s1: number, h1: number, d1: number, sides = 13, k = 1) {
  const B = (bit: number, g: number) => { if (sides & bit) m.use(sw(name, k * g)).box(f, s0, h0, d0, s1, h1, d1, bit); };
  B(1, shade(f.n)); B(2, shade([-f.n[0], -f.n[1]])); B(4, 0.85 * shade([-f.t[0], -f.t[1]])); B(8, 0.85 * shade(f.t)); B(16, 1.2); B(32, 0.55);
}

/** Prism in a flat swatch colour. */
export function sprism(m: HeroMesh, name: string, r: Vec2[], y0: number, y1: number, k = 1, top = true) {
  const o = orient(r);
  o.forEach((a, i) => { const f = frameOn(a, o[(i + 1) % o.length]); m.use(sw(name, k * shade(f.n))).rect(f, 0, y0, f.len, y1); });
  if (top) scap(m, name, o, y1, false, k * 1.15);
}

/** Cap in a flat swatch colour. */
export function scap(m: HeroMesh, name: string, r: Vec2[], y: number, down = false, k = 1) {
  const t = triangulate(r), R = REGIONS[name], uv: Vec2 = [(R[0] + R[2]) / 2, (R[1] + R[3]) / 2], idx: number[] = [];
  for (let i = 0; i < t.idx.length; i += 3) idx.push(t.idx[i], t.idx[i + (down ? 2 : 1)], t.idx[i + (down ? 1 : 2)]);
  // a four-corner cap would be read as a quad; its UVs are already absolute
  m.use(lit(k)).raw(t.pts.map((q) => [q[0], y, q[1]] as Vec3), t.pts.map(() => [0, down ? -1 : 1, 0] as Vec3), t.pts.map(() => uv), idx);
}

/** A plan frame: u along the main axis, v to its right. */
export function plan(o: Vec2, dir: Vec2) {
  const l = Math.hypot(dir[0], dir[1]), U: Vec2 = [dir[0] / l, dir[1] / l], V: Vec2 = [-U[1], U[0]];
  const W = (u: number, v: number): Vec2 => [o[0] + U[0] * u + V[0] * v, o[1] + U[1] * u + V[1] * v];
  const ring = (u0: number, v0: number, u1: number, v1: number): Vec2[] => [W(u0, v0), W(u0, v1), W(u1, v1), W(u1, v0)];
  /** Faces of a rectangle: [facing -v, facing -u, facing +v, facing +u]. */
  const faces = (u0: number, v0: number, u1: number, v1: number): HeroFrame[] =>
    [frameOn(W(u1, v0), W(u0, v0)), frameOn(W(u0, v0), W(u0, v1)), frameOn(W(u0, v1), W(u1, v1)), frameOn(W(u1, v1), W(u1, v0))];
  return { W, ring, faces, U, V };
}

const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a: Vec3): Vec3 => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

/** Square beam between two points. */
export function beam(m: HeroMesh, a: Vec3, b: Vec3, r: number, r1 = r, sides = 4) {
  const t = unit(sub(b, a)), x = unit(cross(t, Math.abs(t[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0])), y = cross(t, x);
  const c = (p: Vec3, k: number, s: number): Vec3 => {
    const ang = (k / sides) * Math.PI * 2 + Math.PI / 4, cx = Math.cos(ang) * s * 1.41, cy = Math.sin(ang) * s * 1.41;
    return [p[0] + x[0] * cx + y[0] * cy, p[1] + x[1] * cx + y[1] * cy, p[2] + x[2] * cx + y[2] * cy];
  };
  for (let k = 0; k < sides; k++) m.quad(c(a, k, r), c(a, k + 1, r), c(b, k + 1, r1), c(b, k, r1));
}
