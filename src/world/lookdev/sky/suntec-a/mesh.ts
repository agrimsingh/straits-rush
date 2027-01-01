// Collects every surface of the cluster into one indexed mesh.
import type { P2 } from './plan';
import type { Span } from './spec';

export type P3 = [number, number, number];

/** Finishes read by the material. */
export const K = { grid: 0, ribbon: 1, stone: 2, alu: 3, louvre: 4, roof: 5, strip: 6, stagger: 7, crown: 8, lobby: 9, beacon: 10, curtain: 11, slots: 12, parapet: 13 } as const;

export interface Shell { pos: Float32Array; nrm: Float32Array; uv: Float32Array; face: Float32Array; aux: Float32Array; idx: Uint32Array; tris: number; spans: Span[] }

export class Mesh {
  private pos: number[] = []; private nrm: number[] = []; private uv: number[] = []; private face: number[] = []; private aux: number[] = []; private idx: number[] = [];
  spans: Span[] = [];
  private f = [0, 0, 0, 0]; private a = [0, 0, 1, 0];
  private ox = 0; private oy = 0; private oz = 0; private c = 1; private s = 0;
  /** Places what follows in a tower's own frame. */
  at(x: number, y: number, z: number, rot: number) { this.ox = x; this.oy = y; this.oz = z; this.c = Math.cos(rot); this.s = Math.sin(rot); }
  set(kind: number, len = 0, cell = 0, pitch = 1, y0 = 0, y1 = 0, ao = 1, flag = 0) { this.f = [len, kind, cell, pitch]; this.a = [y0, y1, ao, flag]; return this; }
  private vert(p: P3, n: P3, uv: P2) {
    this.pos.push(this.ox + p[0] * this.c + p[2] * this.s, this.oy + p[1], this.oz - p[0] * this.s + p[2] * this.c);
    this.nrm.push(n[0] * this.c + n[2] * this.s, n[1], -n[0] * this.s + n[2] * this.c);
    this.uv.push(uv[0], uv[1]); this.face.push(...this.f); this.aux.push(...this.a);
  }
  /** Quad counter-clockwise seen from outside. */
  quad(p: P3[], uv?: P2[], n?: P3) {
    const N = n ?? normal(p[0], p[1], p[2]), o = this.pos.length / 3;
    const w = Math.hypot(p[1][0] - p[0][0], p[1][1] - p[0][1], p[1][2] - p[0][2]), h = Math.hypot(p[3][0] - p[0][0], p[3][1] - p[0][1], p[3][2] - p[0][2]);
    if (w < 1e-3 || h < 1e-3) return;
    const t = uv ?? [[0, p[0][1]], [w, p[1][1]], [w, p[2][1] === p[1][1] ? h : p[2][1]], [0, p[3][1] === p[0][1] ? h : p[3][1]]];
    for (let i = 0; i < 4; i++) this.vert(p[i], N, t[i]);
    this.idx.push(o, o + 1, o + 2, o, o + 2, o + 3);
  }
  /** Convex cap of a ring that runs counter-clockwise seen from above. */
  cap(r: P2[], y: number, up = true) {
    const o = this.pos.length / 3;
    for (const q of r) this.vert([q[0], y, q[1]], [0, up ? 1 : -1, 0], [q[0], q[1]]);
    for (let i = 1; i < r.length - 1; i++) up ? this.idx.push(o, o + i, o + i + 1) : this.idx.push(o, o + i + 1, o + i);
  }
  /** Upright box centred on x, z and turned by `ang`. */
  block(x: number, y: number, z: number, w: number, h: number, d: number, ang = 0, top = true) {
    const c = Math.cos(ang), s = Math.sin(ang);
    const r: P2[] = ([[-1, 1], [1, 1], [1, -1], [-1, -1]] as P2[]).map(([i, j]) => { const u = (i * w) / 2, v = (j * d) / 2; return [x + u * c - v * s, z + u * s + v * c]; });
    for (let i = 0; i < 4; i++) { const F = new Face(this, r[i], r[(i + 1) % 4]); F.rect(0, F.len, y, y + h); }
    if (top) this.cap(r, y + h);
    return r;
  }
  done(): Shell {
    return { pos: Float32Array.from(this.pos), nrm: Float32Array.from(this.nrm), uv: Float32Array.from(this.uv), face: Float32Array.from(this.face), aux: Float32Array.from(this.aux), idx: Uint32Array.from(this.idx), tris: this.idx.length / 3, spans: this.spans };
  }
}

function normal(a: P3, b: P3, c: P3): P3 {
  const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
  const n: P3 = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], l = Math.hypot(...n) || 1;
  return [n[0] / l, n[1] / l, n[2] / l];
}

/** A facade frame: t along a→b (left to right seen from outside), y up, d outward. */
export class Face {
  len: number; dir: P2; n: P2;
  /** Offset and scale from t to the texture's u. */
  u0 = 0; us = 1;
  constructor(readonly m: Mesh, readonly a: P2, readonly b: P2) {
    this.len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    this.dir = [(b[0] - a[0]) / this.len, (b[1] - a[1]) / this.len]; this.n = [-this.dir[1], this.dir[0]];
  }
  p(t: number, y: number, d = 0): P3 { return [this.a[0] + this.dir[0] * t + this.n[0] * d, y, this.a[1] + this.dir[1] * t + this.n[1] * d]; }
  rect(t0: number, t1: number, y0: number, y1: number, d = 0) {
    if (t1 - t0 < 0.01 || y1 - y0 < 0.01) return;
    const u0 = this.u0 + t0 * this.us, u1 = this.u0 + t1 * this.us;
    this.m.quad([this.p(t0, y0, d), this.p(t1, y0, d), this.p(t1, y1, d), this.p(t0, y1, d)], [[u0, y0], [u1, y0], [u1, y1], [u0, y1]], [this.n[0], 0, this.n[1]]);
  }
  top(t0: number, t1: number, y: number, d0: number, d1: number) { this.m.quad([this.p(t0, y, d1), this.p(t1, y, d1), this.p(t1, y, d0), this.p(t0, y, d0)], [[t0, d1], [t1, d1], [t1, d0], [t0, d0]]); }
  under(t0: number, t1: number, y: number, d0: number, d1: number) { this.m.quad([this.p(t0, y, d0), this.p(t1, y, d0), this.p(t1, y, d1), this.p(t0, y, d1)], [[t0, d0], [t1, d0], [t1, d1], [t0, d1]]); }
  /** Side face at t looking toward -t (s < 0) or +t. */
  side(t: number, s: number, y0: number, y1: number, d0: number, d1: number) {
    const [i, j] = s < 0 ? [d0, d1] : [d1, d0];
    this.m.quad([this.p(t, y0, i), this.p(t, y0, j), this.p(t, y1, j), this.p(t, y1, i)], [[i, y0], [j, y0], [j, y1], [i, y1]]);
  }
  /** Box standing out of the face. `parts`: 1 top, 2 bottom, 4 ends, 8 front. */
  box(t0: number, t1: number, y0: number, y1: number, d0: number, d1: number, parts = 15) {
    if (t1 - t0 < 0.01 || y1 - y0 < 0.01) return;
    if (parts & 8) this.rect(t0, t1, y0, y1, d1);
    if (parts & 1) this.top(t0, t1, y1, d0, d1);
    if (parts & 2) this.under(t0, t1, y0, d0, d1);
    if (parts & 4) { this.side(t0, -1, y0, y1, d0, d1); this.side(t1, 1, y0, y1, d0, d1); }
  }
}
