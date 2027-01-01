// Geometry helpers for the river banks: shore polylines and a pen over the route's shared surface.
import { add, cross, mix, norm, Soup, sub, UP, type V } from '../../../../tracks/river-run/meshkit';
import { M } from '../../../../tracks/river-run/surface';
import type { Rect } from './rects';

export { add, cross, mix, norm, sub, UP, M, type V, type Rect };

export const WATER = 1, TOP = 3.95;
export const lift = (p: V, h: number): V => [p[0], p[1] + h, p[2]];
export const neg = (a: V): V => [-a[0], -a[1], -a[2]];
export const len = (a: V) => Math.hypot(a[0], a[1], a[2]);

export function rng(seed: number) {
  let s = (Math.floor(seed) * 2654435761) >>> 0 || 1;
  const f = () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; };
  return Object.assign(f, { r: (a: number, b: number) => a + (b - a) * f(), pick: <T>(l: readonly T[]) => l[Math.floor(f() * l.length) % l.length], i: (n: number) => Math.floor(f() * n) % n });
}
export type Rng = ReturnType<typeof rng>;

/** Shore station. (nx, nz) points inland. kind 0 wall, 1 lowered walk, 2 steps. */
export interface Stn { x: number; z: number; nx: number; nz: number; s: number; kind: number; d: number; gap: boolean; out: number; free: number; /** Offset of the first tall structure inland. */ front: number }

export class Bank {
  st: Stn[];
  len: number;
  constructor(rows: number[][], readonly stairs: number[][]) {
    let s = 0;
    this.st = rows.map((r, i) => {
      if (i) s += Math.hypot(r[0] - rows[i - 1][0], r[1] - rows[i - 1][1]);
      return { x: r[0], z: r[1], nx: r[2], nz: r[3], s, kind: r[4], d: r[5], gap: !!r[6], out: r[7], free: r[8], front: r[9] };
    });
    this.len = s;
  }
  idx(s: number) {
    let lo = 0, hi = this.st.length - 2;
    while (lo < hi) { const m = (lo + hi + 1) >> 1; if (this.st[m].s <= s) lo = m; else hi = m - 1; }
    return lo;
  }
  at(s: number): Stn {
    const i = this.idx(s), a = this.st[i], b = this.st[i + 1], t = Math.max(0, Math.min(1, (s - a.s) / (b.s - a.s || 1)));
    const L = (p: number, q: number) => p + (q - p) * t;
    const same = a.kind === b.kind;
    return { x: L(a.x, b.x), z: L(a.z, b.z), nx: L(a.nx, b.nx), nz: L(a.nz, b.nz), s, kind: same ? a.kind : 0, d: same ? a.d : 0, gap: a.gap || b.gap, out: Math.min(a.out, b.out), free: Math.min(a.free, b.free), front: Math.min(a.front, b.front) };
  }
  /** Point `d` metres inland of the shore at `s`. */
  p(s: number, d: number, y: number): V { const o = this.at(s); return [o.x + o.nx * d, y, o.z + o.nz * d]; }
  /** Unit vector toward the water. */
  n(s: number): V { const o = this.at(s); return norm([-o.nx, 0, -o.nz]); }
  find(x: number, z: number) {
    let best = Infinity, at = 0;
    for (let i = 0; i + 1 < this.st.length; i++) {
      const a = this.st[i], b = this.st[i + 1], ex = b.x - a.x, ez = b.z - a.z, l2 = ex * ex + ez * ez || 1;
      const t = Math.max(0, Math.min(1, ((x - a.x) * ex + (z - a.z) * ez) / l2)), d = Math.hypot(x - a.x - ex * t, z - a.z - ez * t);
      if (d < best) { best = d; at = a.s + (b.s - a.s) * t; }
    }
    return at;
  }
  /** Stations from s0 to s1, split so no piece crosses a multiple of `tile` or exceeds `max`. */
  cuts(s0: number, s1: number, tile = 1e9, max = 1e9): number[] {
    const c = [s0];
    for (let i = this.idx(s0) + 1; i < this.st.length && this.st[i].s < s1 - 0.05; i++) if (this.st[i].s > s0 + 0.05) c.push(this.st[i].s);
    c.push(s1);
    const out = [s0];
    for (let i = 1; i < c.length; i++) {
      let a = c[i - 1]; const b = c[i];
      for (;;) {
        const next = Math.min(b, (Math.floor(a / tile + 1e-6) + 1) * tile, a + max);
        if (next >= b - 1e-4) break;
        out.push(next); a = next;
      }
      out.push(b);
    }
    return out;
  }
  /** Rigid frame on the shore: x runs to the right seen from the water, z points inland. */
  frame(s: number, d = 0, y = TOP): Fr {
    const o = this.at(s), z = norm([o.nx, 0, o.nz]);
    return new Fr([o.x + o.nx * d, y, o.z + o.nz * d], z);
  }
}

/** Local frame: +z inland, +x to the viewer's right when looking inland from the water. */
export class Fr {
  x: V; out: V;
  constructor(readonly o: V, readonly z: V) { this.x = [-z[2], 0, z[0]]; this.out = neg(z); }
  p(x: number, y: number, z: number): V { return [this.o[0] + this.x[0] * x + this.z[0] * z, this.o[1] + y, this.o[2] + this.x[2] * x + this.z[2] * z]; }
  sub(x: number, y: number, z: number, turn = 0) {
    const c = Math.cos(turn), s = Math.sin(turn);
    return new Fr(this.p(x, y, z), [this.z[0] * c + this.x[0] * s, 0, this.z[2] * c + this.x[2] * s]);
  }
  get heading() { return Math.atan2(-this.out[0], -this.out[2]); }
}

export const sub4 = (t: Rect, u0: number, v0: number, u1: number, v1: number): Rect => [t[0] + (t[2] - t[0]) * u0, t[1] + (t[3] - t[1]) * v0, t[0] + (t[2] - t[0]) * u1, t[1] + (t[3] - t[1]) * v1];

/** A tileable strip of the atlas covering `w` by `h` metres. */
export interface Strip { t: Rect; w: number; h: number }

export class Pen {
  g = new Soup().surf(M.plain);
  /** Lifts the shading normal of upright bands so masonry in shade keeps its form. */
  lift = 0;
  constructor(readonly fine: boolean) {}
  use(id: number, col: number, rough = 0.8, k = 1, metal = 0) { this.g.surf(id, rough, metal); this.g.paint(col, k); return this; }
  ink(col = 0xffffff, k = 1, rough = 0.85, glow = 0, fill = 0) { this.g.surf(M.card, rough, fill, glow); this.g.paint(col, k); return this; }
  get tris() { return this.g.tris; }

  /** Quad a b c d (a, b at the bottom). */
  q(a: V, b: V, c: V, d: V, out: V, k0 = 1, k1 = k0, t?: Rect, n?: V) {
    this.g.face([a, b, c, d], out, [k0, k0, k1, k1], t && [[t[0], t[1]], [t[2], t[1]], [t[2], t[3]], [t[0], t[3]]], n && [n, n, n, n]);
  }
  /** Upright card from a to b (left to right seen from the front). */
  card(a: V, b: V, h: number, t: Rect, k0 = 1, k1 = k0, both = false, n?: V) {
    const out = norm(cross(sub(b, a), UP));
    this.q(a, b, lift(b, h), lift(a, h), out, k0, k1, t, n);
    if (both) this.q(b, a, lift(a, h), lift(b, h), neg(out), k0, k1, t, n);
  }
  /** Box in a frame without its underside. `skip` drops faces: 1 front, 2 back, 4 left, 8 right, 16 top, 32 adds bottom. */
  box(f: Fr, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, k0 = 1, k1 = k0, skip = 0) {
    const P = (x: number, y: number, z: number) => f.p(x, y, z);
    if (!(skip & 1)) this.q(P(x0, y0, z0), P(x1, y0, z0), P(x1, y1, z0), P(x0, y1, z0), f.out, k0, k1);
    if (!(skip & 2)) this.q(P(x1, y0, z1), P(x0, y0, z1), P(x0, y1, z1), P(x1, y1, z1), f.z, k0, k1);
    if (!(skip & 4)) this.q(P(x0, y0, z1), P(x0, y0, z0), P(x0, y1, z0), P(x0, y1, z1), neg(f.x), k0, k1);
    if (!(skip & 8)) this.q(P(x1, y0, z0), P(x1, y0, z1), P(x1, y1, z1), P(x1, y1, z0), f.x, k0, k1);
    if (!(skip & 16)) this.q(P(x0, y1, z0), P(x1, y1, z0), P(x1, y1, z1), P(x0, y1, z1), UP, k1);
    if (skip & 32) this.q(P(x0, y0, z1), P(x1, y0, z1), P(x1, y0, z0), P(x0, y0, z0), [0, -1, 0], k0 * 0.7);
  }
  /** Centred post. */
  post(f: Fr, x: number, z: number, y0: number, y1: number, w: number, k0 = 1, k1 = k0) { this.box(f, x - w / 2, y0, z - w / 2, x + w / 2, y1, z + w / 2, k0, k1, 16); }
  /** Thin bar between two points: three or four sides. */
  bar(a: V, b: V, w: number, h = w) {
    const d = norm(sub(b, a)), s = norm(cross(d, Math.abs(d[1]) > 0.95 ? [1, 0, 0] : UP)), u = cross(s, d);
    const c = (p: V, i: number, j: number) => add(add(p, s, i * w / 2), u, j * h / 2);
    const R: [number, number][] = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
    for (let i = 0; i < 4; i++) {
      const [i0, j0] = R[i], [i1, j1] = R[(i + 1) % 4];
      const o = add(add([0, 0, 0], s, i0 + i1), u, j0 + j1);
      this.q(c(a, i0, j0), c(b, i0, j0), c(b, i1, j1), c(a, i1, j1), o);
    }
  }
  /** Flat ribbon seen from both sides, cheaper than a bar. */
  ribbon(a: V, b: V, h: number) {
    const o = norm(cross(sub(b, a), UP));
    this.q(a, b, lift(b, h), lift(a, h), o); this.q(b, a, lift(a, h), lift(b, h), neg(o));
  }

  /** Vertical textured face between two bottom points, mapped from a strip at `u` metres along and `v` metres up. */
  wall(a: V, b: V, h: number, S: Strip, u: number, v: number, k0 = 1, k1 = k0) {
    const L = Math.hypot(b[0] - a[0], b[2] - a[2]);
    if (L < 0.01 || h < 0.01) return;
    const out = norm(cross(sub(b, a), UP));
    let x = 0;
    while (x < L - 1e-3) {
      const uu = (((u + x) % S.w) + S.w) % S.w, e = Math.min(L - x, S.w - uu) || 0.01;
      const p = mix(a, b, x / L), q = mix(a, b, (x + e) / L);
      let y = 0;
      while (y < h - 1e-3) {
        const vv = (((v + y) % S.h) + S.h) % S.h, f = Math.min(h - y, S.h - vv) || 0.01;
        this.q(lift(p, y), lift(q, y), lift(q, y + f), lift(p, y + f), out, k0 + (k1 - k0) * (y / h), k0 + (k1 - k0) * ((y + f) / h), sub4(S.t, uu / S.w, vv / S.h, (uu + e) / S.w, (vv + f) / S.h), this.lift ? norm([out[0], this.lift, out[2]]) : undefined);
        y += f;
      }
      x += e;
    }
  }
  /** Textured block in a frame; v is measured from `base` so courses line up. */
  block(f: Fr, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, S: Strip, u = 0, k0 = 1, k1 = k0, skip = 2, base = 0) {
    const P = (x: number, z: number) => f.p(x, y0, z), h = y1 - y0, v = y0 - base;
    if (!(skip & 1)) this.wall(P(x0, z0), P(x1, z0), h, S, u + x0, v, k0, k1);
    if (!(skip & 2)) this.wall(P(x1, z1), P(x0, z1), h, S, u - x1, v, k0, k1);
    if (!(skip & 4)) this.wall(P(x0, z1), P(x0, z0), h, S, u - z1, v, k0, k1);
    if (!(skip & 8)) this.wall(P(x1, z0), P(x1, z1), h, S, u + z0, v, k0, k1);
  }

  /** Band along the shore between two profile points [d, y]. Faces the water or the sky. */
  band(B: Bank, s0: number, s1: number, a: [number, number], b: [number, number], S?: Strip, v0 = 0, k0 = 1, k1 = k0, uo = 0, v1?: number) {
    const c = B.cuts(s0, s1, S ? S.w : 1e9);
    const dd = b[0] - a[0], dy = b[1] - a[1];
    for (let i = 0; i + 1 < c.length; i++) {
      const p = c[i], q = c[i + 1], n = B.n((p + q) / 2);
      const out: V = norm([n[0] * dy, dd, n[2] * dy]);
      let t: Rect | undefined;
      if (S) {
        const tile = Math.floor(((p + q) / 2) / S.w) * S.w;
        let u0 = (p - tile) / S.w, u1 = (q - tile) / S.w;
        if (uo) { const sh = Math.floor(uo) % 2; if (sh) [u0, u1] = [1 - u0, 1 - u1]; }
        t = sub4(S.t, u0, v0 / S.h, u1, Math.min(1, (v1 ?? v0 + Math.hypot(dd, dy)) / S.h));
      }
      this.q(B.p(p, a[0], a[1]), B.p(q, a[0], a[1]), B.p(q, b[0], b[1]), B.p(p, b[0], b[1]), out, k0, k1, t, this.lift && dy > 0 ? norm([out[0], out[1] + this.lift, out[2]]) : undefined);
    }
  }
  /** Band whose profile changes along the shore. `at` gives the two profile points at `s`. */
  sweep(B: Bank, cuts: number[], at: (s: number) => [[number, number], [number, number]], S?: Strip, v0 = 0, k0 = 1, k1 = k0, uo = 0, v1?: number) {
    for (let i = 0; i + 1 < cuts.length; i++) {
      const p = cuts[i], q = cuts[i + 1], n = B.n((p + q) / 2), [a, b] = at(p), [c, d] = at(q);
      const dd = b[0] - a[0], dy = b[1] - a[1], out: V = norm([n[0] * dy, dd, n[2] * dy]);
      let t: Rect | undefined;
      if (S) {
        const tile = Math.floor(((p + q) / 2) / S.w) * S.w;
        let u0 = (p - tile) / S.w, u1 = (q - tile) / S.w;
        if (uo && Math.floor(uo) % 2) [u0, u1] = [1 - u0, 1 - u1];
        t = sub4(S.t, u0, v0 / S.h, u1, Math.min(1, (v1 ?? v0 + Math.hypot(dd, dy)) / S.h));
      }
      this.q(B.p(p, a[0], a[1]), B.p(q, c[0], c[1]), B.p(q, d[0], d[1]), B.p(p, b[0], b[1]), out, k0, k1, t, this.lift && dy > 0 ? norm([out[0], out[1] + this.lift, out[2]]) : undefined);
    }
  }
  /** Horizontal textured face in a frame, tiled from a strip. */
  floor(f: Fr, x0: number, z0: number, x1: number, z1: number, y: number, S: Strip, k0 = 1, k1 = k0) {
    for (let x = x0; x < x1 - 1e-3; x += S.w) for (let z = z0; z < z1 - 1e-3; z += S.h) {
      const a = Math.min(S.w, x1 - x), b = Math.min(S.h, z1 - z), ka = k0 + (k1 - k0) * ((z - z0) / (z1 - z0)), kb = k0 + (k1 - k0) * ((z + b - z0) / (z1 - z0));
      this.q(f.p(x, y, z), f.p(x + a, y, z), f.p(x + a, y, z + b), f.p(x, y, z + b), UP, ka, kb, sub4(S.t, 0, 0, a / S.w, b / S.h));
    }
  }
  /** Textured quad seen from both sides. */
  both(a: V, b: V, c: V, d: V, out: V, t: Rect, k0 = 1, k1 = k0, back = 0.6) {
    this.q(a, b, c, d, out, k0, k1, t); this.q(a, b, c, d, neg(out), k0 * back, k1 * back, t);
  }
  /** End cap across the shore at `s`, facing along `dir`. */
  cap(B: Bank, s: number, d0: number, d1: number, y0: number, y1: number, dir: number, S?: Strip, v0 = 0, k = 0.85) {
    const a = B.p(s - 0.5, 0, 0), b = B.p(s + 0.5, 0, 0), o: V = norm([(b[0] - a[0]) * dir, 0, (b[2] - a[2]) * dir]);
    const A = B.p(s, d0, y0), C = B.p(s, d1, y0);
    const t = S && sub4(S.t, 0.1, v0 / S.h, 0.1 + Math.min(0.85, Math.abs(d1 - d0) / S.w), Math.min(1, (v0 + y1 - y0) / S.h));
    this.q(A, C, [C[0], y1, C[2]], [A[0], y1, A[2]], o, k, k, t);
  }
}
