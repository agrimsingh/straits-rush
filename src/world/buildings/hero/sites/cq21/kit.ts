// Geometry helpers for 21 Collyer Quay: a site grid, swept paths and small solids.
import { at, frameOn, SIDES } from '../../api';
import type { HeroFrame, HeroMesh } from '../../api';
import { orient, triangulate } from '../../../core/geom';
import type { Vec2, Vec3 } from '../../../core/types';

export type Lod = 0 | 1 | 2;

/** Site grid: u runs west along the tower's north face from its NE corner, v runs north (outward). */
export const O: Vec2 = [-0.7, -239.9];
const L0 = Math.hypot(-39.3 - O[0], -251.5 - O[1]);
export const U: Vec2 = [(-39.3 - O[0]) / L0, (-251.5 - O[1]) / L0];
export const V: Vec2 = [-U[1], U[0]];
export const P = (u: number, v: number): Vec2 => [O[0] + U[0] * u + V[0] * v, O[1] + U[1] * u + V[1] * v];
export const W = (u: number, h: number, v: number): Vec3 => [O[0] + U[0] * u + V[0] * v, h, O[1] + U[1] * u + V[1] * v];
/** Frame on the grid facing north: s = u, d = v. */
export const GRID: HeroFrame = { o: O, t: U, n: V, len: 40 };
/** Frame between two grid points. */
export const F = (u0: number, v0: number, u1: number, v1: number) => frameOn(P(u0, v0), P(u1, v1));

export const add3 = (a: Vec3, b: Vec3, k = 1): Vec3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
export const sub3 = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const cross3 = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const dot3 = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const len3 = (a: Vec3) => Math.hypot(a[0], a[1], a[2]);
export const norm3 = (a: Vec3): Vec3 => { const l = len3(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

export const hash = (a: number, b = 0, c = 0) => {
  let h = Math.imul(a | 0, 0x27d4eb2d) ^ Math.imul((b | 0) + 0x165667b1, 0x85ebca6b) ^ Math.imul((c | 0) + 0x9e3779b9, 0xc2b2ae35);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d); h = Math.imul(h ^ (h >>> 12), 0x297a2d39);
  return ((h ^ (h >>> 15)) >>> 0) / 4294967296;
};

/** Quad wound to face `toward`. */
export function face(m: HeroMesh, a: Vec3, b: Vec3, c: Vec3, d: Vec3, toward: Vec3) {
  const n = cross3(sub3(b, a), sub3(d, a));
  if (dot3(n, toward) >= 0) m.quad(a, b, c, d); else m.quad(b, a, d, c);
}
export function facePoly(m: HeroMesh, p: Vec3[], toward: Vec3) {
  let n: Vec3 = [0, 0, 0];
  for (let i = 1; i < p.length - 1 && len3(n) < 1e-7; i++) n = cross3(sub3(p[i], p[0]), sub3(p[i + 1], p[0]));
  m.poly(dot3(n, toward) >= 0 ? p : p.slice().reverse());
}
/** Rectangle in a frame facing inward. */
export function back(m: HeroMesh, f: HeroFrame, s0: number, h0: number, s1: number, h1: number, d = 0) {
  m.quad(at(f, s1, h0, d), at(f, s0, h0, d), at(f, s0, h1, d), at(f, s1, h1, d), [-s1, h0]);
}
/** Horizontal rectangle in a frame. */
export function flat(m: HeroMesh, f: HeroFrame, s0: number, s1: number, d0: number, d1: number, h: number, down = false) {
  if (down) m.quad(at(f, s0, h, d0), at(f, s1, h, d0), at(f, s1, h, d1), at(f, s0, h, d1), [s0, d0]);
  else m.quad(at(f, s0, h, d1), at(f, s1, h, d1), at(f, s1, h, d0), at(f, s0, h, d0), [s0, -d1]);
}
/** Side wall in a frame at s, facing +s (dir 1) or -s (dir -1). */
export function side(m: HeroMesh, f: HeroFrame, s: number, h0: number, h1: number, d0: number, d1: number, dir: 1 | -1) {
  const [a, b] = dir > 0 ? [d1, d0] : [d0, d1];
  m.quad(at(f, s, h0, a), at(f, s, h0, b), at(f, s, h1, b), at(f, s, h1, a), [0, h0]);
}

/** Tube between two points. */
export function tube(m: HeroMesh, a: Vec3, b: Vec3, r: number, seg = 6, r1 = r, caps = false) {
  const ax = sub3(b, a), l = len3(ax); if (l < 1e-5) return;
  const t = norm3(ax), ref: Vec3 = Math.abs(t[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0];
  const x = norm3(cross3(ref, t)), y = cross3(t, x);
  const pos: Vec3[] = [], nrm: Vec3[] = [], uv: Vec2[] = [], idx: number[] = [], ca: Vec3[] = [], cb: Vec3[] = [];
  for (let k = 0; k <= seg; k++) {
    const g = (k / seg) * Math.PI * 2, n = add3([x[0] * Math.cos(g), x[1] * Math.cos(g), x[2] * Math.cos(g)], y, Math.sin(g));
    const p0 = add3(a, n, r), p1 = add3(b, n, r1);
    pos.push(p0, p1); nrm.push(n, n); uv.push([g * r, 0], [g * r, l]);
    if (k < seg) { const i = k * 2; idx.push(i, i + 2, i + 3, i, i + 3, i + 1); ca.push(p0); cb.push(p1); }
  }
  m.raw(pos, nrm, uv, idx);
  if (caps) { m.poly(cb); m.poly(ca.reverse()); }
}

/** Square-section beam between two points. */
export function beam(m: HeroMesh, a: Vec3, b: Vec3, w: number, hgt = w, caps = false) {
  const t = norm3(sub3(b, a)), ref: Vec3 = Math.abs(t[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0];
  const x = norm3(cross3(t, ref)), y = cross3(x, t);
  const c = (p: Vec3, i: number, j: number) => add3(add3(p, x, i * w / 2), y, j * hgt / 2);
  const q: [number, number][] = [[1, 1], [-1, 1], [-1, -1], [1, -1]];
  for (let k = 0; k < 4; k++) {
    const [i0, j0] = q[k], [i1, j1] = q[(k + 1) % 4];
    face(m, c(a, i0, j0), c(a, i1, j1), c(b, i1, j1), c(b, i0, j0), add3([x[0] * (i0 + i1), x[1] * (i0 + i1), x[2] * (i0 + i1)], y, j0 + j1));
  }
  if (caps) {
    facePoly(m, q.map(([i, j]) => c(b, i, j)), t);
    facePoly(m, q.map(([i, j]) => c(a, i, j)), [-t[0], -t[1], -t[2]]);
  }
}

/** Vertical prism with chamfered corners, centred in a frame. */
export function post(m: HeroMesh, f: HeroFrame, s: number, d: number, w: number, dp: number, h0: number, h1: number, ch = 0.04, top = false) {
  const a = w / 2, b = dp / 2, c = Math.min(ch, a / 2, b / 2);
  const ring: Vec2[] = c > 0 ? [[-a + c, b], [a - c, b], [a, b - c], [a, -b + c], [a - c, -b], [-a + c, -b], [-a, -b + c], [-a, b - c]] : [[-a, b], [a, b], [a, -b], [-a, -b]];
  const ctr = at(f, s, h0, d);
  for (let k = 0; k < ring.length; k++) {
    const p = ring[k], q = ring[(k + 1) % ring.length];
    const A = at(f, s + p[0], h0, d + p[1]), B = at(f, s + q[0], h0, d + q[1]);
    face(m, A, B, [B[0], h1, B[2]], [A[0], h1, A[2]], [(A[0] + B[0]) / 2 - ctr[0], 0, (A[2] + B[2]) / 2 - ctr[2]]);
  }
  if (top) facePoly(m, ring.map((p) => at(f, s + p[0], h1, d + p[1])), [0, 1, 0]);
}

/** Extrude a (d, h) profile along a frame. Profile runs bottom to top on the outside. */
export function extrude(m: HeroMesh, f: HeroFrame, s0: number, s1: number, prof: Vec2[], caps = false) {
  for (let k = 0; k < prof.length - 1; k++) {
    const [d0, h0] = prof[k], [d1, h1] = prof[k + 1];
    m.quad(at(f, s0, h0, d0), at(f, s1, h0, d0), at(f, s1, h1, d1), at(f, s0, h1, d1), [s0, h0]);
  }
  if (caps) {
    const t = triangulate(prof);
    for (const [s, dir] of [[s0, -1], [s1, 1]] as const) {
      const tw: Vec3 = [f.t[0] * dir, 0, f.t[1] * dir];
      for (let k = 0; k < t.idx.length; k += 3) facePoly(m, [0, 1, 2].map((j) => { const q = t.pts[t.idx[k + j]]; return at(f, s, q[1], q[0]); }), tw);
    }
  }
}

/** Bank of angled louvre blades. */
export function louvres(m: HeroMesh, f: HeroFrame, s0: number, h0: number, s1: number, h1: number, d: number, pitch = 0.16, depth = 0.14) {
  const n = Math.max(1, Math.round((h1 - h0) / pitch)), p = (h1 - h0) / n;
  for (let k = 0; k < n; k++) {
    const h = h0 + k * p;
    m.quad(at(f, s0, h, d), at(f, s1, h, d), at(f, s1, h + p * 0.9, d - depth), at(f, s0, h + p * 0.9, d - depth), [s0, h]);
    m.quad(at(f, s0, h + p * 0.9 - 0.02, d - depth), at(f, s1, h + p * 0.9 - 0.02, d - depth), at(f, s1, h - 0.02, d), at(f, s0, h - 0.02, d));
  }
}

export interface Node { p: Vec2; n: Vec2; k: number; s: number }

/** Polyline running left to right seen from outside, with mitred offsets. */
export class Path {
  nodes: Node[] = [];
  len: number;
  constructor(pts: Vec2[], public closed = false) {
    const q = closed ? [...pts, pts[0]] : pts, n = q.length;
    const en = (i: number): Vec2 => frameOn(q[i], q[i + 1]).n;
    let s = 0;
    for (let i = 0; i < n; i++) {
      if (i > 0) s += Math.hypot(q[i][0] - q[i - 1][0], q[i][1] - q[i - 1][1]);
      const a = i > 0 ? en(i - 1) : closed ? en(n - 2) : en(0), b = i < n - 1 ? en(i) : closed ? en(0) : en(n - 2);
      let x = a[0] + b[0], z = a[1] + b[1]; const l = Math.hypot(x, z) || 1; x /= l; z /= l;
      this.nodes.push({ p: q[i], n: [x, z], k: 1 / Math.max(0.5, x * a[0] + z * a[1]), s });
    }
    this.len = s;
  }
  static ring(pts: Vec2[]) { return new Path(orient(pts), true); }
  seg(s: number) {
    let i = 0; while (i < this.nodes.length - 2 && this.nodes[i + 1].s < s) i++;
    return i;
  }
  private off(nd: Node, d: number): Vec2 { return [nd.p[0] + nd.n[0] * nd.k * d, nd.p[1] + nd.n[1] * nd.k * d]; }
  pt(s: number, d = 0): Vec2 {
    const i = this.seg(s), a = this.nodes[i], b = this.nodes[i + 1], t = (s - a.s) / ((b.s - a.s) || 1);
    const A = this.off(a, d), B = this.off(b, d);
    return [A[0] + (B[0] - A[0]) * t, A[1] + (B[1] - A[1]) * t];
  }
  at(s: number, h: number, d = 0): Vec3 { const p = this.pt(s, d); return [p[0], h, p[1]]; }
  /** Straight frame over the chord s0..s1. */
  frame(s0: number, s1: number, d = 0) { return frameOn(this.pt(s0, d), this.pt(s1, d)); }
  /** Frame centred on s. */
  frameAt(s: number, d = 0): HeroFrame {
    const a = this.pt(Math.max(0, s - 0.3), d), b = this.pt(Math.min(this.len, s + 0.3), d), f = frameOn(a, b);
    return { ...f, o: this.pt(s, d), len: 0 };
  }
  ringAt(d = 0): Vec2[] { return (this.closed ? this.nodes.slice(0, -1) : this.nodes).map((nd) => this.off(nd, d)); }
  /** Nodes covering s0..s1. */
  slice(s0: number, s1: number): { s: number; at: (h: number, d: number) => Vec3 }[] {
    const out = [{ s: s0, at: (h: number, d: number) => this.at(s0, h, d) }];
    for (const nd of this.nodes) if (nd.s > s0 + 1e-3 && nd.s < s1 - 1e-3) out.push({ s: nd.s, at: (h, d) => { const p = this.off(nd, d); return [p[0], h, p[1]]; } });
    out.push({ s: s1, at: (h, d) => this.at(s1, h, d) });
    return out;
  }
  /** Sweep a (d, h) profile; it runs bottom to top on the outside. */
  sweep(m: HeroMesh, prof: Vec2[], s0 = 0, s1 = this.len) {
    const sl = this.slice(s0, s1);
    for (let i = 0; i < sl.length - 1; i++) for (let k = 0; k < prof.length - 1; k++) {
      const [d0, h0] = prof[k], [d1, h1] = prof[k + 1], A = sl[i], B = sl[i + 1];
      m.quad(A.at(h0, d0), B.at(h0, d0), B.at(h1, d1), A.at(h1, d1), [A.s, h0]);
    }
  }
  wall(m: HeroMesh, h0: number, h1: number, d = 0, s0 = 0, s1 = this.len) { this.sweep(m, [[d, h0], [d, h1]], s0, s1); }
  /** Smooth-shaded vertical band. */
  band(m: HeroMesh, h0: number, h1: number, d = 0, inward = false) {
    const pos: Vec3[] = [], nrm: Vec3[] = [], uv: Vec2[] = [], idx: number[] = [], g = inward ? -1 : 1;
    this.nodes.forEach((nd, i) => {
      const p = this.off(nd, d), n: Vec3 = [nd.n[0] * g, 0, nd.n[1] * g];
      pos.push([p[0], h0, p[1]], [p[0], h1, p[1]]); nrm.push(n, n); uv.push([nd.s, h0], [nd.s, h1]);
      if (i < this.nodes.length - 1) { const j = i * 2; if (inward) idx.push(j, j + 1, j + 3, j, j + 3, j + 2); else idx.push(j, j + 2, j + 3, j, j + 3, j + 1); }
    });
    m.raw(pos, nrm, uv, idx);
  }
  /** Arc length of the point nearest a world position. */
  near(p: Vec2) {
    let best = 1e9, bs = 0;
    for (let i = 0; i < this.nodes.length - 1; i++) {
      const a = this.nodes[i], b = this.nodes[i + 1], dx = b.p[0] - a.p[0], dz = b.p[1] - a.p[1], l2 = dx * dx + dz * dz || 1;
      const t = Math.max(0, Math.min(1, ((p[0] - a.p[0]) * dx + (p[1] - a.p[1]) * dz) / l2));
      const e = Math.hypot(a.p[0] + dx * t - p[0], a.p[1] + dz * t - p[1]);
      if (e < best) { best = e; bs = a.s + (b.s - a.s) * t; }
    }
    return bs;
  }
}

export interface Run { kind: 'side' | 'arc'; i: number; s0: number; s1: number; f: HeroFrame; path: Path }

/** Rounded polygon split into straight sides and arcs. Side i runs from corner i to corner i+1; arc i rounds corner i. */
export function rounded(corners: Vec2[], radii: number[], segs: number[]) {
  const n = corners.length, pts: Vec2[] = [], marks: { kind: 'side' | 'arc'; i: number; a: number; b: number }[] = [];
  const arcs = corners.map((c, i) => {
    const a = corners[(i + n - 1) % n], b = corners[(i + 1) % n];
    const f0 = frameOn(a, c), f1 = frameOn(c, b), ang = Math.acos(Math.max(-1, Math.min(1, f0.t[0] * f1.t[0] + f0.t[1] * f1.t[1])));
    const r = radii[i], tl = r * Math.tan(ang / 2);
    const st: Vec2 = [c[0] - f0.t[0] * tl, c[1] - f0.t[1] * tl], ctr: Vec2 = [st[0] - f0.n[0] * r, st[1] - f0.n[1] * r];
    const a0 = Math.atan2(f0.n[1], f0.n[0]); let da = Math.atan2(f1.n[1], f1.n[0]) - a0;
    while (da > Math.PI) da -= 2 * Math.PI; while (da < -Math.PI) da += 2 * Math.PI;
    const out: Vec2[] = [];
    for (let k = 0; k <= segs[i]; k++) { const g = a0 + (da * k) / segs[i]; out.push([ctr[0] + Math.cos(g) * r, ctr[1] + Math.sin(g) * r]); }
    return out;
  });
  for (let i = 0; i < n; i++) {
    const a = pts.length; pts.push(...arcs[i]);
    marks.push({ kind: 'arc', i, a, b: pts.length - 1 }, { kind: 'side', i, a: pts.length - 1, b: pts.length });
  }
  const path = new Path(pts, true);
  const runs: Run[] = marks.map((mk) => {
    const sub = path.nodes.slice(mk.a, mk.b + 1).map((nd) => nd.p);
    return { kind: mk.kind, i: mk.i, s0: path.nodes[mk.a].s, s1: path.nodes[mk.b].s, f: frameOn(sub[0], sub[sub.length - 1]), path: new Path(sub) };
  });
  return { path, runs };
}

export const BOX = SIDES.outer | SIDES.bottom;
export const ALL = SIDES.all;
export { at, frameOn, SIDES };
