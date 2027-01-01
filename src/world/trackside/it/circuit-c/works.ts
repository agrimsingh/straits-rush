// Rigid circuit modules set one by one along a surveyed edge.
import { Frame, Mesh, Rng, S, UP, add, board, brake, chevron, cross, dot, norm, sub, unit, type Pic, type V } from './mesh';
import type { Flood } from './flood';
import type { Course } from './survey';

type Prof = [number, number][];

/** Layers appended after the first atlas. */
const X0 = 15;
export const BOARDS = 20;
export const anyBoard = (i: number): Pic => {
  i = ((i % BOARDS) + BOARDS) % BOARDS;
  if (i < 12) return board(i);
  const j = i - 12, v = (j % 2) * 0.5;
  return { layer: X0 + (j >> 1), u0: 0.004, v0: v + 0.006, u1: 0.996, v1: v + 0.494 };
};
/** 0 grey, 1 white paint, 2 red paint, 3 scraped grey, 4 tyres, 5 belt, 6 grey foam, 7 red foam. */
const skin = (i: number): Pic => { const v = (i % 4) * 0.25; return { layer: X0 + 4 + (i >> 2), u0: 0.004, v0: v + 0.006, u1: 0.996, v1: v + 0.244 }; };
const part = (p: Pic, u0: number, u1: number, v0 = 0, v1 = 1): Pic => {
  const U = (t: number) => p.u0 + (p.u1 - p.u0) * t, W = (t: number) => p.v1 + (p.v0 - p.v1) * t;
  return { layer: p.layer, u0: U(u0), u1: U(u1), v0: W(v1), v1: W(v0) };
};
export const arrow = (dir: number, pale: boolean): Pic => (pale ? { ...chevron(dir), layer: X0 + 6 } : chevron(dir));
export const marker = (i: number): Pic => ({ ...brake(i), layer: X0 + 6 });

export type Kind = 'wall' | 'impact' | 'rail' | 'parapet';
export interface Unit {
  a: number; b: number; side: number; kind: Kind;
  /** Metres the face stands off the collision line; negative is toward the road. */
  e: number;
  /** Depth of the body. */
  deep: number;
  /** Board on the face, and which slice of it this unit carries. */
  pic?: Pic; u0?: number; u1?: number;
  /** 0 plain, 1 white paint, 2 red paint. For impact blocks 1 is red. */
  paint: number;
  /** Fence height, 0 for none. */
  fence: number;
  /** Taper of the face at each end, in metres. */
  ta?: number; tb?: number;
  first?: boolean; last?: boolean;
  mark?: 'plate' | 'gate';
  i: number;
}
export interface Cue { s: number; side: number; pic: Pic; w: number; h: number; turn: number }
export interface Chunk { near: Mesh; far: Mesh; veil: Mesh }

const CONC = 0xb4b1ab, STEEL = 0x9a9ea2, DARK = 0x1b1b1c, ORANGE = 0xb85c2c, BK = 0.92;

/** A straight rigid body between two points of the edge. x runs downstream, z points into the road. */
class Body {
  o: V; f: V; n: V; len: number; slope: number; flip: boolean;
  constructor(A: V, B: V, inward: V, public ta = 0, public tb = 0) {
    const d = sub(B, A); this.len = Math.hypot(d[0], d[2]) || 1;
    this.o = A; this.f = [d[0] / this.len, 0, d[2] / this.len]; this.slope = d[1] / this.len;
    let n: V = [-this.f[2], 0, this.f[0]];
    if (dot(n, inward) < 0) n = [-n[0], 0, -n[2]];
    this.n = n;
    // Seen from the road, does x run to the right?
    this.flip = dot(cross(UP, n), this.f) < 0;
  }
  /** x along, y up, e back from the face. */
  p(x: number, y: number, e: number): V {
    const k = e + this.ta + (this.tb - this.ta) * (x / this.len);
    return [this.o[0] + this.f[0] * x - this.n[0] * k, this.o[1] + this.slope * x + y, this.o[2] + this.f[2] * x - this.n[2] * k];
  }
  u(t: number) { return this.flip ? 1 - t : t; }
}

export class Works {
  chunks = new Map<number, Chunk>();
  rng: Rng;
  private g!: Mesh; private v!: Mesh; private hi = true;
  constructor(readonly C: Course, readonly F: Flood, seed: number, readonly chunk = 120) { this.rng = new Rng(seed); }

  private use(s: number, side: number, hi: boolean, k = 1) {
    const c = Math.max(0, Math.floor((s - this.C.s0) / this.chunk));
    let q = this.chunks.get(c);
    if (!q) this.chunks.set(c, (q = { near: new Mesh(), far: new Mesh(), veil: new Mesh() }));
    this.g = hi ? q.near : q.far; this.v = q.veil; this.hi = hi;
    this.g.light = this.v.light = this.F.at(s, side, k);
    this.rng = new Rng(Math.round(s * 7) + (side > 0 ? 1 : 0));
  }
  private edge(s: number, side: number, e: number, h = 0) { return this.C.out(s, side, e, h + this.C.rise(s)); }

  /** Extrude a profile of [back, up] along the body. */
  private ext(B: Body, x0: number, x1: number, prof: Prof, ao: number[] = [], map?: [number, number, number, number], off = 0) {
    const g = this.g, acc = [0];
    for (let k = 1; k < prof.length; k++) acc.push(acc[k - 1]! + Math.hypot(prof[k]![0] - prof[k - 1]![0], prof[k]![1] - prof[k - 1]![1]));
    const tot = acc[acc.length - 1]! || 1;
    for (let k = 0; k < prof.length - 1; k++) {
      const [e0, y0] = prof[k]!, [e1, y1] = prof[k + 1]!, de = e1 - e0, dy = y1 - y0;
      const to: V = [B.n[0] * dy, de, B.n[2] * dy];
      let uv: number[];
      if (map) {
        const a = map[0] + (map[1] - map[0]) * B.u(0), b = map[0] + (map[1] - map[0]) * B.u(1);
        const c = map[2] + ((map[3] - map[2]) * acc[k]!) / tot, d = map[2] + ((map[3] - map[2]) * acc[k + 1]!) / tot;
        uv = [a, c, b, c, b, d, a, d];
      } else uv = [x0 + off, acc[k]!, x1 + off, acc[k]!, x1 + off, acc[k + 1]!, x0 + off, acc[k + 1]!];
      g.face(B.p(x0, y0, e0), B.p(x1, y0, e0), B.p(x1, y1, e1), B.p(x0, y1, e1), to, ao[k] ?? 1, ao[k + 1] ?? 1, uv);
    }
  }
  /** End face of a body. */
  private end(B: Body, x: number, dir: number, e0: number, e1: number, y0: number, y1: number, ao = 0.7) {
    this.g.face(B.p(x, y0, e0), B.p(x, y0, e1), B.p(x, y1, e1), B.p(x, y1, e0), [B.f[0] * dir, 0, B.f[2] * dir], ao, 1);
  }
  /** Chamfered corner between the face and an end. */
  private bevel(B: Body, x: number, dir: number, w: number, e: number, y0: number, y1: number) {
    const to: V = [B.n[0] + B.f[0] * dir, 0, B.n[2] + B.f[2] * dir];
    this.g.face(B.p(x - dir * w, y0, e), B.p(x, y0, e + w), B.p(x, y1, e + w), B.p(x - dir * w, y1, e), to, 0.7, 1);
  }
  private box(B: Body, x0: number, x1: number, y0: number, y1: number, e0: number, e1: number, ao = 0.8) {
    this.ext(B, x0, x1, [[e0, y0], [e0, y1], [e1, y1]], [ao, 1, 1]);
    this.end(B, x0, -1, e0, e1, y0, y1, ao); this.end(B, x1, 1, e0, e1, y0, y1, ao);
  }
  private shade(u: Unit, e: number, w = 0.9, k = 0.5) {
    const v = this.v, n = Math.max(1, Math.ceil((u.b - u.a) / 4));
    v.m(S.shade, 0, 1, k);
    for (let i = 0; i < n; i++) {
      const a = u.a + ((u.b - u.a) * i) / n, b = u.a + ((u.b - u.a) * (i + 1)) / n;
      v.quad(this.edge(a, u.side, e, 0.08), this.edge(b, u.side, e, 0.08), this.edge(b, u.side, e - w, 0.08), this.edge(a, u.side, e - w, 0.08), 1, 1, [0, 0, 1, 0, 1, 1, 0, 1]);
    }
  }

  unit(u: Unit) {
    for (const hi of [true, false]) {
      const m = (u.a + u.b) / 2;
      this.use(m, u.side, hi);
      const B = new Body(this.edge(u.a, u.side, u.e), this.edge(u.b, u.side, u.e), this.C.dir(m, -u.side), u.ta ?? 0, u.tb ?? 0);
      let fe = 0.4, fy = 1.05;
      switch (u.kind) {
        case 'wall': this.wall(B, u); fe = Math.min(0.42, u.deep - 0.16); break;
        case 'impact': this.impact(B, u); fe = u.deep - 0.14; fy = 1.0; break;
        case 'rail': this.rail(B, u); fe = 0.42; fy = 0.25; break;
        case 'parapet': this.parapet(B, u); fe = 0.36; fy = 0.95; break;
      }
      if (u.fence > 0) this.fence(u, u.e + fe, fy);
      if (hi) this.shade(u, u.e, u.kind === 'impact' ? 1.1 : 0.9, 0.5);
    }
  }

  // ---------------------------------------------------------------- precast concrete

  private wall(B: Body, u: Unit) {
    const g = this.g, r = this.rng, L = B.len, j = 0.018, top = 1.05 + r.r(-0.012, 0.012), o = r.r(0, 0.025), D = u.deep, k = r.r(0.93, 1.05);
    const pick = r.i(6), flip = r.f() < 0.5, off = r.r(0, 9);
    const face = (): void => {
      if (u.paint) g.image(skin(u.paint), (u.paint === 2 ? 0.95 : 0.8) * k);
      else g.unit(pick < 3 ? unit(pick) : pick < 5 ? skin(0) : unit(3), CONC, k);
    };
    const span = Math.min(1, L / 4), m0 = flip ? span : 0, m1 = flip ? 0 : span;
    const col = u.paint === 1 ? 0xc8c6c0 : u.paint === 2 ? 0x9a4a42 : CONC;
    const x0 = j, x1 = L - j;
    if (!this.hi) {
      if (u.pic) { g.image(u.pic, BK); this.ext(B, 0, L, [[0, 0.1], [0.02, top]], [0.8, 1], [u.u0 ?? 0, u.u1 ?? 1, 0, 1]); }
      else { face(); this.ext(B, 0, L, [[0.02, -0.2], [0.08, top]], [0.7, 1], [m0, m1, 0, 1]); }
      g.m(S.conc, col, k); this.ext(B, 0, L, [[0.08, top], [D - 0.12, top], [D, -0.3]]);
      return;
    }
    const w = 0.03;
    // Face with its own photograph, between chamfered ends.
    face();
    this.ext(B, x0 + w, x1 - w, [[o + 0.02, 0.13], [o + 0.07, 0.26], [o + 0.09, top - 0.05]], [0.78, 0.92, 1], [m0, m1, 0.1, 1]);
    g.m(S.conc, col, k);
    this.bevel(B, x0, -1, w, o + 0.07, 0.13, top - 0.05); this.bevel(B, x1, 1, w, o + 0.07, 0.13, top - 0.05);
    this.ext(B, x0, x1, [[o + 0.09, top - 0.05], [o + 0.13, top], [D - 0.16, top], [D - 0.12, top - 0.05], [D, -0.4]], [1, 1, 1, 1, 0.6], undefined, off);
    // Foot with two forklift slots.
    const cuts = [x0, L * 0.25 - 0.16, L * 0.25 + 0.16, L * 0.75 - 0.16, L * 0.75 + 0.16, x1];
    for (let i = 0; i < 5; i++) {
      if (i % 2) {
        g.m(S.flat, DARK); this.ext(B, cuts[i]!, cuts[i + 1]!, [[o + 0.22, -0.2], [o + 0.22, 0.13]]);
        g.m(S.conc, col, k * 0.6); this.end(B, cuts[i]!, 1, o, o + 0.22, -0.1, 0.13); this.end(B, cuts[i + 1]!, -1, o, o + 0.22, -0.1, 0.13);
      } else { g.m(S.conc, col, k * 0.82); this.ext(B, cuts[i]!, cuts[i + 1]!, [[o, -0.4], [o, 0.1], [o + 0.02, 0.13]], [0.55, 0.72, 0.78], undefined, off); }
    }
    g.m(S.flat, DARK); this.ext(B, x1 - 0.01, L + j + 0.01, [[o + 0.12, -0.2], [o + 0.16, top - 0.06], [D - 0.14, top - 0.06], [D - 0.04, -0.2]]);
    // Steel link plate over the joint.
    g.m(S.galv, 0x6c7074); this.box(B, L - 0.14, L + 0.14, top - 0.01, top + 0.02, o + 0.16, o + 0.28);
    if (u.first) { g.m(S.conc, col, k); this.end(B, x0, -1, o + 0.04, D - 0.05, -0.3, top - 0.03); }
    if (u.last) { g.m(S.conc, col, k); this.end(B, x1, 1, o + 0.04, D - 0.05, -0.3, top - 0.03); }
    if (u.mark === 'gate') {
      // Orange padding at a marshal opening.
      g.m(S.foam, ORANGE, 0.9);
      this.ext(B, x0, x0 + 1.2, [[-0.03, 0.04], [-0.03, 0.98], [0.02, 1.07], [D - 0.14, 1.07]], [0.7, 1, 1, 1]);
      this.end(B, x0 + 1.2, 1, -0.03, 0.12, 0.04, 1.0);
      g.m(S.flat, 0x2a2a2a); this.ext(B, x0 + 0.57, x0 + 0.63, [[-0.04, 0.04], [-0.04, 0.98], [0.02, 1.08], [D - 0.14, 1.08]]);
      return;
    }
    if (u.pic) this.panel(B, u, 0.03, L - 0.03, -0.02, 0.2, 1.0);
  }

  /** Framed board standing off the wall, with a capping rail and clamp strips. */
  private panel(B: Body, u: Unit, x0: number, x1: number, e: number, y0: number, y1: number) {
    // A board shared by two short units runs on across their joint.
    const g = this.g, split = u.u0 !== undefined, jit = this.rng.r(-0.008, 0.008), kj = this.rng.r(0.96, 1.03);
    const o = split ? e : e + jit, k = split ? BK : BK * kj;
    const lo = (u.u0 ?? 0) > 0, hi = (u.u1 ?? 1) < 1, ja = B.flip ? hi : lo, jb = B.flip ? lo : hi;
    if (ja) x0 = -0.01; if (jb) x1 = B.len + 0.01;
    g.m(S.flat, 0x26272a); this.ext(B, x0, x1, [[o + 0.14, y0 - 0.02], [o + 0.005, y0 - 0.02]], [0.6, 0.7]);
    if (!ja) this.end(B, x0, -1, o, o + 0.14, y0 - 0.02, y1); if (!jb) this.end(B, x1, 1, o, o + 0.14, y0 - 0.02, y1);
    g.image(u.pic!, k); this.ext(B, ja ? x0 : x0 + 0.02, jb ? x1 : x1 - 0.02, [[o, y0], [o + 0.03, y1]], [0.84, 1], [u.u0 ?? 0, u.u1 ?? 1, 0, 1]);
    g.m(S.galv, 0x80848a);
    this.ext(B, x0 - 0.01, x1 + 0.01, [[o + 0.03, y1 - 0.01], [o - 0.01, y1 - 0.01], [o - 0.01, y1 + 0.04], [o + 0.2, y1 + 0.04]], [0.6, 0.9, 1, 1]);
    if (!ja) this.ext(B, x0, x0 + 0.035, [[o - 0.012, y0], [o + 0.018, y1]]);
    if (!jb) this.ext(B, x1 - 0.035, x1, [[o - 0.012, y0], [o + 0.018, y1]]);
  }

  // ---------------------------------------------------------------- energy-absorbing blocks

  private impact(B: Body, u: Unit) {
    const g = this.g, r = this.rng, L = B.len, D = u.deep, n = Math.max(1, Math.round(L / 1.5)), w = L / n, red = u.paint === 1;
    const H = 1.12, fd = Math.min(0.58, D * 0.6), col = red ? 0xa8322a : 0xb4b4b0;
    if (!this.hi) {
      if (u.pic) { g.image(u.pic, BK); this.ext(B, 0, L, [[0, 0.05], [0, H]], [0.8, 1], [u.u0 ?? 0, u.u1 ?? 1, 0, 1]); }
      else { g.m(S.foam, col); this.ext(B, 0, L, [[0, -0.1], [0, H]], [0.7, 1]); }
      g.m(S.foam, col); this.ext(B, 0, L, [[0, H], [fd, H]]);
      g.m(S.foam, 0xa0281f); this.ext(B, 0, L, [[fd, H], [D, H + 0.06]]);
      return;
    }
    const body: Prof = [[0.05, -0.1], [0, 0.1], [0, 0.34], [0.045, 0.38], [0, 0.42], [0, 0.7], [0.045, 0.74], [0, 0.78], [0, H - 0.1], [0.07, H], [fd, H]];
    const ao = [0.55, 0.75, 0.95, 0.5, 0.95, 1, 0.5, 1, 1, 1, 1];
    for (let i = 0; i < n; i++) {
      const x0 = i * w + 0.02, x1 = x0 + w - 0.04, c = 0.07, k = r.r(0.92, 1.04), t = r.r(0, 0.6);
      g.image(part(skin(red ? 7 : 6), t, t + 0.38), (red ? 1.0 : 0.85) * k);
      this.ext(B, x0 + c, x1 - c, body.slice(0, 9), ao, [0, 1, 0, 1]);
      g.m(S.foam, col, k * 0.95);
      this.ext(B, x0 + c, x1 - c, body.slice(8));
      this.bevel(B, x0, -1, c, 0, 0.02, H - 0.06); this.bevel(B, x1, 1, c, 0, 0.02, H - 0.06);
      this.end(B, x0, -1, c, fd, 0, H - 0.04, 0.5); this.end(B, x1, 1, c, fd, 0, H - 0.04, 0.5);
      this.ext(B, x0, x0 + c, [[c, H - 0.04], [fd, H - 0.04]]); this.ext(B, x1 - c, x1, [[c, H - 0.04], [fd, H - 0.04]]);
      // Strap over the top.
      g.m(S.flat, 0x303236); const m = (x0 + x1) / 2;
      this.ext(B, m - 0.03, m + 0.03, [[-0.012, H - 0.3], [-0.012, H - 0.1], [0.065, H + 0.012], [fd, H + 0.012]]);
      // Second row behind, always red.
      if (D - fd > 0.2) {
        g.m(S.foam, 0xa0281f, r.r(0.9, 1.05));
        this.ext(B, x0, x1, [[fd + 0.02, H - 0.2], [fd + 0.02, H], [fd + 0.08, H + 0.08], [D - 0.05, H + 0.08], [D, -0.3]], [0.7, 1, 1, 1, 0.6]);
      }
      g.m(S.flat, DARK); this.ext(B, x1 - 0.02, x1 + 0.06, [[0.15, 0], [0.15, H - 0.05], [D - 0.1, H]]);
    }
    if (u.pic) {
      const lo = (u.u0 ?? 0) > 0, hi = (u.u1 ?? 1) < 1, a = (B.flip ? hi : lo) ? -0.01 : 0.1, b = (B.flip ? lo : hi) ? L + 0.01 : L - 0.1;
      g.m(S.flat, 0x26272a); this.ext(B, a, b, [[-0.02, 0.14], [-0.02, 1.0]]);
      g.image(u.pic, BK); this.ext(B, a < 0 ? a : a + 0.03, b > L ? b : b - 0.03, [[-0.03, 0.17], [-0.03, 0.97]], [0.85, 1], [u.u0 ?? 0, u.u1 ?? 1, 0, 1]);
    }
  }

  // ---------------------------------------------------------------- steel guard rail

  private rail(B: Body, u: Unit) {
    const g = this.g, L = B.len, off = u.a;
    g.m(S.conc, 0xa8a6a0); this.ext(B, 0, L, [[0.1, -0.5], [0.1, 0.22], [0.14, 0.26], [u.deep, 0.26], [u.deep, -0.6]], [0.6, 0.9, 1, 1, 0.6], undefined, off);
    const beam: Prof = [[0.07, 0], [0, 0.05], [0, 0.1], [0.075, 0.16], [0, 0.22], [0, 0.27], [0.07, 0.32]];
    for (const y of [0.34, 0.72]) {
      g.m(S.galv, 0xa8acb0);
      if (this.hi) {
        this.ext(B, 0, L, beam.map(([e, h]) => [e, h + y]), [0.7, 1, 1, 0.5, 1, 1, 1], undefined, off);
        this.ext(B, 0, L, [[0.07, y + 0.32], [0.1, y + 0.16], [0.07, y]]);
      } else this.ext(B, 0, L, [[0.02, y], [0.02, y + 0.32]], [0.8, 1]);
    }
    if (this.hi) {
      g.m(S.galv, 0x8a8e92);
      for (const x of [0.05, L / 2]) { this.box(B, x - 0.06, x + 0.06, 0.26, 1.08, 0.2, 0.34); for (const y of [0.42, 0.8]) this.box(B, x - 0.05, x + 0.05, y, y + 0.16, 0.09, 0.2, 0.6); }
      if (u.i % 2) { g.m(S.glow, 0xffa040, 1, 1.4); this.ext(B, L / 2 - 0.06, L / 2 + 0.06, [[0.05, 0.86], [0.05, 0.91]]); }
    }
    if (u.pic) {
      if (this.hi) this.panel(B, u, 0.05, L - 0.05, -0.05, 0.3, 1.06);
      else { g.image(u.pic, BK); this.ext(B, 0, L, [[-0.03, 0.3], [-0.03, 1.06]], [0.8, 1], [u.u0 ?? 0, u.u1 ?? 1, 0, 1]); }
    }
  }

  // ---------------------------------------------------------------- bridge parapet

  private parapet(B: Body, u: Unit) {
    const g = this.g, L = B.len, k = this.rng.r(0.92, 1.04), col = 0xc0bfbb, j = this.hi ? 0.02 : 0;
    g.unit(unit([4, 5, 0, 4, 3, 5][u.i % 6]!), col, k);
    this.ext(B, j, L - j, [[0, -0.5], [0, 0.14], [0.12, 0.32], [0.18, 0.9]], [0.6, 0.8, 0.95, 1], [0, 1, 0, 1]);
    g.m(S.pale, col, k); this.ext(B, j, L - j, [[0.18, 0.9], [0.22, 0.95], [0.5, 0.95], [0.54, 0.9], [0.56, -0.8]], [1, 1, 1, 1, 0.6], undefined, u.a);
    if (this.hi) {
      g.m(S.flat, DARK); this.ext(B, L - j, L + j, [[0.05, -0.3], [0.24, 0.9], [0.5, 0.9]]);
      if (u.i % 2) { g.m(S.glow, 0xffa040, 1, 1.4); this.ext(B, L / 2 - 0.08, L / 2 + 0.08, [[0.165, 0.8], [0.172, 0.87]]); }
      if (u.first) { g.m(S.pale, col, k); this.end(B, j, -1, 0.05, 0.52, -0.5, 0.92); }
      if (u.last) { g.m(S.pale, col, k); this.end(B, L - j, 1, 0.05, 0.52, -0.5, 0.92); }
    }
    if (u.pic) {
      if (this.hi) this.panel(B, u, 0.06, L - 0.06, -0.03, 0.18, 0.92);
      else { g.image(u.pic, BK); this.ext(B, 0, L, [[-0.02, 0.18], [-0.02, 0.92]], [0.8, 1], [u.u0 ?? 0, u.u1 ?? 1, 0, 1]); }
    }
  }

  // ---------------------------------------------------------------- debris fence

  private fence(u: Unit, e: number, y0: number) {
    const g = this.g, H = u.fence, T = H + 0.6, c = 0.55, { a, b, side } = u;
    const P = (s: number, k: number, de = 0): V => (k === 0 ? this.edge(s, side, e + de, y0) : k === 1 ? this.edge(s, side, e + de, H) : this.edge(s, side, e + de - c, T));
    g.m(S.galv, 0x8a8e92);
    // A post every 4 m; short units on bends share them.
    const post = (s: number) => {
      if (!this.hi) { g.bar(P(s, 0), P(s, 1), 0.07, 3); g.bar(P(s, 1), P(s, 2), 0.06, 3); return; }
      g.bar(P(s, 0), P(s, 1), 0.065, 4, 0.8); g.bar(P(s, 1), P(s, 2), 0.052, 4);
      const f = new Frame(P(s, 0), -this.C.dir(s, side)[0], -this.C.dir(s, side)[2]);
      g.box(f, -0.16, -0.01, -0.1, 0.16, 0.04, 0.1);
      for (const y of [y0 + (H - y0) * 0.36, y0 + (H - y0) * 0.68]) g.box(f, -0.08, y - y0 - 0.03, 0.03, 0.08, y - y0 + 0.03, 0.1);
    };
    const own = b - a > 3 || u.i % 2 === 0 || u.first;
    if (own) post(a);
    if (u.last) post(b);
    g.bar(P(a, 2), P(b, 2), 0.03, this.hi ? 4 : 3);
    if (this.hi) {
      g.bar(P(a, 1), P(b, 1), 0.022, 3);
      for (const y of [y0 + 0.12, y0 + (H - y0) * 0.36, y0 + (H - y0) * 0.68]) g.bar(this.edge(a, side, e - 0.07, y), this.edge(b, side, e - 0.07, y), 0.013, 3);
      this.v.m(S.mesh, 0x7c7f82);
      this.v.quad(P(a, 0, -0.06), P(b, 0, -0.06), P(b, 1, -0.06), P(a, 1, -0.06), 1, 1, [a, y0, b, y0, b, H, a, H]);
      this.v.quad(P(a, 1, -0.06), P(b, 1, -0.06), P(b, 2, -0.06), P(a, 2, -0.06), 1, 1, [a, H, b, H, b, H + 0.8, a, H + 0.8]);
    }
    if (!own || !this.hi) return;
    const d = this.C.dir(a, side), f = new Frame(this.edge(a, side, e - 0.1), -d[0], -d[2]);
    if (u.mark === 'plate') { g.m(S.flat, 0xa8231c); g.box(f, -0.15, H - 1.0, 0, 0.15, H - 0.6, 0.04); }
  }

  /** Frame on the edge turned part of the way toward oncoming cars. */
  private toward(s: number, side: number, e: number, turn: number) {
    const p = this.edge(s, side, e), d = this.C.dir(s, -side), back = norm(sub(this.C.p(s - 30, 0), p));
    return new Frame(p, d[0] * (1 - turn) + back[0] * turn, d[2] * (1 - turn) + back[2] * turn);
  }

  // ---------------------------------------------------------------- cues

  cue(c: Cue, e: number) {
    for (const hi of [true, false]) {
      this.use(c.s, c.side, hi, 1.2);
      const g = this.g, w = c.w / 2, y = 1.38;
      // Keep the inner corner of a turned board off the road.
      const probe = this.toward(c.s, c.side, e, c.turn), d = this.C.dir(c.s, c.side);
      const reach = Math.abs(dot(probe.x, d)) * w;
      // The whole board stays in front of the fence line e.
      const f = this.toward(c.s, c.side, e - 0.2 - reach, c.turn);
      g.m(S.flat, 0x202124); g.box(f, -w - 0.06, y - 0.06, -0.08, w + 0.06, y + c.h + 0.06, 0, 1, true);
      g.image(c.pic, 0.85, 0.14); g.panel(f, -w, y, w, y + c.h, 0.012);
      if (hi) { g.m(S.galv, STEEL); for (const x of [-w * 0.6, w * 0.6]) g.bar(f.p(x, 0.9, -0.12), f.p(x, y + c.h, -0.12), 0.04, 4); }
      if (c.w > 2) { g.m(S.glow, 0xffa020, 1, 4); g.box(f, -0.09, y + c.h + 0.06, -0.08, 0.09, y + c.h + 0.22, 0.04); }
    }
  }

  // ---------------------------------------------------------------- divider over a grind rail

  divider(s0: number, s1: number, d: number) {
    const n = Math.max(2, Math.round((s1 - s0) / 3)), U = (s1 - s0) / n;
    for (let i = 0; i < n; i++) for (const hi of [true, false]) {
      const a = s0 + i * U, b = a + U, m = (a + b) / 2, end = i === 0 || i === n - 1;
      this.use(m, 0, hi);
      const g = this.g, k = this.rng.r(0.92, 1.05);
      const taper = (s: number) => Math.min(1, 0.5 + Math.min(s - s0, s1 - s) / 5);
      const at = (s: number, o: number, h: number) => this.C.p(s, d + o * taper(s), h);
      const prof: Prof = hi ? [[0.4, -0.1], [0.4, 0.1], [0.36, 0.14], [0.24, 0.15], [0.16, 0.34], [0.13, 0.37]] : [[0.4, -0.1], [0.38, 0.13], [0.13, 0.37]];
      const ao = hi ? [0.6, 0.85, 1, 0.75, 1, 1] : [0.7, 0.9, 1];
      const u0 = a + 0.02, u1 = b - 0.02;
      for (const sd of [1, -1]) {
        const dir = this.C.dir(m, sd), Q = (s: number, p: [number, number]) => at(s, sd * p[0], p[1]);
        for (let q = 0; q < prof.length - 1; q++) {
          const A = prof[q]!, B = prof[q + 1]!, to: V = [dir[0] * (B[1] - A[1]), A[0] - B[0], dir[2] * (B[1] - A[1])];
          const main = hi ? q === 3 || q === 0 : q === 1;
          if (main) {
            if (end) g.image(unit(7), 0.8); else g.unit(unit(6), 0xb8b4ae, k);
            g.face(Q(u0, A), Q(u1, A), Q(u1, B), Q(u0, B), to, ao[q]!, ao[q + 1]!, hi && q === 0 ? [0, 0, 1, 0, 1, 0.3, 0, 0.3] : [0, 0.3, 1, 0.3, 1, 1, 0, 1]);
          } else { g.m(S.conc, 0xb0ada8, k); g.face(Q(u0, A), Q(u1, A), Q(u1, B), Q(u0, B), to, ao[q]!, ao[q + 1]!, [u0, q, u1, q, u1, q + 0.15, u0, q + 0.15]); }
        }
        g.m(S.galv, 0xb4b8bc); g.face(at(a, sd * 0.1, 0.37), at(b, sd * 0.1, 0.37), at(b, sd * 0.08, 0.43), at(a, sd * 0.08, 0.43), dir, 0.7, 1);
        g.m(S.glow, 0x7a58e8, 1, 1.3);
        g.face(at(m - 0.9, sd * 0.106, 0.378), at(m + 0.9, sd * 0.106, 0.378), at(m + 0.9, sd * 0.092, 0.422), at(m - 0.9, sd * 0.092, 0.422), dir);
        if (hi) { this.v.m(S.shade, 0, 1, 0.55); this.v.quad(at(a, sd * 0.38, 0.07), at(b, sd * 0.38, 0.07), at(b, sd * 1.0, 0.07), at(a, sd * 1.0, 0.07), 1, 1, [0, 0, 1, 0, 1, 1, 0, 1]); }
      }
      g.m(S.conc, 0xb0ada8, k); g.face(at(u0, -0.13, 0.37), at(u1, -0.13, 0.37), at(u1, 0.13, 0.37), at(u0, 0.13, 0.37), UP);
      g.m(S.galv, 0xb4b8bc); g.face(at(a, -0.08, 0.43), at(b, -0.08, 0.43), at(b, 0.08, 0.43), at(a, 0.08, 0.43), UP, 1, 1, [a, 0, b, 0, b, 0.16, a, 0.16]);
      g.m(S.glow, 0x7a58e8, 1, 1.0); g.face(at(m - 0.9, -0.035, 0.436), at(m + 0.9, -0.035, 0.436), at(m + 0.9, 0.035, 0.436), at(m - 0.9, 0.035, 0.436), UP);
      if (end) {
        const s = i === 0 ? u0 : u1, f = this.C.fwd(s), to: V = i === 0 ? [-f[0], 0, -f[2]] : f;
        g.image(unit(7), 0.8);
        g.face(at(s, -0.4, -0.05), at(s, 0.4, -0.05), at(s, 0.4, 0.14), at(s, -0.4, 0.14), to, 0.8, 1, [0, 0, 0.4, 0, 0.4, 0.5, 0, 0.5]);
        g.face(at(s, -0.24, 0.14), at(s, 0.24, 0.14), at(s, 0.14, 0.4), at(s, -0.14, 0.4), to, 1, 1, [0, 0, 0.3, 0, 0.3, 1, 0, 1]);
        if (i === 0) {
          const p = at(s + 0.5, 0, 0.43);
          g.m(S.flat, DARK); g.bar(p, add(p, UP, 0.06), 0.1, 8);
          g.m(S.glow, 0x7a58e8, 1, 1.6); g.bar(add(p, UP, 0.06), add(p, UP, 0.16), 0.08, 8, 1, 0.06);
        }
      }
    }
  }
}
