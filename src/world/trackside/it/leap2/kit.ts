// Shared state and fittings for structures seen after dark.
import type * as THREE from 'three';
import type { Track } from '../../../../sim/track';
import { Ctx, type PathInfo } from '../../ctx';
import { E, Frame, Geo, UP, add, cross, len, lerp, lerp3, lin, mat, mul, norm, sub, type Mat, type V3 } from '../../geo';
import { glow } from '../../props';
import type { TracksideCut } from '../../types';
import { Line } from '../leap/edges';
import { K, Yard, type B, type Look } from '../leap/kit';
import { LAND } from '../stunts/kit';
import type { NightArt } from './art';
import type { Variant } from './flag';
import { N } from './shader';

const mk = (c: number, pat: number, rough: number, metal = 0, glow = 0) => mat(c, { pat, rough, metal, glow, mode: E.none });
export const X = {
  ...K,
  hull: (c: number, water = 1) => mk(c, N.hull, 0.6, 0.2, water),
  inflatable: (c: number, k = 0.5) => mk(c, N.inflatable, 0.7, 0, k),
  slats: (c: number, pitch = 0.12) => mk(c, N.slats, 0.75, 0, pitch),
  dots: (c: number, k = 0.8) => mk(c, N.dots, 0.4, 0, k),
  clad: (c: number) => mk(c, N.panel, 0.5, 0.2),
  /** Painted steel kept diffuse, so baked light shows on it. */
  paint: (c: number, rough = 0.55) => ({ ...K.coat(c, rough), metal: 0.05 }),
};

export const WARM = 0xffc890, COOL = 0xfff2e0, AMBER = 0xf0a820;

export interface Lamp { p: V3; r: number; k: number }

/** One build: geometry, its own baked lamps and glows. */
export class Works extends Yard {
  lamps: Lamp[] = [];
  fx = new Geo();
  fill = 0.1;
  constructor(readonly v: Variant, readonly signs: NightArt, hi: boolean, look: Look) { super('rig', signs, hi, look); }
  get open() { return this.v === 'rig'; }
  lamp(p: V3, r: number, k: number) { this.lamps.push({ p, r, k }); }
  halo(p: V3, c: number, size: number, k: number) { glow(this.fx, p, lin(c), size, k); }
  /** Draw with the waterline patterns on. */
  afloat(key: number, seed: number, water: number, fn: (b: B) => void) {
    this.draw(key, seed, (b) => { b.water = water; b.use(); fn(b); b.water = LAND; });
  }
}

export interface Surround {
  ground(x: number, z: number): number;
  water(x: number, z: number): number | null;
  blocked(x: number, z: number, r: number): boolean;
  /** The authored causeway stretch is present. */
  causeway: boolean;
}

export interface Plan {
  cuts: TracksideCut[];
  /** Cuts in meshes outside the kit, found by name. */
  own: { name: string; cut: TracksideCut }[];
  build(w: Works): void;
  look(v: Variant): Look;
  tint: [number, number, number];
  gain: number;
  reach: [number, number];
}

/** Positions along one path. */
export class Route {
  readonly i: number;
  constructor(readonly t: Track, readonly ctx: Ctx, readonly pi: PathInfo, readonly env: Surround) { this.i = pi.p.index; }
  q(s: number) { return this.ctx.frameAt(this.pi, s); }
  hw(s: number) { return this.q(s).halfWidth; }
  p(s: number, d = 0, h = 0): V3 { return this.ctx.pt(this.pi, s, d, h); }
  out(s: number, side: number, e: number, h = 0): V3 { const q = this.q(s); return Ctx.pt(q, side * (Ctx.edge(q, side) + e), h); }
  dir(s: number, side: number): V3 { const o = Ctx.outDir(this.q(s), side); return [o[0], 0, o[2]]; }
  heading(s: number) { return this.q(s).heading; }
  /** +z toward oncoming karts, -x on the left of travel. */
  across(s: number, h = 0, d = 0) { return this.ctx.frame(this.pi, s, d, 0, h); }
  /** +z faces the track, turned toward oncoming karts. */
  beside(s: number, side: number, e: number, turn = 0, h = 0): Frame { return Frame.at(this.out(s, side, e, h), this.heading(s) + side * (Math.PI / 2 - turn)); }
  walled(s: number, side: number) { const q = this.ctx.sample(this.pi, s); return q.solid && (side > 0 ? q.wallL : q.wallR); }
  below(p: V3) { return this.env.water(p[0], p[2]) ?? this.env.ground(p[0], p[2]); }
  edge(s0: number, s1: number, side: number, e = 0, step = 3): Line {
    const n = Math.max(1, Math.ceil((s1 - s0) / step)), P: V3[] = [], O: V3[] = [];
    for (let i = 0; i <= n; i++) { const s = s0 + ((s1 - s0) * i) / n; P.push(this.out(s, side, e)); O.push(this.dir(s, side)); }
    return new Line(P, O);
  }
  loc(x: number, y: number, z: number, hint?: number) {
    const l = this.t.locateOn(this.i, x, y, z, hint);
    return { s: l.s, side: l.offset > 0 ? 1 : -1, e: Math.abs(l.offset) - l.halfWidth, y: l.y, h: y - l.y, d: l.offset };
  }
  along(a: number, b: number, step = 8): V3[] { const o: V3[] = []; for (let s = a; s < b; s += step) o.push(this.p(s)); o.push(this.p(b)); return o; }
}

export const boxOf = (T: typeof THREE, pts: V3[], pad: number, down = pad, up = pad) => {
  const b = new T.Box3(); for (const p of pts) b.expandByPoint(new T.Vector3(...p));
  b.min.x -= pad; b.min.z -= pad; b.max.x += pad; b.max.z += pad; b.min.y -= down; b.max.y += up;
  return b;
};

/** Frame whose +x runs up, for boards whose arrows climb. */
export const upright = (f: Frame, x: number, y: number, z: number) => new Frame(f.p(x, y, z), f.y, mul(f.x, -1), f.z);

/** Tapered lattice mast with cross bracing. */
export function mast4(b: B, f: Frame, y0: number, y1: number, w0: number, w1: number, m: Mat, web: Mat, r = 0.14, bay = 3.5) {
  const half = (h: number) => lerp(w0, w1, (h - y0) / (y1 - y0));
  const C = (i: number, h: number) => { const w = half(h); i &= 3; return f.p((i === 0 || i === 3 ? -1 : 1) * w, h, (i < 2 ? 1 : -1) * w); };
  const n = Math.max(1, Math.round((y1 - y0) / bay));
  for (let i = 0; i < 4; i++) b.g.tube(C(i, y0), C(i, y1), r, r * 0.8, m, b.fine ? 7 : 4, true);
  for (let j = 0; j < n; j++) {
    const h0 = lerp(y0, y1, j / n), h1 = lerp(y0, y1, (j + 1) / n);
    for (let i = 0; i < 4; i++) {
      b.t(C(i, h1), C(i + 1, h1), r * 0.5, m, 4);
      b.t(C(i, h0), C(i + 1, h1), r * 0.4, web, 4);
      if (b.fine || j % 2) b.t(C(i + 1, h0), C(i, h1), r * 0.4, web, 4);
      if (b.fine) { const p = C(i, h1); b.g.tube(add(p, UP, -r * 1.6), add(p, UP, r * 1.6), r * 1.35, r * 1.35, b.k.iron, 6, true); }
    }
  }
  return half;
}

/** Railed platform centred on f. */
export function platform(b: B, f: Frame, y: number, hx: number, hz: number, deck: Mat = K.grate(0x6e7276), skip = -1) {
  b.box(f, 0, y - 0.08, 0, hx * 2, 0.16, hz * 2, deck, 0, true);
  const R: [number, number][] = [[-hx, hz], [hx, hz], [hx, -hz], [-hx, -hz]];
  R.forEach(([x, z], i) => {
    const [x1, z1] = R[(i + 1) % 4]!;
    b.bar(f.p(x, y - 0.2, z), f.p(x1, y - 0.2, z1), 0.12, 0.3, b.k.iron);
    if (i !== skip) b.rail(f.p(x, y, z), f.p(x1, y, z1), b.k.galv, 1.1);
  });
}

/** Bank of flood heads on a crossbar, facing +z. */
export function floods(w: Works, b: B, f: Frame, n: number, s = 1, col = COOL, k = 0.5) {
  const pitch = 0.85 * s, half = (n * pitch) / 2;
  b.bar(f.p(-half, 0.4 * s, 0), f.p(half, 0.4 * s, 0), 0.1, 0.12, b.k.iron);
  for (let i = 0; i < n; i++) {
    const x = -half + (i + 0.5) * pitch;
    b.t(f.p(x, 0.4 * s, 0), f.p(x, 0.2 * s, 0), 0.03, b.k.iron, 3);
    b.flood(f, x, 0, 0, s);
  }
  if (b.fine && k > 0) w.halo(f.p(0, -0.2 * s, 0.4), col, 1.6 * s + n * 0.3, k);
}

/** Cable with a little sag. */
export function cable(b: B, a: V3, c: V3, r: number, m: Mat, sag = 0) {
  if (!sag || !b.fine) { b.g.tube(a, c, r, r, m, 3); return; }
  const pts: V3[] = [];
  for (let i = 0; i <= 8; i++) { const u = i / 8; pts.push(add(lerp3(a, c, u), UP, -sag * 4 * u * (1 - u))); }
  b.g.sweepTube(pts, r, m, 3);
}

/** Truss following a polyline in one plane; `n` is the plane normal. */
export function bent(b: B, pts: V3[], n: V3, w: number, m: Mat, r = 0.05, web: Mat = m) {
  const C = pts.map((p, i) => {
    const t = norm(sub(pts[Math.min(pts.length - 1, i + 1)]!, pts[Math.max(0, i - 1)]!)), u = norm(cross(n, t));
    return [[1, 1], [-1, 1], [-1, -1], [1, -1]].map(([a, c]) => add(add(p, u, (a! * w) / 2), n, (c! * w) / 2));
  });
  for (let k = 0; k < 4; k++) b.g.sweepTube(C.map((c) => c[k]!), b.fine ? r : r * 1.5, m, b.fine ? 5 : 3);
  for (let i = 0; i < pts.length - 1; i++) {
    const L = len(sub(pts[i + 1]!, pts[i]!)), div = Math.max(1, Math.round(L / (w * (b.fine ? 1.2 : 2.5))));
    for (let j = 0; j < div; j++) for (let k = 0; k < 4; k++) {
      if (!b.fine && k % 2) continue;
      const at = (q: number, u: number) => lerp3(C[i]![q & 3]!, C[i + 1]![q & 3]!, u);
      const s = (i * div + j + k) % 2;
      b.g.tube(at(k + s, j / div), at(k + 1 - s, (j + 1) / div), r * 0.55, r * 0.55, web, 3);
    }
  }
}

/** Smooth polyline through a rounded corner path in frame f. */
export function round(f: Frame, pts: [number, number][], rad: number, z = 0, seg = 4): V3[] {
  const out: V3[] = [f.p(pts[0]![0], pts[0]![1], z)];
  for (let i = 1; i < pts.length - 1; i++) {
    const [ax, ay] = pts[i - 1]!, [bx, by] = pts[i]!, [cx, cy] = pts[i + 1]!;
    const l0 = Math.hypot(ax - bx, ay - by), l1 = Math.hypot(cx - bx, cy - by), r = Math.min(rad, l0 / 2, l1 / 2);
    const p0 = [bx + ((ax - bx) / l0) * r, by + ((ay - by) / l0) * r], p1 = [bx + ((cx - bx) / l1) * r, by + ((cy - by) / l1) * r];
    for (let k = 0; k <= seg; k++) {
      const u = k / seg, v = 1 - u;
      out.push(f.p(v * v * p0[0]! + 2 * u * v * bx + u * u * p1[0]!, v * v * p0[1]! + 2 * u * v * by + u * u * p1[1]!, z));
    }
  }
  const e = pts[pts.length - 1]!;
  out.push(f.p(e[0], e[1], z));
  return out;
}
