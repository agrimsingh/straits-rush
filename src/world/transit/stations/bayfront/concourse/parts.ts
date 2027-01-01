/** Construction helpers shared by the concourse additions. */
import type { UV } from '../../../kit/atlas';
import { M, type Build } from '../../../kit/build';
import { bevelBox } from '../../../kit/bevel';
import { P, type MeshBuf, type Surf, type V3 } from '../../../kit/mesh';
import { PI, S, xf } from '../common';
import { gfx } from './finish';

export const lamp = (c = 0xfff4e6, e = 3): Surf => ({ c, p: P.glow, e });
export const shade = (f: Surf, ao: number): Surf => ({ ...f, ao: (f.ao ?? 1) * ao });

/** Quad facing `n` whatever its winding. */
export function face(o: MeshBuf, f: Surf, a: V3, b: V3, c: V3, d: V3, n: V3, uv?: UV, tess = 0) {
  const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [d[0] - a[0], d[1] - a[1], d[2] - a[2]];
  const s = (u[1] * v[2] - u[2] * v[1]) * n[0] + (u[2] * v[0] - u[0] * v[2]) * n[1] + (u[0] * v[1] - u[1] * v[0]) * n[2];
  if (s >= 0) o.quad(f, a, b, c, d, uv, tess); else o.quad(f, b, a, d, c, uv && [uv[2], uv[1], uv[0], uv[3]], tess);
}

/** Multiplies the occlusion of the vertices emitted since `from`. `fn` gets station coordinates. */
export function occlude(o: MeshBuf, from: number, fn: (x: number, y: number, z: number, ny: number) => number) {
  const V = o.pos.data, N = o.nrm.data, K = o.col.data;
  for (let i = from; i < o.count; i++) K[i * 4 + 3] = Math.round(K[i * 4 + 3] * Math.max(0, Math.min(1, fn(V[i * 3], V[i * 3 + 1], V[i * 3 + 2], N[i * 3 + 1]))));
}

/** Sample positions across a span, denser near both ends where occlusion changes fastest. */
function cuts(len: number, edge: number, step: number): number[] {
  if (len <= edge * 2.2) return len > edge ? [0, 0.5, 1] : [0, 1];
  const inner = len - edge * 2, n = Math.max(1, Math.ceil(inner / step)), out = [0, (edge * 0.4) / len];
  for (let i = 0; i <= n; i++) out.push((edge + (inner * i) / n) / len);
  out.push(1 - (edge * 0.4) / len, 1);
  return out;
}

/**
 * Quad a-b-c-d (counter-clockwise) whose corners darken toward its edges. `k` is the occlusion reached at the
 * edges a-b (bottom), b-c (right), c-d (top) and d-a (left); 1 leaves an edge open.
 */
export function cavity(o: MeshBuf, f: Surf, a: V3, b: V3, c: V3, d: V3, k: [number, number, number, number] = [0.5, 0.5, 0.5, 0.5], edge = 0.4, step = 1.2) {
  const u: V3 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v: V3 = [d[0] - a[0], d[1] - a[1], d[2] - a[2]];
  const lu = Math.hypot(...u), lv = Math.hypot(...v);
  if (lu < 1e-5 || lv < 1e-5) return;
  let nx = u[1] * v[2] - u[2] * v[1], ny = u[2] * v[0] - u[0] * v[2], nz = u[0] * v[1] - u[1] * v[0];
  const l = Math.hypot(nx, ny, nz); nx /= l; ny /= l; nz /= l;
  const U = cuts(lu, edge, step), W = cuts(lv, edge, step), base = o.count;
  const fall = (dist: number, m: number) => 1 - (1 - m) * Math.exp((-dist * 2.5) / edge);
  for (let j = 0; j < W.length; j++) for (let i = 0; i < U.length; i++) {
    const s = U[i], t = W[j];
    const ao = fall(t * lv, k[0]) * fall((1 - s) * lu, k[1]) * fall((1 - t) * lv, k[2]) * fall(s * lu, k[3]);
    const p = [0, 1, 2].map((q) => (a[q] + u[q] * s) * (1 - t) + (d[q] + (c[q] - d[q]) * s) * t);
    o.vert(shade(f, ao), p[0], p[1], p[2], nx, ny, nz, s * lu, t * lv);
  }
  const n = U.length;
  for (let j = 0; j < W.length - 1; j++) for (let i = 0; i < n - 1; i++) { const q = base + j * n + i; o.tri(q, q + 1, q + n + 1); o.tri(q, q + n + 1, q + n); }
}

/** Inside of a box opening toward +z at `z1`, with occluded corners. `skip` drops 'y' (floor) or 'Y' (ceiling). */
export function niche(o: MeshBuf, x0: number, y0: number, x1: number, y1: number, z0: number, z1: number, back: Surf, side: Surf = back, top: Surf = side, bottom: Surf = side, k = 0.5, skip = '') {
  const e = Math.min(0.45, Math.max(0.04, Math.min(x1 - x0, y1 - y0, (z1 - z0) * 1.5) * 0.3));
  const kb = skip.includes('y') ? 1 : k, kt = skip.includes('Y') ? 1 : k;
  cavity(o, back, [x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0], [kb, k, kt, k], e);
  cavity(o, side, [x0, y0, z1], [x0, y0, z0], [x0, y1, z0], [x0, y1, z1], [kb, k, kt, 1], e);
  cavity(o, side, [x1, y0, z0], [x1, y0, z1], [x1, y1, z1], [x1, y1, z0], [kb, 1, kt, k], e);
  if (!skip.includes('Y')) cavity(o, top, [x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1], [k, k, 1, k], e);
  if (!skip.includes('y')) cavity(o, bottom, [x0, y0, z1], [x1, y0, z1], [x1, y0, z0], [x0, y0, z0], [1, k, k, k], e);
}

export type Hole = [number, number, number, number];
/** Flat face at depth `z` looking toward +z, pierced by holes [x0, y0, x1, y1]. */
export function front(o: MeshBuf, f: Surf, x0: number, y0: number, x1: number, y1: number, z: number, holes: Hole[] = []) {
  const xs = [...new Set([x0, x1, ...holes.flatMap((h) => [h[0], h[2]])])].sort((a, b) => a - b);
  const ys = [...new Set([y0, y1, ...holes.flatMap((h) => [h[1], h[3]])])].sort((a, b) => a - b);
  for (let j = 0; j < ys.length - 1; j++) {
    let start = -1; const cy = (ys[j] + ys[j + 1]) / 2;
    for (let i = 0; i < xs.length; i++) {
      const cx = (xs[i] + (xs[i + 1] ?? 0)) / 2, on = i < xs.length - 1 && !holes.some((h) => cx > h[0] && cx < h[2] && cy > h[1] && cy < h[3]);
      if (on && start < 0) start = i;
      if (!on && start >= 0) { o.wall(f, xs[start], z, xs[i], z, ys[j], ys[j + 1]); start = -1; }
    }
  }
}
/** Slab from z0 to z1 whose front holds pockets. Each pocket is [x0, y0, x1, y1, depth]. */
export function pierced(o: MeshBuf, f: Surf, x0: number, y0: number, x1: number, y1: number, z0: number, z1: number, holes: [...Hole, number][], inner: Surf = M.black, skip = 'z') {
  o.box(f, x0, y0, z0, x1, y1, z1, skip + 'Z');
  front(o, f, x0, y0, x1, y1, z1, holes.map((h) => [h[0], h[1], h[2], h[3]]));
  for (const [a, b, c, d, k] of holes) niche(o, a, b, c, d, z1 - k, z1, shade(inner, 0.7), inner, inner, inner, 0.6);
}

/** A sub-frame on a wall: local +z points into the room. */
export class At {
  readonly T: (a: number, b: number) => [number, number];
  constructor(readonly B: Build, readonly x: number, readonly y: number, readonly z: number, readonly rot: number) { this.T = xf(x, z, rot); }
  /** Child frame at local (a, b), turned by `rot`. */
  child(a: number, b: number, rot = 0, h = 0) { const [x, z] = this.T(a, b); return new At(this.B, x, this.y + h, z, this.rot + rot); }
  draw(fn: (o: MeshBuf) => void) { this.B.sub(this.x, this.y, this.z, this.rot, fn); }
  coarse(fn: (o: MeshBuf) => void) { this.B.o.at(this.x, this.y, this.z, this.rot, () => fn(this.B.o)); }
  glass(fn: (g: MeshBuf) => void) { this.B.g.at(this.x, this.y, this.z, this.rot, () => fn(this.B.g)); }
  private box(xa: number, za: number, xb: number, zb: number, y0: number, y1: number) {
    const [ax, az] = this.T(xa, za), [bx, bz] = this.T(xb, zb);
    return [Math.min(ax, bx), this.y + y0, Math.min(az, bz), Math.max(ax, bx), this.y + y1, Math.max(az, bz)] as const;
  }
  /** Collision for a fitting, which also blocks light in the bake. `inset` keeps the occluder inside the fitting's skin. */
  solid(xa: number, za: number, xb: number, zb: number, h = 3, inset: number | null = 0.06) {
    this.B.walk.solid(...this.box(xa, za, xb, zb, 0, h));
    if (inset !== null) this.block(Math.min(xa, xb) + inset, -0.1, Math.min(za, zb) + inset, Math.max(xa, xb) - inset, h - inset, Math.max(za, zb) - inset);
  }
  /** Bake occluder only. */
  block(xa: number, y0: number, za: number, xb: number, y1: number, zb: number) { this.B.bakes.block(...this.box(xa, za, xb, zb, y0, y1)); }
  /** Occluders around the outside of a recess, so its corners darken and light from the hall enters only through the mouth. */
  enclose(x0: number, x1: number, d: number, h: number, y0 = 0, sides = 'xXzY', from = 0) {
    const t = 0.6, lo = y0 - 0.2;
    if (sides.includes('x')) this.block(x0 - t, lo, -d - t, x0, h + t, from);
    if (sides.includes('X')) this.block(x1, lo, -d - t, x1 + t, h + t, from);
    if (sides.includes('z')) this.block(x0, lo, -d - t, x1, h + t, -d);
    if (sides.includes('Y')) this.block(x0, h, -d, x1, h + t, from);
  }
  light(a: number, b: number, c: number, d: number, h: number, power: number, col: V3, range = 7, focus = 0.5) {
    const [x0, z0] = this.T(a, b), [x1, z1] = this.T(c, d);
    this.B.bakes.light(this.B.zone, [x0, this.y + h, z0], [x1, this.y + h, z1], power, col, range, focus);
  }
  /** Shell of a recess behind the opening, enclosed for the bake. `sides` picks the faces built. */
  shell(x0: number, x1: number, d: number, h: number, floor: Surf, wall: Surf, ceil: Surf, sides = 'yxXzY', from = 0) {
    this.coarse((o) => {
      if (sides.includes('y')) o.floor(floor, x0, -d, x1, from, 0);
      if (sides.includes('Y')) o.floor(ceil, x0, -d, x1, from, h, true);
      if (sides.includes('x')) o.wall(wall, x0, from, x0, -d, 0, h);
      if (sides.includes('X')) o.wall(wall, x1, -d, x1, from, 0, h);
      if (sides.includes('z')) o.wall(wall, x0, -d, x1, -d, 0, h);
    });
    this.enclose(x0, x1, d, h, 0, sides, from);
  }
}

/** Framed backlit panel standing off a wall at local depth `z`, its face set back inside the frame. */
export function lightbox(o: MeshBuf, uv: UV, x: number, y: number, z: number, w: number, h: number, e = 0.8, d = 0.1, frame: Surf = S.steel, f: Surf = gfx(e)) {
  const b = 0.045, x0 = x - w / 2, x1 = x + w / 2, y0 = y - h / 2, y1 = y + h / 2;
  bevelBox(o, frame, x0 - b, y0 - b, z, x1 + b, y1 + b, z + d * 0.7, 0.012, 'z');
  for (const [a, c, p, q] of [[x0 - b, y0 - b, x0, y1 + b], [x1, y0 - b, x1 + b, y1 + b], [x0, y0 - b, x1, y0], [x0, y1, x1, y1 + b]]) bevelBox(o, frame, a, c, z + d * 0.6, p, q, z + d, 0.008, 'z');
  o.panel(f, x, y, z + d * 0.7 + 0.004, w, h, 0, uv);
}

/** Hanging sign or screen; `y` is its lower edge. */
export function hangGfx(B: Build, uv: UV, x: number, y: number, z: number, w: number, h: number, rot: number, ceil: number, back: UV | null = null, e = 1.2, backF?: Surf) {
  B.sub(x, y + h / 2, z, rot, (o) => {
    bevelBox(o, { c: 0x2a2c30, r: 0.4, m: 0.4 }, -w / 2 - 0.03, -h / 2 - 0.03, -0.04, w / 2 + 0.03, h / 2 + 0.03, 0.04, 0.01, '');
    o.panel(gfx(e), 0, 0, 0.044, w, h, 0, uv);
    if (back) o.panel(backF ?? gfx(e), 0, 0, -0.044, w, h, PI, back); else o.panel(S.navy, 0, 0, -0.044, w, h, PI);
    if (ceil > y + h) for (const s of [-0.36, 0.36]) o.box(M.black, s * w - 0.012, h / 2, -0.012, s * w + 0.012, ceil - y - h / 2, 0.012, 'yY');
  });
}
