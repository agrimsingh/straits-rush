// Small modelling kit that writes the vertex layout of the mandarin-e material.
import { orient, triangulate } from '../../../buildings/core/geom';

export type V2 = [number, number];
export type V3 = [number, number, number];
export type C3 = [number, number, number];
export type UV4 = [number, number, number, number];
/** A plan frame: s runs along t, d along n (outward for a wall seen from outside). */
export interface Frame { o: V2; t: V2; n: V2; len: number }

/** Surface kinds, numbered above those of the host material. */
export const S = { matte: 20, louvre: 21, glaze: 22, pool: 23, sign: 24, arch: 25, leaf: 26, deck: 27, seam: 28, curtain: 29, cloth: 31, soffit: 32, stair: 33, screen: 34, banded: 35, roof: 36, stone: 37 } as const;

export const FRONT = 1, BACK = 2, LEFT = 4, RIGHT = 8, TOPF = 16, BOT = 32, SIDES = 15, SOLID = 31;

export function frame(a: V2, b: V2): Frame {
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1e-6, t: V2 = [(b[0] - a[0]) / len, (b[1] - a[1]) / len];
  return { o: a, t, n: [-t[1], t[0]], len };
}
export const at = (f: Frame, s: number, h: number, d = 0): V3 => [f.o[0] + f.t[0] * s + f.n[0] * d, h, f.o[1] + f.t[1] * s + f.n[1] * d];
export const xz = (f: Frame, s: number, d = 0): V2 => [f.o[0] + f.t[0] * s + f.n[0] * d, f.o[1] + f.t[1] * s + f.n[1] * d];
export const local = (f: Frame, x: number, z: number): V2 => { const dx = x - f.o[0], dz = z - f.o[1]; return [dx * f.t[0] + dz * f.t[1], dx * f.n[0] + dz * f.n[1]]; };
/** A frame inside another, turned by `ang` radians. */
export function sub(f: Frame, s: number, d: number, ang = 0): Frame {
  const o = xz(f, s, d), c = Math.cos(ang), k = Math.sin(ang);
  return frame(o, xz(f, s + c, d + k));
}

const minus = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const unit = (a: V3): V3 => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const len = (a: V3) => Math.hypot(a[0], a[1], a[2]);
const dir = (f: Frame, s: number, d: number, y = 0): V3 => [f.t[0] * s + f.n[0] * d, y, f.t[1] * s + f.n[1] * d];
const UP: V3 = [0, 1, 0], DOWN: V3 = [0, -1, 0];

export class Kit {
  pos: number[] = []; nrm: number[] = []; uv: number[] = []; kind: number[] = []; col: number[] = []; idx: number[] = [];
  plants: { species: string; position: V3; height: number; crown?: number }[] = [];
  private k = [20, 1, 0, 0]; private c: C3 = [0.7, 0.7, 0.7]; private ao = 1;
  constructor(readonly gy: number, readonly lod: number) {}
  get tris() { return this.idx.length / 3; }
  get near() { return this.lod === 0; }
  get far() { return this.lod === 2; }
  /** Picks a count for the current LOD. */
  pick<T>(a: T, b: T, c: T): T { return this.lod === 0 ? a : this.lod === 1 ? b : c; }

  use(kind: number, c: C3, a = 1, b = 0, e = 0, ao = 1) { this.k = [kind, a, b, e]; this.c = c; this.ao = ao; return this; }
  /** Plain surface. `glow` scales the city glow after dark, `lamp` adds warm lamplight. */
  matte(c: C3, glow = 1, lamp = 0, ao = 1) { return this.use(S.matte, c, glow, lamp, 0, ao); }

  vert(p: V3, n: V3, u: number, v: number, ao = this.ao) {
    this.pos.push(p[0], p[1] + this.gy, p[2]); this.nrm.push(n[0], n[1], n[2]); this.uv.push(u, v);
    this.kind.push(this.k[0], this.k[1], this.k[2], this.k[3]); this.col.push(this.c[0], this.c[1], this.c[2], ao);
    return this.pos.length / 3 - 1;
  }

  /** Quad a-b-c-d, turned to face `out` when given. uv spans a..b and a..d. */
  quad(a: V3, b: V3, c: V3, d: V3, uv?: UV4 | null, out?: V3, ao0 = this.ao, ao1 = this.ao) {
    let n = cross(minus(c, a), minus(d, b));
    if (len(n) < 1e-6) return;
    n = unit(n);
    const flip = out ? dot(n, out) < 0 : false;
    if (flip) n = [-n[0], -n[1], -n[2]];
    const [u0, v0, u1, v1] = uv ?? [0, 0, len(minus(b, a)), len(minus(d, a))];
    const i = this.vert(a, n, u0, v0, ao0); this.vert(b, n, u1, v0, ao0); this.vert(c, n, u1, v1, ao1); this.vert(d, n, u0, v1, ao1);
    if (flip) this.idx.push(i, i + 2, i + 1, i, i + 3, i + 2); else this.idx.push(i, i + 1, i + 2, i, i + 2, i + 3);
  }
  tri(a: V3, b: V3, c: V3, out?: V3, uv?: [V2, V2, V2]) {
    let n = cross(minus(b, a), minus(c, a));
    if (len(n) < 1e-6) return;
    n = unit(n);
    const flip = out ? dot(n, out) < 0 : false;
    if (flip) n = [-n[0], -n[1], -n[2]];
    const w = len(minus(b, a)), t = uv ?? [[0, 0], [w, 0], [w / 2, len(minus(c, a))]];
    const i = this.vert(a, n, t[0][0], t[0][1]); this.vert(b, n, t[1][0], t[1][1]); this.vert(c, n, t[2][0], t[2][1]);
    if (flip) this.idx.push(i, i + 2, i + 1); else this.idx.push(i, i + 1, i + 2);
  }
  /** Smooth surface over a grid of (nu+1) x (nv+1) points; f returns position and uv. Faces `out`. */
  grid(nu: number, nv: number, f: (u: number, v: number) => [V3, V2], out: V3 = UP) {
    const P: V3[] = [], T: V2[] = [], W = nv + 1;
    for (let i = 0; i <= nu; i++) for (let j = 0; j <= nv; j++) { const [p, t] = f(i / nu, j / nv); P.push(p); T.push(t); }
    const g = (i: number, j: number) => P[Math.min(nu, Math.max(0, i)) * W + Math.min(nv, Math.max(0, j))];
    const flip = dot(cross(minus(g(nu, 0), g(0, 0)), minus(g(0, nv), g(0, 0))), out) < 0, i0 = this.pos.length / 3;
    for (let i = 0; i <= nu; i++) for (let j = 0; j <= nv; j++) {
      const n = unit(cross(minus(g(i + 1, j), g(i - 1, j)), minus(g(i, j + 1), g(i, j - 1)))), q = i * W + j;
      this.vert(P[q], flip ? [-n[0], -n[1], -n[2]] : n, T[q][0], T[q][1]);
    }
    for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) {
      const a = i0 + i * W + j, b = a + W;
      if (flip) this.idx.push(a, b + 1, b, a, a + 1, b + 1); else this.idx.push(a, b, b + 1, a, b + 1, a + 1);
    }
  }

  rect(f: Frame, s0: number, h0: number, s1: number, h1: number, d = 0, uv?: UV4) {
    this.quad(at(f, s0, h0, d), at(f, s1, h0, d), at(f, s1, h1, d), at(f, s0, h1, d), uv ?? [0, 0, s1 - s0, h1 - h0]);
  }
  flat(f: Frame, s0: number, d0: number, s1: number, d1: number, h: number, uv?: UV4, down = false) {
    this.quad(at(f, s0, h, d1), at(f, s1, h, d1), at(f, s1, h, d0), at(f, s0, h, d0), uv ?? [0, 0, s1 - s0, d1 - d0], down ? DOWN : UP);
  }
  /** Box with uv in metres from the lower left of each face. `foot` darkens the base of its walls. */
  box(f: Frame, s0: number, h0: number, d0: number, s1: number, h1: number, d1: number, sides = SOLID, foot = 1) {
    const P = (s: number, h: number, d: number) => at(f, s, h, d), w = s1 - s0, t = d1 - d0, H = h1 - h0, a0 = this.ao * foot;
    if (sides & FRONT) this.quad(P(s0, h0, d1), P(s1, h0, d1), P(s1, h1, d1), P(s0, h1, d1), [0, 0, w, H], undefined, a0);
    if (sides & BACK) this.quad(P(s1, h0, d0), P(s0, h0, d0), P(s0, h1, d0), P(s1, h1, d0), [0, 0, w, H], undefined, a0);
    if (sides & LEFT) this.quad(P(s0, h0, d0), P(s0, h0, d1), P(s0, h1, d1), P(s0, h1, d0), [0, 0, t, H], undefined, a0);
    if (sides & RIGHT) this.quad(P(s1, h0, d1), P(s1, h0, d0), P(s1, h1, d0), P(s1, h1, d1), [0, 0, t, H], undefined, a0);
    if (sides & TOPF) this.quad(P(s0, h1, d1), P(s1, h1, d1), P(s1, h1, d0), P(s0, h1, d0), [0, 0, w, t]);
    if (sides & BOT) this.quad(P(s0, h0, d0), P(s1, h0, d0), P(s1, h0, d1), P(s0, h0, d1), [0, 0, w, t]);
  }

  cap(ring: V2[], y: number, down = false) {
    const t = triangulate(ring), i = this.pos.length / 3;
    for (const q of t.pts) this.vert([q[0], y, q[1]], down ? DOWN : UP, q[0], q[1]);
    for (let k = 0; k < t.idx.length; k += 3) this.idx.push(i + t.idx[k], i + t.idx[k + (down ? 2 : 1)], i + t.idx[k + (down ? 1 : 2)]);
  }
  walls(ring: V2[], y0: number, y1: number, inward = false, foot = 1) {
    const r = orient(ring, inward) as V2[]; let s = 0;
    for (let k = 0; k < r.length; k++) {
      const f = frame(r[k], r[(k + 1) % r.length]);
      this.quad(at(f, 0, y0), at(f, f.len, y0), at(f, f.len, y1), at(f, 0, y1), [s, 0, s + f.len, y1 - y0], undefined, this.ao * foot);
      s += f.len;
    }
  }

  /** Hipped roof over a rectangle; `ridge` is the share of the short side kept flat on top. */
  hip(f: Frame, s0: number, d0: number, s1: number, d1: number, h: number, rise: number, flatTop = 0) {
    const w = s1 - s0, t = d1 - d0, m = (Math.min(w, t) / 2) * (1 - flatTop);
    const A = at(f, s0, h, d1), B = at(f, s1, h, d1), C = at(f, s1, h, d0), D = at(f, s0, h, d0), y = h + rise;
    const a = at(f, s0 + m, y, d1 - m), b = at(f, s1 - m, y, d1 - m), c = at(f, s1 - m, y, d0 + m), d = at(f, s0 + m, y, d0 + m);
    const sl = Math.hypot(m, rise);
    const side = (p: V3, q: V3, r: V3, s: V3, L: number, o: V3) => {
      if (len(minus(r, s)) < 0.01) this.tri(p, q, r, o, [[0, 0], [L, 0], [L / 2, sl]]);
      else this.quad(p, q, r, s, [0, 0, L, sl], o);
    };
    side(A, B, b, a, w, dir(f, 0, 1, 1)); side(B, C, c, b, t, dir(f, 1, 0, 1));
    side(C, D, d, c, w, dir(f, 0, -1, 1)); side(D, A, a, d, t, dir(f, -1, 0, 1));
    if (flatTop > 0) this.quad(a, b, c, d, [0, 0, w - 2 * m, t - 2 * m], UP);
  }

  /** Sweeps a (d, h) profile along s. Faces turn away from `inside` (d, h). */
  sweep(f: Frame, s0: number, s1: number, prof: V2[], inside: V2, caps = false, smooth = false) {
    let acc = 0;
    const nrm = (i: number): V3 => {
      const a = prof[i], b = prof[i + 1], dd = b[0] - a[0], dh = b[1] - a[1];
      let nd = -dh, nh = dd;
      if (nd * ((a[0] + b[0]) / 2 - inside[0]) + nh * ((a[1] + b[1]) / 2 - inside[1]) < 0) { nd = -nd; nh = -nh; }
      return unit(dir(f, 0, nd, nh));
    };
    const N = prof.slice(0, -1).map((_, i) => nrm(i));
    for (let i = 0; i < prof.length - 1; i++) {
      const a = prof[i], b = prof[i + 1], l = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (smooth) {
        const avg = (j: number): V3 => { const p = N[Math.max(0, j - 1)], q = N[Math.min(N.length - 1, j)]; return unit([p[0] + q[0], p[1] + q[1], p[2] + q[2]]); };
        const p0 = at(f, s0, a[1], a[0]), p1 = at(f, s1, a[1], a[0]), p2 = at(f, s1, b[1], b[0]), p3 = at(f, s0, b[1], b[0]);
        const k = this.vert(p0, avg(i), 0, acc); this.vert(p1, avg(i), s1 - s0, acc); this.vert(p2, avg(i + 1), s1 - s0, acc + l); this.vert(p3, avg(i + 1), 0, acc + l);
        if (dot(cross(minus(p1, p0), minus(p3, p0)), N[i]) < 0) this.idx.push(k, k + 2, k + 1, k, k + 3, k + 2); else this.idx.push(k, k + 1, k + 2, k, k + 2, k + 3);
      } else this.quad(at(f, s0, a[1], a[0]), at(f, s1, a[1], a[0]), at(f, s1, b[1], b[0]), at(f, s0, b[1], b[0]), [0, acc, s1 - s0, acc + l], N[i]);
      acc += l;
    }
    if (caps) for (const [s, sg] of [[s0, -1], [s1, 1]]) {
      const o = dir(f, sg, 0), c = at(f, s, inside[1], inside[0]);
      for (let i = 0; i < prof.length - 1; i++) this.tri(c, at(f, s, prof[i][1], prof[i][0]), at(f, s, prof[i + 1][1], prof[i + 1][0]), o);
    }
  }

  /** A rib of rectangular section following a (d, h) path at s. */
  rib(f: Frame, s: number, path: V2[], w: number, th: number, under = true) {
    const off = path.map((p, i): V2 => {
      const a = path[Math.max(0, i - 1)], b = path[Math.min(path.length - 1, i + 1)], dd = b[0] - a[0], dh = b[1] - a[1], l = Math.hypot(dd, dh) || 1;
      // normal on the outer side for a path that climbs inward
      return [p[0] + (dh / l) * th, p[1] - (dd / l) * th];
    });
    for (let i = 0; i < path.length - 1; i++) {
      const a = path[i], b = path[i + 1], A = off[i], B = off[i + 1], o = dir(f, 0, A[0] - a[0], A[1] - a[1]);
      const P = (q: V2, x: number) => at(f, s + x, q[1], q[0]);
      this.quad(P(A, -w), P(A, w), P(B, w), P(B, -w), null, o);
      if (under) this.quad(P(a, -w), P(a, w), P(b, w), P(b, -w), null, [-o[0], -o[1], -o[2]], this.ao * 0.7, this.ao * 0.7);
      this.quad(P(a, -w), P(b, -w), P(B, -w), P(A, -w), null, dir(f, -1, 0));
      this.quad(P(a, w), P(b, w), P(B, w), P(A, w), null, dir(f, 1, 0));
    }
  }

  /** Upright cylinder; `top` may vary the rim height around it. */
  cyl(x: number, z: number, r: number, h0: number, h1: number | ((a: number) => number), n: number, capTop = true, r1 = r) {
    const H = (a: number) => (typeof h1 === 'number' ? h1 : h1(a));
    const i0 = this.pos.length / 3;
    for (let i = 0; i <= n; i++) {
      const a = (i / n) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a), N: V3 = [c, 0, s];
      this.vert([x + c * r, h0, z + s * r], N, a * r, 0); this.vert([x + c * r1, H(a), z + s * r1], N, a * r, H(a) - h0);
    }
    for (let i = 0; i < n; i++) { const k = i0 + i * 2; this.idx.push(k, k + 1, k + 3, k, k + 3, k + 2); }
    if (capTop) {
      let m = 0; for (let i = 0; i < n; i++) m += H((i / n) * Math.PI * 2) / n;
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2, b = ((i + 1) / n) * Math.PI * 2;
        this.tri([x, m, z], [x + Math.cos(a) * r1, H(a), z + Math.sin(a) * r1], [x + Math.cos(b) * r1, H(b), z + Math.sin(b) * r1], UP);
      }
    }
  }

  /** Tree or palm grown by the city's vegetation layer. Only LOD0 collects them. */
  grow(species: string, x: number, y: number, z: number, height: number, crown?: number) {
    if (this.lod === 0) this.plants.push({ species, position: [x, y + this.gy, z], height, crown });
  }
  palm(x: number, y: number, z: number, h: number, seed: number) {
    this.grow(h > 12 ? 'royal-palm' : seed % 2 < 1 ? 'alexandra-palm' : 'foxtail-palm', x, y, z, h);
  }
  tree(x: number, y: number, z: number, h: number, crown: number, seed: number) {
    const sp = ['angsana', 'sea-almond', 'tembusu', 'yellow-flame', 'angsana', 'mahogany'];
    this.grow(sp[Math.abs(Math.floor(seed)) % sp.length], x, y, z, h, crown);
  }

  /** Parasol on a pole. */
  umbrella(x: number, y: number, z: number, r = 1.5, c: C3 = [0.78, 0.76, 0.7]) {
    if (this.lod === 0) { this.matte([0.2, 0.18, 0.15]); this.cyl(x, z, 0.05, y, y + 2.4, 3, false); }
    this.use(S.cloth, c, 0.12);
    const n = this.lod === 0 ? 8 : 5;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * 6.283, b = ((i + 1) / n) * 6.283;
      const p: V3 = [x + Math.cos(a) * r, y + 2.3, z + Math.sin(a) * r], q: V3 = [x + Math.cos(b) * r, y + 2.3, z + Math.sin(b) * r], t: V3 = [x, y + 2.9, z];
      this.tri(t, p, q, UP); if (this.lod === 0) this.tri(t, p, q, DOWN);
    }
  }

  /** Chiller with louvred sides and fans on top. */
  chiller(f: Frame, s0: number, d0: number, s1: number, d1: number, y: number, h: number) {
    this.use(S.louvre, [0.5, 0.51, 0.5], 0.7, 0.4).box(f, s0, y, d0, s1, y + h, d1, SIDES, 0.7);
    this.matte([0.55, 0.56, 0.55], 0.6).flat(f, s0, d0, s1, d1, y + h);
    if (this.lod > 0) return;
    const along = s1 - s0 >= d1 - d0, L = along ? s1 - s0 : d1 - d0, W = along ? d1 - d0 : s1 - s0, n = Math.max(1, Math.floor(L / W));
    this.matte([0.06, 0.06, 0.065], 0.5);
    for (let i = 0; i < n; i++) {
      const u = ((i + 0.5) / n) * L, [x, z] = along ? xz(f, s0 + u, (d0 + d1) / 2) : xz(f, (s0 + s1) / 2, d0 + u);
      this.cyl(x, z, Math.min(W, L / n) * 0.38, y + h, y + h + 0.25, 8);
    }
  }

  /** Antenna mast with panel antennas. */
  mast(x: number, z: number, y: number, h: number, seed = 0) {
    const w = this.pick(0.12, 0.3, 0.5), f = frame([x, z], [x + 1, z]);
    this.matte([0.32, 0.33, 0.34], 0.8).box(f, -w, y, -w, w, y + h, w, SIDES);
    if (this.far) return;
    const g = sub(f, 0, 0, seed);
    this.matte([0.72, 0.72, 0.7], 0.8);
    const p = this.lod === 0 ? 0.18 : 0.35;
    for (const o of [-0.6, 0.6]) this.box(g, o - p, y + h - 2.6, -p * 0.6, o + p, y + h - 0.4, p * 0.6, SOLID);
  }
}
