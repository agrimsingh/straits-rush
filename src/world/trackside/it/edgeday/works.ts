// Rigid race-edge modules set one by one along a surveyed edge.
import { Geo } from '../../geo';
import type { Module } from '../street-b/kit';
import { Frame, K, Mesh, Rng, Shade, UP, add, cell, cross, dot, len, norm, sub, type Pic, type V } from './mesh';
import type { Kind } from './plan';
import type { Course } from './survey';

type Prof = [number, number][];

export interface Unit {
  a: number; b: number; side: number; kind: Kind; i: number;
  /** Metres the face stands off the collision line. */
  e: number;
  deep: number;
  /** Board on the face and the slice of it this unit carries. */
  pic?: Pic; u0?: number; u1?: number;
  /** Atlas cell of the bare face, and the colour that goes with it. */
  skin: number; col: number;
  /** Tyre walls: faced with belting. */
  belt?: boolean;
  /** Fence height, 0 for none. */
  fence: number;
  /** Metres the fence stands behind the wall at each end of the unit, to leave room for cue boards. */
  setback?: [number, number];
  /** Open edges: height of the top rail. */
  top?: number;
  first?: boolean; last?: boolean;
  /** This unit starts or ends a run of fence. */
  f0?: boolean; f1?: boolean;
  mark?: 'gate' | 'plate';
  /** A sill without its post, for short pieces of a tight turn. */
  bare?: boolean;
  /** The fence is posts and cables only. */
  cables?: boolean;
}
export interface Cue { s: number; side: number; pic: Pic; w: number; h: number; turn: number; e: number; y: number; /** Hung on the track face of a fence. */ hung?: boolean; /** Stays exactly at `e`. */ fixed?: boolean; /** Stands on its own ground, facing (fx, fz). */ at?: { o: V; fx: number; fz: number } }
export interface Chunk { near: Mesh; far: Mesh; shade: Shade; fence: Geo }

export const arrow = (dir: number) => cell(24 + (dir > 0 ? 1 : 0));
export const one = (dir: number) => { const i = dir > 0 ? 1 : 0; return cell(27, i / 4, (i + 1) / 4); };
export const marker = (i: number) => cell(26, i / 4, (i + 1) / 4);
/** Where the catch fence stands behind each kind of barrier. */
export const fenceOff = (u: Unit, k = 0) => u.e + (u.setback ? u.deep + u.setback[k]! : u.kind === 'wall' ? 0.4 : u.deep + 0.12);

const STEEL = 0xa4a8ac, DARK = 0x242527, ORANGE = 0xb8693a, TYRE = 0x2e2e30;
const lin = (h: number): V => [(((h >> 16) & 255) / 255) ** 2.2, (((h >> 8) & 255) / 255) ** 2.2, ((h & 255) / 255) ** 2.2];

/** Bars of the shared fence material, spaced `pitch` metres along a to b. */
function bars(g: Geo, a: V, b: V, c: V, d: V, pitch: number, col: V, min: number, u0: number) {
  const ab = sub(b, a), ad = sub(d, a), k = 0.14 / pitch, w = len(ab) * k, h = len(ad) * k;
  const n = norm(cross(ab, ad)), m = [2, min, 0, 0], z = [0, 0, 0, 0], o = u0 * k;
  const i = g.raw(a, n, o, 0, col, m, z);
  g.raw(b, n, o + w, 0, col, m, z); g.raw(c, n, o + w, h, col, m, z); g.raw(d, n, o, h, col, m, z);
  g.idx.push(i, i + 1, i + 2, i, i + 2, i + 3);
}

/** The line units are set along. */
export type Edge = Pick<Course, 's0' | 'out' | 'dir' | 'p'>;

/** A straight rigid body between two points of the edge. x runs downstream, n points into the road. */
class Body {
  o: V; f: V; n: V; len: number; slope: number; flip: boolean;
  constructor(A: V, B: V, inward: V) {
    const d = sub(B, A); this.len = Math.hypot(d[0], d[2]) || 1;
    this.o = A; this.f = [d[0] / this.len, 0, d[2] / this.len]; this.slope = d[1] / this.len;
    let n: V = [-this.f[2], 0, this.f[0]];
    if (dot(n, inward) < 0) n = [-n[0], 0, -n[2]];
    this.n = n;
    this.flip = dot(cross(UP, n), this.f) < 0;
  }
  /** x along, y up, e back from the face. */
  p(x: number, y: number, e: number): V {
    return [this.o[0] + this.f[0] * x - this.n[0] * e, this.o[1] + this.slope * x + y, this.o[2] + this.f[2] * x - this.n[2] * e];
  }
  u(t: number) { return this.flip ? 1 - t : t; }
}

export class Works {
  chunks = new Map<number, Chunk>();
  rng = new Rng(1);
  private g!: Mesh; private c!: Chunk; private hi = true;
  /** Ground height relative to the road at `e` metres outside the edge. */
  constructor(public C: Edge, readonly dy: (s: number, side: number, e: number) => number, readonly mods: Record<string, Module>, readonly chunk = 80) {}

  /** While set, the next units go into this chunk. */
  into: number | null = null;
  private use(s: number, side: number, hi: boolean) {
    const c = this.into ?? Math.max(0, Math.floor((s - this.C.s0) / this.chunk));
    let q = this.chunks.get(c);
    if (!q) this.chunks.set(c, (q = { near: new Mesh(), far: new Mesh(), shade: new Shade(), fence: new Geo() }));
    this.c = q; this.g = hi ? q.near : q.far; this.hi = hi;
    this.g.base = this.edge(s, side, 0)[1];
    this.rng = new Rng(Math.round(s * 7) * 2 + (side > 0 ? 1 : 0));
  }
  edge(s: number, side: number, e: number, h = 0) { return this.C.out(s, side, e, h + this.dy(s, side, e)); }

  /** Extrude a profile of [back, up] along the body. */
  private ext(B: Body, x0: number, x1: number, prof: Prof, ao: number[] = [], map?: [number, number, number, number], off = 0) {
    const g = this.g, acc = [0];
    for (let k = 1; k < prof.length; k++) acc.push(acc[k - 1]! + Math.hypot(prof[k]![0] - prof[k - 1]![0], prof[k]![1] - prof[k - 1]![1]));
    const tot = acc[acc.length - 1]! || 1;
    if (!map && g.pic) map = [0, Math.min(1, (x1 - x0) / 4), 0.3, 0.3 + Math.min(0.7, tot)];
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
  private end(B: Body, x: number, dir: number, e0: number, e1: number, y0: number, y1: number, ao = 0.7) {
    const w = Math.min(1, (e1 - e0) / 4);
    this.g.face(B.p(x, y0, e0), B.p(x, y0, e1), B.p(x, y1, e1), B.p(x, y1, e0), [B.f[0] * dir, 0, B.f[2] * dir], ao, 1, this.g.pic ? [0.3, 0.1, 0.3 + w, 0.1, 0.3 + w, 0.9, 0.3, 0.9] : undefined);
  }
  private bevel(B: Body, x: number, dir: number, w: number, e: number, y0: number, y1: number) {
    const to: V = [B.n[0] + B.f[0] * dir, 0, B.n[2] + B.f[2] * dir];
    this.g.face(B.p(x - dir * w, y0, e), B.p(x, y0, e + w), B.p(x, y1, e + w), B.p(x - dir * w, y1, e), to, 0.7, 1);
  }
  private box(B: Body, x0: number, x1: number, y0: number, y1: number, e0: number, e1: number, ao = 0.8) {
    this.ext(B, x0, x1, [[e0, y0], [e0, y1], [e1, y1]], [ao, 1, 1]);
    this.end(B, x0, -1, e0, e1, y0, y1, ao); this.end(B, x1, 1, e0, e1, y0, y1, ao);
  }

  unit(u: Unit) {
    for (const hi of [true, false]) {
      const m = (u.a + u.b) / 2;
      this.use(m, u.side, hi);
      const B = new Body(this.edge(u.a, u.side, u.e), this.edge(u.b, u.side, u.e), this.C.dir(m, -u.side));
      let fy = 1.0, shade = 0.55;
      switch (u.kind) {
        case 'wall': this.wall(B, u); break;
        case 'tyres': this.tyres(B, u); fy = 0.2; break;
        case 'bars': this.barred(B, u); shade = 0.35; break;
        case 'tube': this.tube(B, u); shade = 0.35; break;
        case 'crowd': this.crowd(B, u); shade = 0.3; break;
        case 'sill': this.sill(B, u); shade = 0.45; break;
        default: { const never: never = u.kind; throw new Error(never); }
      }
      if (u.fence > 0) this.fence(u, fenceOff(u), u.setback ? 0.2 : fy, fenceOff(u, 1));
      if (hi) {
        const mid = u.e + u.deep / 2;
        this.c.shade.run(this.edge(u.a, u.side, mid), this.edge(u.b, u.side, mid), this.C.dir(m, u.side), u.deep / 2 + (shade < 0.5 ? 0.35 : 0.6), shade);
      }
    }
  }

  // ---------------------------------------------------------------- precast concrete

  private wall(B: Body, u: Unit) {
    const g = this.g, r = this.rng, L = B.len, j = 0.025, top = 1.04 + r.r(-0.012, 0.012), o = r.r(0, 0.025), D = u.deep, k = r.r(0.93, 1.03);
    const flip = r.f() < 0.5, span = Math.min(1, L / 4), m0 = flip ? span : 0, m1 = flip ? 0 : span;
    const face = cell(u.skin), col = u.col;
    const x0 = j, x1 = L - j;
    if (!this.hi) {
      if (u.pic) { g.image(u.pic); this.ext(B, 0, L, [[0, 0.08], [0.03, top]], [0.8, 1], [u.u0 ?? 0, u.u1 ?? 1, 0, 1]); }
      else { g.image(face, k, K.conc); this.ext(B, 0, L, [[0.02, -0.1], [0.06, top]], [0.7, 1], [m0, m1, 0, 1]); }
      g.m(K.conc, col, k); this.ext(B, 0, L, [[0.05, top], [D - 0.2, top], [D, -0.2]]);
      return;
    }
    const w = 0.05;
    g.image(face, k, K.conc);
    this.ext(B, x0 + w, x1 - w, [[o + 0.02, 0.13], [o + 0.09, 0.3], [o + 0.13, top - 0.06]], [0.72, 0.92, 1], [m0, m1, 0.05, 1]);
    // Top and sloping back keep the same photograph.
    this.ext(B, x0, x1, [[o + 0.13, top - 0.06], [o + 0.18, top], [D - 0.22, top], [D - 0.18, top - 0.05], [D, -0.3]], [1, 1, 1, 1, 0.6], [m0, m1, 0.35, 1]);
    g.m(K.conc, col, k * 0.92);
    this.bevel(B, x0, -1, w, o + 0.1, 0.2, top - 0.06); this.bevel(B, x1, 1, w, o + 0.1, 0.2, top - 0.06);
    // Foot with two forklift slots.
    const cuts = [x0, L * 0.27 - 0.17, L * 0.27 + 0.17, L * 0.73 - 0.17, L * 0.73 + 0.17, x1];
    for (let i = 0; i < 5; i++) {
      if (i % 2) {
        g.m(K.conc, DARK); this.ext(B, cuts[i]!, cuts[i + 1]!, [[o + 0.25, -0.2], [o + 0.25, 0.13]]);
        g.m(K.conc, col, k * 0.6); this.end(B, cuts[i]!, 1, o, o + 0.25, -0.1, 0.13); this.end(B, cuts[i + 1]!, -1, o, o + 0.25, -0.1, 0.13);
      } else { g.m(K.conc, col, k * 0.85); this.ext(B, cuts[i]!, cuts[i + 1]!, [[o, -0.3], [o, 0.11], [o + 0.02, 0.13]], [0.55, 0.72, 0.75], undefined, u.a); }
    }
    g.m(K.conc, DARK); this.ext(B, x1 - 0.01, L + j + 0.01, [[o + 0.08, -0.2], [o + 0.2, top - 0.07], [D - 0.2, top - 0.07], [D - 0.05, -0.2]]);
    g.m(K.metal, 0x70747a); this.box(B, L - 0.14, L + 0.14, top - 0.01, top + 0.02, o + 0.2, o + 0.32);
    if (u.first) { g.m(K.conc, col, k); this.end(B, x0, -1, o + 0.03, D - 0.08, -0.3, top - 0.03); }
    if (u.last) { g.m(K.conc, col, k); this.end(B, x1, 1, o + 0.03, D - 0.08, -0.3, top - 0.03); }
    if (u.mark === 'gate') {
      // Orange padding at a marshal opening.
      g.m(K.plastic, ORANGE);
      this.ext(B, x0, x0 + 1.0, [[-0.03, 0.04], [-0.03, 0.96], [0.02, 1.05], [D - 0.2, 1.05]], [0.7, 1, 1, 1]);
      this.end(B, x0 + 1.0, 1, -0.03, 0.1, 0.04, 0.98);
      g.m(K.rubber, DARK); this.ext(B, x0 + 0.47, x0 + 0.53, [[-0.04, 0.04], [-0.04, 0.96], [0.02, 1.06], [D - 0.2, 1.06]]);
      return;
    }
    if (u.pic) this.panel(B, u, 0.03, L - 0.03, 0.0, 0.16, 1.01);
  }

  /** Framed board standing off the wall, with a capping rail and clamp strips. */
  private panel(B: Body, u: Unit, x0: number, x1: number, e: number, y0: number, y1: number) {
    const g = this.g, split = u.u0 !== undefined, jit = this.rng.r(-0.006, 0.006), kj = this.rng.r(0.96, 1);
    const o = split ? e : e + jit, k = split ? 1 : kj;
    const lo = (u.u0 ?? 0) > 0, hi = (u.u1 ?? 1) < 1, ja = B.flip ? hi : lo, jb = B.flip ? lo : hi;
    if (ja) x0 = -0.01; if (jb) x1 = B.len + 0.01;
    g.m(K.paint, 0x303236); this.ext(B, x0, x1, [[o + 0.14, y0 - 0.02], [o + 0.005, y0 - 0.02]], [0.6, 0.7]);
    if (!ja) this.end(B, x0, -1, o, o + 0.12, y0 - 0.02, y1); if (!jb) this.end(B, x1, 1, o, o + 0.12, y0 - 0.02, y1);
    g.image(u.pic!, k, K.print); this.ext(B, ja ? x0 : x0 + 0.02, jb ? x1 : x1 - 0.02, [[o, y0], [o + 0.08, y1]], [0.85, 1], [u.u0 ?? 0, u.u1 ?? 1, 0, 1]);
    g.m(K.metal, 0x8a8e94);
    this.ext(B, x0 - 0.01, x1 + 0.01, [[o + 0.08, y1 - 0.01], [o + 0.04, y1 - 0.01], [o + 0.04, y1 + 0.035], [o + 0.22, y1 + 0.035]], [0.6, 0.9, 1, 1]);
    if (!ja) this.ext(B, x0, x0 + 0.03, [[o - 0.012, y0], [o + 0.068, y1]]);
    if (!jb) this.ext(B, x1 - 0.03, x1, [[o - 0.012, y0], [o + 0.068, y1]]);
  }

  // ---------------------------------------------------------------- tyre walls

  /** One stack of tyres. `from` is the first tyre drawn; `full` closes the back. */
  private stack(c: V, f: V, R: number, n: number, h: number, from: number, col: number, topCol: number, k: number, full = false) {
    const g = this.g, seg = full ? 12 : 8, arc = full ? Math.PI : 1.9;
    for (let i = from; i < n; i++) {
      const y = i * h, last = i === n - 1, lo = 0.5 + (0.4 * i) / n;
      const cc = last ? topCol : col;
      g.m(cc === TYRE ? K.rubber : K.paint, cc, k);
      const prof: [number, number, number][] = [[R * 0.8, y, 0.1], [R, y + h * 0.3, lo], [R, y + h * 0.7, lo + 0.1], [R * 0.8, y + h, 0.15]];
      if (last) { prof[3] = [R * 0.84, y + h, 1]; prof.push([R * 0.6, y + h, 0.9], [R * 0.55, y + h * 0.55, 0.3]); }
      g.lathe(c, f, prof, seg, -arc, arc);
    }
    g.m(K.rubber, 0x151515); g.lathe(c, f, [[R * 0.58, n * h - h * 0.45, 0.3], [0, n * h - h * 0.45, 0.2]], 8);
  }

  private tyres(B: Body, u: Unit) {
    const g = this.g, r = this.rng, L = B.len, D = u.deep, n = Math.max(1, Math.round(L / 0.66)), w = L / n, R = w / 2 + 0.005;
    const rows = D > 1.1 ? 2 : 1, H = 1.04, cnt = 4, h = H / cnt, front = u.belt ? 0.04 : 0;
    const topCol = u.col;
    const skin = u.pic ?? cell(u.skin), u0 = u.u0 ?? 0, u1 = u.u1 ?? (u.pic ? 1 : Math.min(1, L / 4));
    if (!this.hi) {
      if (u.belt) {
        g.image(skin, 1, K.print); this.ext(B, 0, L, [[0.05, 0.05], [0.05, H - h]], [0.7, 1], [u0, u1, 0, 1]);
        g.image(cell(23), 1); this.ext(B, 0, L, [[0.08, H - h], [0.12, H]], [0.8, 1], [0, 1, 0, 0.25]);
      } else { g.m(K.paint, u.col, 0.85); this.ext(B, 0, L, [[0.05, 0], [0.05, H]], [0.6, 1]); }
      g.m(K.paint, topCol, 0.9); this.ext(B, 0, L, [[0.1, H], [D - 0.05, H + (rows === 2 ? h : 0)], [D - 0.05, 0]], [1, 1, 0.6]);
      return;
    }
    // Dark core so nothing shows between stacks.
    g.m(K.rubber, 0x161616); this.ext(B, 0, L, [[front + R, -0.1], [front + R, H - 0.2], [Math.max(front + R + 0.05, D - R), H - 0.2], [Math.max(front + R + 0.05, D - R), -0.1]]);
    for (let i = 0; i < n; i++) {
      const x = (i + 0.5) * w, k = r.r(0.9, 1.04), open = (i === 0 && !!u.first) || (i === n - 1 && !!u.last);
      this.stack(B.p(x, -0.02, front + R), B.n, R, cnt, h, u.belt && !open ? cnt - 1 : 0, u.belt ? TYRE : u.col, u.belt ? TYRE : topCol, k, open);
      if (rows === 2) this.stack(B.p(x, -0.02, front + 3 * R - 0.02), B.n, R, cnt + 1, h, open ? 0 : cnt - 1, TYRE, topCol, r.r(0.9, 1.04), open);
    }
    if (u.belt) {
      // Belting that follows the stacks behind it.
      const S = n * 3, y0 = 0.06, y1 = H - h + 0.02;
      g.image(skin, 1, K.print);
      const base = g.n;
      for (let i = 0; i <= S; i++) {
        const t = i / S, x = t * L, ph = (t * n * Math.PI * 2), bulge = 0.5 - 0.5 * Math.cos(ph), e = 0.09 - 0.09 * bulge;
        const sl = (Math.sin(ph) * Math.PI * 0.09) / w, nn = norm(add(B.n, B.f, -sl));
        const uu = u0 + (u1 - u0) * B.u(t), ao = 0.6 + 0.4 * bulge;
        g.v(B.p(x, y0, e), nn, uu, 0, ao * 0.8); g.v(B.p(x, y1, e), nn, uu, 1, ao);
      }
      for (let i = 0; i < S; i++) {
        const q = base + i * 2;
        if (B.flip) g.idx.push(q + 2, q, q + 1, q + 2, q + 1, q + 3); else g.idx.push(q, q + 2, q + 3, q, q + 3, q + 1);
      }
      g.m(K.rubber, TYRE);
      this.ext(B, 0, L, [[0.06, -0.05], [0.06, y0 + 0.01]], [0.5, 0.6]);
      this.ext(B, 0, L, [[0.04, y1], [0.12, y1]]);
    }
  }

  // ---------------------------------------------------------------- open edges

  /** Low precast plinth the open rails stand on. */
  private plinth(B: Body, u: Unit, H: number, D: number) {
    const g = this.g, L = B.len, span = Math.min(1, L / 4), k = this.rng.r(0.84, 0.92);
    g.image(cell(u.skin), k, K.conc);
    if (!this.hi) { this.ext(B, 0, L, [[0, -0.1], [0.02, H], [D, H]], [0.75, 1, 1], [0, span, 0.2, 0.7]); return; }
    const j = 0.008;
    this.ext(B, j, L - j, [[0, -0.3], [0, H - 0.04], [0.04, H], [D - 0.04, H], [D, H - 0.04], [D, -0.3]], [0.6, 0.95, 1, 1, 0.95, 0.6], [0, span, 0.1, 0.1 + Math.min(0.9, H * 2 + D)]);
    g.m(K.conc, 0x6a6864); this.ext(B, L - j - 0.01, L + j + 0.01, [[0.015, -0.2], [0.015, H - 0.015], [D - 0.015, H - 0.015]]);
    g.m(K.conc, 0xa8a6a0, k);
    if (u.first) this.end(B, j, -1, 0, D, -0.3, H - 0.02);
    if (u.last) this.end(B, L - j, 1, 0, D, -0.3, H - 0.02);
  }

  /** Painted or bare steel of an open rail. */
  private steel(col: number, k = 1) {
    const g = this.g;
    if (col === 0xffffff) { g.m(K.metal, 0xb4b8bc, k); g.met = 0.35; g.rgh = 0.42; } else { g.m(K.paint, col, k); g.rgh = 0.5; }
  }

  /** Railing of close vertical bars between two rails, on a low plinth. */
  private barred(B: Body, u: Unit) {
    const g = this.g, L = B.len, P = 0.2, T = u.top ?? 1.05, e = 0.16, lo = P + 0.1, hi = T - 0.1;
    this.plinth(B, u, P, 0.32);
    this.steel(u.col);
    const n = Math.max(1, Math.round(L / 1.8));
    for (let i = 0; i < n + (u.last ? 1 : 0); i++) {
      const x = Math.min(L - 0.04, Math.max(0.04, (i * L) / n));
      this.box(B, x - 0.04, x + 0.04, P, T + 0.04, e - 0.04, e + 0.04);
      if (this.hi) this.box(B, x - 0.08, x + 0.08, P, P + 0.025, e - 0.08, e + 0.08);
    }
    if (!this.hi) {
      g.strip(B.p(0, hi, e), B.p(L, hi, e), UP, 0.06); g.strip(B.p(0, lo, e), B.p(L, lo, e), UP, 0.05);
      bars(this.c.fence, B.p(0, lo, e), B.p(L, lo, e), B.p(L, T, e), B.p(0, T, e), 0.16, lin(u.col === 0xffffff ? 0xb4b8bc : u.col), 0.15, u.a);
      return;
    }
    for (const y of [lo, hi]) this.ext(B, 0, L, [[e - 0.025, y - 0.025], [e - 0.025, y + 0.025], [e + 0.025, y + 0.025], [e + 0.025, y - 0.025], [e - 0.025, y - 0.025]]);
    // Square bars turned corner-on, so they keep their width from any angle.
    const m = Math.round(L / 0.16), r = 0.017;
    const l: V = [B.n[0] - B.f[0], 0, B.n[2] - B.f[2]], q: V = [B.n[0] + B.f[0], 0, B.n[2] + B.f[2]];
    for (let i = 0; i < m; i++) {
      const x = ((i + 0.5) * L) / m;
      g.face(B.p(x - r, lo, e + r), B.p(x, lo, e - r), B.p(x, T, e - r), B.p(x - r, T, e + r), l, 0.8, 1);
      g.face(B.p(x, lo, e - r), B.p(x + r, lo, e + r), B.p(x + r, T, e + r), B.p(x, T, e - r), q, 0.8, 1);
    }
  }

  /** Open rail of round tubes on posts, on a low plinth. */
  private tube(B: Body, u: Unit) {
    const g = this.g, L = B.len, P = 0.22, T = u.top ?? 1.0, e = 0.2;
    this.plinth(B, u, P, 0.4);
    this.steel(u.col);
    const n = Math.max(1, Math.round(L / 1.8)), S = this.hi ? 6 : 3;
    for (let i = 0; i < n + (u.last ? 1 : 0); i++) {
      const x = Math.min(L - 0.05, Math.max(0.05, (i * L) / n));
      g.bar(B.p(x, P, e), B.p(x, T, e), this.hi ? 0.04 : 0.05, S, 0.8);
      if (this.hi) this.box(B, x - 0.08, x + 0.08, P, P + 0.025, e - 0.08, e + 0.08);
    }
    g.bar(B.p(0, T, e), B.p(L, T, e), 0.045, S);
    for (const y of [P + (T - P) * 0.36, P + (T - P) * 0.68]) {
      if (this.hi) g.bar(B.p(0, y, e - 0.05), B.p(L, y, e - 0.05), 0.022, 4);
      else g.strip(B.p(0, y, e), B.p(L, y, e), UP, 0.05);
    }
  }

  /** Linked steel crowd barriers. */
  private crowd(B: Body, u: Unit) {
    const n = Math.max(1, Math.round(B.len / 2.2)), w = B.len / n;
    const l = this.mods.crowd?.lods[0];
    if (this.hi) { if (l) for (let i = 0; i < n; i++) this.g.module(l, B.p((i + 0.5) * w, 0, 0.3), B.n[0], B.n[2], u.col, w / 2.4, 1, u.col !== 0xffffff); return; }
    const g = this.g; this.steel(u.col, 0.9);
    for (const y of [0.2, 0.65, 1.08]) g.strip(B.p(0, y, 0.3), B.p(B.len, y, 0.3), UP, 0.07);
    for (let i = 0; i < n; i++) g.strip(B.p(i * w + 0.1, 0, 0.3), B.p(i * w + 0.1, 1.1, 0.3), B.f, 0.08);
  }

  /** Knee-high precast sill under one low rail. */
  private sill(B: Body, u: Unit) {
    const g = this.g, L = B.len, P = 0.28, T = u.top ?? 0.65, e = 0.2;
    this.plinth(B, u, P, 0.4);
    this.steel(u.col);
    const n = Math.max(1, Math.round(L / 1.8)), S = this.hi ? 6 : 3;
    for (let i = 0; !u.bare && i < n + (u.last ? 1 : 0); i++) {
      const x = Math.min(L - 0.05, Math.max(0.05, (i * L) / n));
      g.bar(B.p(x, P, e), B.p(x, T, e), 0.04, S, 0.8);
    }
    g.bar(B.p(0, T, e), B.p(L, T, e), 0.045, S);
  }

  // ---------------------------------------------------------------- catch fence

  private fence(u: Unit, e0: number, y0: number, e1: number) {
    const g = this.g, H = u.fence, c = 0.45, T = H + c, { a, b, side } = u;
    const at = (s: number, de: number, y: number) => this.edge(s, side, e0 + ((e1 - e0) * (s - a)) / (b - a) + de, y);
    const P = (s: number, k: number, de = 0): V => (k === 0 ? at(s, de, y0) : k === 1 ? at(s, de, H) : at(s, de - c, T));
    g.m(K.metal, 0xa8acb0); g.met = 0.4;
    const post = (s: number) => {
      if (!this.hi) { g.bar(P(s, 0), P(s, 1), 0.08, 3); g.bar(P(s, 1), P(s, 2), 0.07, 3); return; }
      // A pair of posts, one for each panel that meets here.
      for (const q of [-0.07, 0.07]) { g.bar(P(s + q, 0), P(s + q, 1), 0.05, 4, 0.8); g.bar(P(s + q, 1), P(s + q, 2), 0.042, 4); }
      const d = this.C.dir(s, side), f = new Frame(P(s, 0), -d[0], -d[2]);
      g.box(f, -0.2, -0.02, -0.1, 0.2, 0.04, 0.1);
      for (const y of [0.3, 0.7]) g.box(f, -0.14, (H - y0) * y - 0.03, 0.03, 0.14, (H - y0) * y + 0.03, 0.09);
    };
    const own = b - a > 3 || u.i % 2 === 0 || !!u.f0;
    if (own) post(a);
    if (u.f1) post(b);
    g.bar(P(a, 2), P(b, 2), 0.03, 3);
    g.bar(P(a, 1), P(b, 1), 0.025, 3);
    if (!this.hi) return;
    const lo = Math.max(y0, 0.9);
    g.m(K.wire, 0x9a9ea2);
    if (u.cables) {
      for (let y = lo + 0.25; y < H - 0.1; y += 0.4) g.strip(at(a, -0.07, y), at(b, -0.07, y), UP, 0.025);
      return;
    }
    for (let y = lo + 0.15; y < H - 0.1; y += 0.5) g.strip(at(a, -0.07, y), at(b, -0.07, y), UP, 0.02);
    // Welded mesh, wider than tall.
    const col: V = [0.36, 0.37, 0.38], F = this.c.fence;
    const grid = (A: V, Bq: V, Cq: V, D: V, v0: number) => { bars(F, A, Bq, Cq, D, 0.2, col, 0, a); bars(F, A, D, Cq, Bq, 0.12, col, 0, v0); };
    grid(at(a, -0.06, lo), at(b, -0.06, lo), P(b, 1, -0.06), P(a, 1, -0.06), lo);
    grid(P(a, 1, -0.06), P(b, 1, -0.06), P(b, 2, -0.06), P(a, 2, -0.06), H);
    if (own && u.mark === 'plate') {
      const d = this.C.dir(a, side), f = new Frame(at(a, -0.1, 0), -d[0], -d[2]);
      g.m(K.paint, 0x9c3a30); g.box(f, -0.12, H - 0.9, 0, 0.12, H - 0.6, 0.04);
    }
  }

  /** Frame on the edge turned part of the way toward oncoming cars. */
  private toward(s: number, side: number, e: number, turn: number) {
    const p = this.edge(s, side, e), d = this.C.dir(s, -side), back = norm(sub(this.C.p(s - 40, 0), p));
    return new Frame(p, d[0] * (1 - turn) + back[0] * turn, d[2] * (1 - turn) + back[2] * turn);
  }

  // ---------------------------------------------------------------- cues

  /** How far a cue board reaches across the edge from its centre. */
  reach(s: number, side: number, e: number, turn: number, w: number) { return Math.abs(dot(this.toward(s, side, e, turn).x, this.C.dir(s, side))) * w / 2; }

  cue(c: Cue) {
    const w = c.w / 2, y = c.y, big = c.w > 1.5, r = big ? 0.05 : 0.03;
    const reach = this.reach(c.s, c.side, c.e, c.turn, c.w);
    const f = c.at ? new Frame(c.at.o, c.at.fx, c.at.fz) : this.toward(c.s, c.side, c.hung ? c.e - reach : c.fixed ? c.e : Math.max(c.e, reach + 0.15), c.turn);
    for (const hi of [true, false]) {
      this.use(c.s, c.side, hi);
      const g = this.g;
      g.m(K.metal, 0x5a5d62); g.box(f, -w - r, y - r, -0.06, w + r, y + c.h + r, 0, 1, true);
      g.image(c.pic); g.panel(f, -w, y, w, y + c.h, 0.012);
      if (c.hung) {
        g.m(K.metal, STEEL);
        const d = this.C.dir(c.s, c.side), k = dot(f.x, d);
        for (const q of [0.15, c.h - 0.15]) {
          g.box(f, -w, y + q - 0.025, -0.08, w, y + q + 0.025, -0.04);
          for (const sx of big ? [-w * 0.8, w * 0.8] : [k > 0 ? w : -w]) {
            const p = f.p(sx, y + q, -0.04), o = add(p, d, reach + 0.2 - sx * k);
            g.bar(p, o, big ? 0.03 : 0.022, 4);
          }
        }
        continue;
      }
      for (const x of big ? [-w * 0.68, w * 0.68] : [0]) {
        g.m(K.metal, STEEL); g.bar(f.p(x, 0.1, -0.1), f.p(x, y + c.h - 0.05, -0.1), big ? 0.045 : 0.035, hi ? 6 : 3);
        if (hi) {
          g.m(K.conc, 0x9a978f); g.box(f, x - 0.2, -0.05, -0.3, x + 0.2, 0.2, 0.12, 0.7);
          for (const q of [0.15, c.h - 0.15]) { g.m(K.metal, 0x44474b); g.box(f, x - 0.06, y + q - 0.025, -0.12, x + 0.06, y + q + 0.025, -0.05); }
        }
      }
      if (hi) this.c.shade.blob(f.o, Math.min(1, w + 0.2), 0.3);
    }
  }
}
