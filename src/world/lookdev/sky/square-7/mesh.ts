// Mesh builder. Heights are metres above ground; s runs right seen from outside and d outward.
import { orient, triangulate } from '../../../buildings/core/geom';

export type V2 = [number, number];
export type V3 = [number, number, number];
export type Q4 = [V3, V3, V3, V3];

export function lin(hex: string): V3 {
  const v = parseInt(hex.slice(1), 16);
  return [(v >> 16) & 255, (v >> 8) & 255, v & 255].map((c) => { c /= 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; }) as V3;
}
export const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const unit = (a: V3): V3 => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
export const scale = (a: V3, k: number): V3 => [a[0] * k, a[1] * k, a[2] * k];

export interface Frame { o: V2; t: V2; n: V2; len: number }
export function frame(a: V2, b: V2): Frame {
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1e-6, t: V2 = [(b[0] - a[0]) / len, (b[1] - a[1]) / len];
  return { o: a, t, n: [-t[1], t[0]], len };
}
export const at = (f: Frame, s: number, h: number, d = 0): V3 => [f.o[0] + f.t[0] * s + f.n[0] * d, h, f.o[1] + f.t[1] * s + f.n[1] * d];
export const xz = (v: V3): V2 => [v[0], v[2]];
export const slice = (f: Frame, s0: number, s1: number, d = 0): Frame => ({ o: xz(at(f, s0, 0, d)), t: f.t, n: f.n, len: s1 - s0 });
export const bearing = (f: Frame) => ((Math.atan2(f.n[0], -f.n[1]) * 180) / Math.PI + 360) % 360;
export function edges(ring: V2[]): Frame[] {
  const r = orient(ring) as V2[];
  return r.map((q, i) => frame(q, r[(i + 1) % r.length]));
}

export const F = 1, BK = 2, L = 4, R = 8, T = 16, B = 32, ALL = 61, SIDES = 13;

/** Light falling on a point, in display units. */
export type LightFn = (p: V3, n: V3) => V3;

export class Mesh {
  pos: number[] = []; nrm: number[] = []; uv: number[] = []; kind: number[] = []; col: number[] = []; lit: number[] = []; idx: number[] = [];
  private k = [0, 0, 0, 0]; private c: V3 = [0.5, 0.5, 0.5]; private ao = 1;
  private l: V3 | LightFn = [0, 0, 0];
  /** Zone whose gain applies: 0 mall, 1 east wing, 2 powerhouse. */
  zone = 0;
  constructor(readonly gy: number, readonly lod: number) {}
  get tris() { return this.idx.length / 3; }
  get near() { return this.lod === 0; }

  use(kind: number, c: string | V3, a = 0, b = 0, e = 0, ao = 1) {
    this.k = [kind, a, b, e]; this.c = typeof c === 'string' ? lin(c) : c; this.ao = ao; return this;
  }
  light(l: V3 | LightFn | number) { this.l = typeof l === 'number' ? [l, l, l] : l; return this; }

  private v(p: V3, n: V3, u: number, w: number, ao = 1) {
    const l = typeof this.l === 'function' ? this.l(p, n) : this.l;
    this.pos.push(p[0], p[1] + this.gy, p[2]); this.nrm.push(n[0], n[1], n[2]); this.uv.push(u, w);
    this.kind.push(this.k[0], this.k[1], this.k[2], this.k[3]); this.col.push(this.c[0], this.c[1], this.c[2], this.ao * ao);
    this.lit.push(l[0], l[1], l[2], this.zone);
    return this.pos.length / 3 - 1;
  }

  /** Quad wound counter-clockwise seen from outside. */
  quad(p: Q4, uv: [number, number, number, number] | null = null, ao0 = 1, ao1 = 1, ns?: V3[]) {
    const e = sub(p[1], p[0]), f = sub(p[3], p[0]), w = Math.hypot(...e), h = Math.hypot(...f);
    if (w < 1e-4 || h < 1e-4) return;
    const n = unit(cross(sub(p[2], p[0]), sub(p[3], p[1])));
    const [u0, v0, u1, v1] = uv ?? [0, 0, w, h];
    const i = this.v(p[0], ns?.[0] ?? n, u0, v0, ao0); this.v(p[1], ns?.[1] ?? n, u1, v0, ao0); this.v(p[2], ns?.[2] ?? n, u1, v1, ao1); this.v(p[3], ns?.[3] ?? n, u0, v1, ao1);
    this.idx.push(i, i + 1, i + 2, i, i + 2, i + 3);
  }
  /** Quad turned to face `out`. */
  face(p: Q4, out: V3, uv: [number, number, number, number] | null = null) {
    const n = cross(sub(p[2], p[0]), sub(p[3], p[1]));
    this.quad(dot(n, out) < 0 ? [p[1], p[0], p[3], p[2]] : p, uv);
  }
  tri(a: V3, b: V3, c: V3, out: V3) {
    let n = unit(cross(sub(b, a), sub(c, a)));
    if (dot(n, out) < 0) { [b, c] = [c, b]; n = scale(n, -1); }
    const t: V3 = Math.abs(n[1]) > 0.9 ? [1, 0, 0] : unit([n[2], 0, -n[0]]), bt = cross(n, t);
    for (const q of [a, b, c]) this.idx.push(this.v(q, n, dot(q, t), dot(q, bt)));
  }

  /** Wall panel. uv defaults to metres along the frame and above ground. */
  rect(f: Frame, s0: number, h0: number, s1: number, h1: number, d = 0, uv?: [number, number, number, number], ao0 = 1, ao1 = 1) {
    if (s1 - s0 < 1e-3 || h1 - h0 < 1e-3) return;
    this.quad([at(f, s0, h0, d), at(f, s1, h0, d), at(f, s1, h1, d), at(f, s0, h1, d)], uv ?? [s0, h0, s1, h1], ao0, ao1);
  }
  /** Panel whose size goes to the shader in a and b, with uv from its lower left. */
  panel(f: Frame, kind: number, c: string | V3, s0: number, h0: number, s1: number, h1: number, d = 0, e = 0, ao = 1) {
    this.use(kind, c, s1 - s0, h1 - h0, e, ao).rect(f, s0, h0, s1, h1, d, [0, 0, s1 - s0, h1 - h0]);
  }
  box(f: Frame, s0: number, h0: number, d0: number, s1: number, h1: number, d1: number, sides = ALL) {
    const P = (s: number, h: number, d: number) => at(f, s, h, d), w = s1 - s0, t = d1 - d0;
    if (sides & F) this.quad([P(s0, h0, d1), P(s1, h0, d1), P(s1, h1, d1), P(s0, h1, d1)], [s0, h0, s1, h1]);
    if (sides & BK) this.quad([P(s1, h0, d0), P(s0, h0, d0), P(s0, h1, d0), P(s1, h1, d0)], [0, h0, w, h1]);
    if (sides & L) this.quad([P(s0, h0, d0), P(s0, h0, d1), P(s0, h1, d1), P(s0, h1, d0)], [d0, h0, d1, h1]);
    if (sides & R) this.quad([P(s1, h0, d1), P(s1, h0, d0), P(s1, h1, d0), P(s1, h1, d1)], [d1, h0, d0, h1]);
    if (sides & T) this.quad([P(s0, h1, d1), P(s1, h1, d1), P(s1, h1, d0), P(s0, h1, d0)], [s0, 0, s1, t]);
    if (sides & B) this.quad([P(s0, h0, d0), P(s1, h0, d0), P(s1, h0, d1), P(s0, h0, d1)], [s0, 0, s1, t], 0.75, 0.75);
  }
  /** Inward faces of a recess from depth d1 back to d0. */
  reveal(f: Frame, s0: number, h0: number, s1: number, h1: number, d0: number, d1: number, sides = L | R | T | B) {
    const P = (s: number, h: number, d: number) => at(f, s, h, d), t = d1 - d0;
    if (sides & L) this.quad([P(s0, h0, d1), P(s0, h0, d0), P(s0, h1, d0), P(s0, h1, d1)], [0, h0, t, h1], 0.85, 0.85);
    if (sides & R) this.quad([P(s1, h0, d0), P(s1, h0, d1), P(s1, h1, d1), P(s1, h1, d0)], [0, h0, t, h1], 0.85, 0.85);
    if (sides & T) this.quad([P(s0, h0, d1), P(s1, h0, d1), P(s1, h0, d0), P(s0, h0, d0)], [s0, 0, s1, t], 1, 0.7);
    if (sides & B) this.quad([P(s0, h1, d0), P(s1, h1, d0), P(s1, h1, d1), P(s0, h1, d1)], [s0, 0, s1, t], 0.6, 0.8);
  }
  /** Sloped slab in a frame: a parallelogram from (s0, h0) to (s1, h1) of vertical thickness th. */
  ramp(f: Frame, s0: number, h0: number, s1: number, h1: number, th: number, d0: number, d1: number) {
    const P = (s: number, h: number, d: number) => at(f, s, h, d);
    this.quad([P(s0, h0, d1), P(s1, h1, d1), P(s1, h1 + th, d1), P(s0, h0 + th, d1)], [s0, h0, s1, h0 + th]);
    this.quad([P(s0, h0 + th, d1), P(s1, h1 + th, d1), P(s1, h1 + th, d0), P(s0, h0 + th, d0)]);
    this.quad([P(s0, h0, d0), P(s1, h1, d0), P(s1, h1, d1), P(s0, h0, d1)], null, 0.7, 0.7);
  }
  cap(ring: V2[], y: number, down = false) {
    if (ring.length < 3) return;
    const t = triangulate(ring), i = this.pos.length / 3, n: V3 = [0, down ? -1 : 1, 0];
    for (const q of t.pts) this.v([q[0], y, q[1]], n, q[0], q[1]);
    for (let k = 0; k < t.idx.length; k += 3) this.idx.push(i + t.idx[k], i + t.idx[k + (down ? 2 : 1)], i + t.idx[k + (down ? 1 : 2)]);
  }
  walls(ring: V2[], y0: number, y1: number, skip?: (f: Frame) => boolean) {
    let s = 0;
    for (const f of edges(ring)) {
      if (!skip?.(f)) this.rect(f, 0, y0, f.len, y1, 0, [s, y0, s + f.len, y1]);
      s += f.len;
    }
  }
  /** Smooth cylinder. `cut` lowers the top toward direction `lean`. */
  cyl(x: number, z: number, r: number, y0: number, y1: number, n: number, cut = 0, lean = 0, top = true) {
    const H = (a: number) => y1 - cut * (0.5 + 0.5 * Math.cos(a - lean));
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2, b = ((i + 1) / n) * Math.PI * 2;
      const na: V3 = [Math.cos(a), 0, -Math.sin(a)], nb: V3 = [Math.cos(b), 0, -Math.sin(b)];
      const P = (m: V3, y: number): V3 => [x + m[0] * r, y, z + m[2] * r];
      const ha = H(a), hb = H(b);
      const e = (a * r), g = (b * r);
      const i0 = this.v(P(na, y0), na, e, y0, 0.8); this.v(P(nb, y0), nb, g, y0, 0.8); this.v(P(nb, hb), nb, g, hb); this.v(P(na, ha), na, e, ha);
      this.idx.push(i0, i0 + 1, i0 + 2, i0, i0 + 2, i0 + 3);
      if (top) this.tri([x, y1 - cut / 2, z], P(na, ha), P(nb, hb), [0, 1, 0]);
    }
  }
  /** Lumpy shrub. */
  blob(x: number, y: number, z: number, rx: number, ry: number, seed: number, n = 6) {
    const ring = (j: number, i: number): V3 => {
      const a = ((i + j * 0.5) / n) * Math.PI * 2, k = [0.8, 1, 0.6][j] * (0.85 + 0.3 * Math.abs(Math.sin(seed * 3.1 + i * 7.7 + j)));
      return [x + Math.cos(a) * rx * k, y + [-0.4, 0.2, 0.75][j] * ry, z + Math.sin(a) * rx * k];
    };
    const N = (p: V3): V3 => unit([p[0] - x, (p[1] - y) * 1.5 + ry * 0.3, p[2] - z]);
    const put = (a: V3, b: V3, c: V3) => {
      const o: V3 = [(a[0] + b[0] + c[0]) / 3 - x, (a[1] + b[1] + c[1]) / 3 - y, (a[2] + b[2] + c[2]) / 3 - z];
      if (dot(cross(sub(b, a), sub(c, a)), o) < 0) [b, c] = [c, b];
      for (const q of [a, b, c]) this.idx.push(this.v(q, N(q), q[0] + q[2], q[1], 0.6 + 0.4 * Math.min(1, Math.max(0, (q[1] - y) / ry + 0.4))));
    };
    for (let i = 0; i < n; i++) {
      for (let j = 0; j < 2; j++) { put(ring(j, i), ring(j, i + 1), ring(j + 1, i)); put(ring(j, i + 1), ring(j + 1, i + 1), ring(j + 1, i)); }
      put(ring(2, i), ring(2, i + 1), [x, y + ry, z]);
    }
  }
}
