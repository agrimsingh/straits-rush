// Where things may stand beside the launch run and on the rooftop deck.
import type { Track } from '../../../../sim/track';
import * as Deck from '../../../landmarks/marina-bay-sands/layout';
import { Ctx, type PathInfo } from '../../ctx';
import { Frame, norm, sub, type V3 } from '../../geo';
import { Line } from './edges';

export interface Surround {
  ground(x: number, z: number, near: number): number;
  /** Buildings, water or other obstacles. */
  blocked(x: number, y: number, z: number, r: number): boolean;
  onRoad(x: number, z: number, r: number): boolean;
  trunks: { x: number; y: number; z: number; r: number }[];
  /** The authored Bayfront stretch is present. */
  bayfront: boolean;
}

export interface Run { line: Line; path: number; side: number; s0: number; s1: number; kind: string; at: (d: number) => number }

const CX = 369.7, CZ = -288.9;
/** Position on the SkyPark plan of a world point. */
export function onDeck(x: number, z: number): [number, number] {
  const dx = x - CX, dz = z - CZ;
  return [Deck.sOf((Math.atan2(dz, dx) * 180) / Math.PI), Math.hypot(dx, dz) - Deck.R0];
}

export class Site {
  readonly main: PathInfo;
  readonly branch: PathInfo | undefined;
  /** Fixtures that stay: x, z, radius. */
  readonly kept: [number, number, number][] = [];
  readonly taken: [number, number, number][] = [];
  constructor(readonly t: Track, readonly ctx: Ctx, readonly env: Surround) {
    this.main = ctx.paths[0]!;
    this.branch = ctx.paths.find((p) => p?.p.id === 'meadow-cut');
  }
  hw(s: number) { return this.ctx.frameAt(this.main, s).halfWidth; }
  p(s: number, d = 0, h = 0): V3 { return this.ctx.pt(this.main, s, d, h); }
  /** Point `e` metres outside the edge. */
  out(s: number, side: number, e: number, h = 0): V3 { const q = this.ctx.frameAt(this.main, s); return Ctx.pt(q, side * (Ctx.edge(q, side) + e), h); }
  /** Same, dropped to the ground. */
  foot(s: number, side: number, e: number): V3 { const p = this.out(s, side, e); if (p[1] < 100) p[1] = this.env.ground(p[0], p[2], 4); return p; }
  heading(s: number) { return this.ctx.frameAt(this.main, s).heading; }
  /** Frame on the centreline, +z toward oncoming karts. */
  across(s: number, h = 0) { return Frame.at(this.p(s, 0, h), this.heading(s)); }
  /** Frame beside the track with +z facing it, turned `turn` toward oncoming karts. */
  beside(s: number, side: number, e: number, turn = 0, level = false): Frame {
    return Frame.at(level ? this.out(s, side, e) : this.foot(s, side, e), this.heading(s) + side * (Math.PI / 2 - turn));
  }
  loc(x: number, y: number, z: number, hint?: number) {
    const l = this.t.locateOn(0, x, y, z, hint);
    return { s: l.s, side: l.offset > 0 ? 1 : -1, e: Math.abs(l.offset) - l.halfWidth, y: l.y, d: l.offset };
  }

  /** Free ground for a fixture of radius r. */
  free(p: V3, r: number, road = false, trees = true) {
    const [x, y, z] = p;
    if (this.env.blocked(x, y, z, r)) return false;
    if (!road && this.env.onRoad(x, z, r)) return false;
    if (this.ctx.onTrack(x, y, z, r + 0.6, undefined, 8)) return false;
    if (this.kept.some(([a, b, c]) => (a - x) ** 2 + (b - z) ** 2 < (c + r) ** 2)) return false;
    if (this.taken.some(([a, b, c]) => (a - x) ** 2 + (b - z) ** 2 < (c + r) ** 2)) return false;
    return !trees || !this.env.trunks.some((q) => Math.abs(q.y - y) < 6 && (q.x - x) ** 2 + (q.z - z) ** 2 < (q.r + r) ** 2);
  }
  /** Nearest free spot to (s, e), claimed. */
  spot(s: number, side: number, e: number, r: number, o: { reach?: number; road?: boolean; trees?: boolean; turn?: number; more?: number } = {}): { f: Frame; s: number; e: number } | null {
    const reach = o.reach ?? 12;
    for (let k = 0; k <= reach; k += 3) for (const ds of k ? [k, -k] : [0]) for (let de = 0; de <= (o.more ?? 4); de += 2) {
      const f = this.beside(s + ds, side, e + de, o.turn ?? 0);
      if (this.free(f.o, r, o.road, o.trees ?? true)) { this.taken.push([f.o[0], f.o[2], r]); return { f, s: s + ds, e: e + de }; }
    }
    return null;
  }

  /** The kit's barrier lines between two main-route distances, split where `keep` says so. */
  runs(s0: number, s1: number, keep: (s: number, side: number, path: number) => boolean = () => true): Run[] {
    const res: Run[] = [];
    for (const bar of this.ctx.edgeCover.barriers) {
      const pts = bar.points as V3[];
      if (pts.length < 3) continue;
      const m = pts[pts.length >> 1]!;
      const l = this.loc(m[0], m[1], m[2]);
      if (l.s < s0 - 250 || l.s > s1 + 50 || Math.abs(l.y - m[1]) > 5) continue;
      let path = 0, side = l.side;
      if (Math.abs(l.e) > 0.5) {
        if (!this.branch) continue;
        const q = this.t.locateOn(this.branch.p.index, m[0], m[1], m[2]);
        if (Math.abs(Math.abs(q.offset) - q.halfWidth) > 0.8) continue;
        path = this.branch.p.index; side = q.offset > 0 ? 1 : -1;
      }
      let P: V3[] = [], O: V3[] = [], S: number[] = [], hint = l.s;
      const flush = () => {
        if (P.length > 1) {
          const line = new Line(P, O), ss = S, acc = line.acc;
          if (line.length > 2) res.push({ line, path, side, s0: Math.min(ss[0]!, ss[ss.length - 1]!), s1: Math.max(ss[0]!, ss[ss.length - 1]!), kind: bar.kind, at: (d) => { let i = 0; while (i < acc.length - 2 && acc[i + 1]! < d) i++; return ss[i]! + ((ss[i + 1]! - ss[i]!) * (d - acc[i]!)) / Math.max(1e-6, acc[i + 1]! - acc[i]!); } });
        }
        P = []; O = []; S = [];
      };
      hint = this.loc(pts[0]![0], pts[0]![1], pts[0]![2]).s;
      for (const p of pts) {
        const q = this.t.locateOn(path, p[0], p[1], p[2], path ? undefined : hint);
        if (!path) hint = q.s;
        const ms = path ? q.mainS : q.s;
        if (ms < s0 || ms > s1 || !keep(ms, side, path)) { flush(); continue; }
        const c = this.t.pointAt(path, q.s, 0);
        P.push([p[0], p[1], p[2]]); O.push(norm([p[0] - c.x, 0, p[2] - c.z])); S.push(ms);
      }
      flush();
    }
    return res;
  }

  /** A line along the main edge. */
  edge(s0: number, s1: number, side: number, e = 0, step = 3): Line {
    const n = Math.max(1, Math.ceil((s1 - s0) / step)), P: V3[] = [], O: V3[] = [];
    for (let i = 0; i <= n; i++) { const s = s0 + ((s1 - s0) * i) / n, a = this.out(s, side, e); P.push(a); O.push(norm(sub(this.out(s, side, e + 1), a))); }
    return new Line(P, O);
  }
}
