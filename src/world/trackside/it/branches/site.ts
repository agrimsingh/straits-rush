// Where things may stand along one branch.
import * as THREE from 'three';
import type { Track } from '../../../../sim/track';
import type { TrackSample } from '../../contract';
import { Ctx, type PathInfo } from '../../ctx';
import { Frame, clamp, norm, sub, type V3 } from '../../geo';
import type { TracksideCut } from '../../types';
import { Line } from '../leap/edges';

export interface Surround {
  ground(x: number, z: number, near: number): number;
  /** Buildings and other solid obstacles. */
  blocked(x: number, y: number, z: number, r: number): boolean;
  water(x: number, z: number): number | null;
  onRoad(x: number, z: number, r: number): boolean;
  /** Geometry of other layers standing here. */
  busy(x: number, z: number, r: number): boolean;
  trunks: { x: number; y: number; z: number; r: number }[];
  people: { x: number; z: number }[];
  has(name: string): boolean;
}

/** A stretch of edge on one side of a branch. */
export interface Run { line: Line; side: number; s0: number; s1: number; at(d: number): number; d(s: number): number }
/** A kit chevron board this layer replaces. */
export interface Cue { s: number; side: number; dir: number; f: Frame }

export const boxOf = (pts: V3[], pad: number, down = pad, up = pad) => {
  const b = new THREE.Box3(); for (const p of pts) b.expandByPoint(new THREE.Vector3(...p));
  b.min.x -= pad; b.min.z -= pad; b.max.x += pad; b.max.z += pad; b.min.y -= down; b.max.y += up;
  return b;
};

export class Branch {
  readonly i: number;
  readonly id: string;
  readonly len: number;
  /** Side of the main route the branch leaves on; the same side of the branch faces away from it. */
  readonly outer: number;
  readonly inner: number;
  /** Where the inner wall starts and ends. */
  readonly fork: number;
  readonly join: number;
  readonly cues: Cue[] = [];
  readonly lamps: { x: number; z: number; s: number; side: number; e: number; r: number }[] = [];
  /** The kit's crash cushion at the fork. */
  readonly nose: { c: V3; f: Frame; s: number; w: number } | null = null;
  /** Where the entrance gate stands. The gate, its lead-in and any marker it puts at the fork belong to another layer. */
  readonly gate: number;
  readonly gateNose: boolean;
  readonly gated: boolean;
  private taken: [number, number, number][] = [];
  private walls: { side: number; s0: number; s1: number }[];

  constructor(readonly t: Track, readonly ctx: Ctx, readonly pi: PathInfo, readonly env: Surround) {
    const b = pi.p.branch!;
    this.i = pi.p.index; this.id = pi.p.id; this.len = pi.p.length; this.outer = b.side; this.inner = -b.side;
    this.walls = t.data.walls.filter((w) => w.path === this.i && w.side !== 0);
    const inn = this.walls.filter((w) => w.side === this.inner);
    this.fork = inn.length ? Math.min(...inn.map((w) => w.s0)) : b.commitS;
    this.join = inn.length ? Math.max(...inn.map((w) => w.s1)) : this.len - b.commitS;
    const y = this.p(this.len / 2)[1];
    [this.gate, this.gateNose] = gateOf(ctx, pi);
    this.gated = pi.p.id in GATED;
    for (const m of ctx.marks) {
      const l = this.loc(m.x, y, m.z);
      if (l.e > 4 || l.e < -0.5 || l.s < 0.5 || l.s > this.len - 0.5) continue;
      if (m.kind === 'lamp') this.lamps.push({ x: m.x, z: m.z, s: l.s, side: l.side, e: l.e, r: m.r });
    }
    for (const c of pi.corners) {
      if (c.turnDeg <= 40 || c.radius >= 110) continue;
      const L = c.length || c.s1 - c.s0, n = Math.min(7, Math.max(2, Math.round(L / 18))), out = -c.dir;
      for (let j = 0; j < n; j++) {
        const s = c.s0 + L * (0.25 + (0.6 * j) / Math.max(1, n - 1)), q = ctx.sample(pi, s), p = ctx.pt(pi, s, out * (Ctx.edge(q, out) + 1.7));
        if (!ctx.marks.some((m) => m.kind === 'sign' && Math.hypot(m.x - p[0], m.z - p[2]) < 0.2)) continue;
        const eye = ctx.pt(pi, s - 55, 0);
        this.cues.push({ s, side: out, dir: c.dir, f: Frame.at(p, Math.atan2(eye[0] - p[0], eye[2] - p[2])) });
      }
    }
    for (const bar of ctx.edgeCover.barriers) {
      if (bar.points.length !== 2 || bar.kind !== 'foam') continue;
      const [o, p] = bar.points as V3[], l = this.loc(p![0], p![1], p![2]);
      if (Math.abs(l.e) > 0.3 || l.side !== this.inner || l.s > this.len * 0.75) continue;
      const c: V3 = [(o![0] + p![0]) / 2, (o![1] + p![1]) / 2, (o![2] + p![2]) / 2];
      const m = t.locateOn(b.parent, c[0], c[1], c[2], t.toMain(this.i, l.s));
      this.nose = { c, f: Frame.at(c, m.heading), s: l.s, w: Math.min(1.3, Math.max(0.75, Math.hypot(o![0] - p![0], o![2] - p![2]) / 2 + 0.2)) };
      break;
    }
  }

  reset() {
    this.taken = [];
    for (const sd of [1, -1]) this.take(this.out(this.gate, sd, 1), 2.5);
    if (this.nose) this.take(this.nose.c, 3);
  }
  /** First place past the entrance gate. */
  get start() { return this.gate + 3; }
  /** Metres of free ground behind the edge, up to `max`. */
  room(s: number, side: number, max = 3, from = 0.6) {
    const own = this.q(s);
    let e = from;
    for (; e <= max; e += 0.4) {
      const p = this.out(s, side, e);
      if (this.env.blocked(p[0], p[1], p[2], 0.2) || (e > 0.9 && this.env.busy(p[0], p[2], 0)) || this.ctx.onTrack(p[0], p[1], p[2], 0.5, own, 8)) break;
      if (this.env.trunks.some((q) => Math.abs(q.y - p[1]) < 6 && (q.x - p[0]) ** 2 + (q.z - p[2]) ** 2 < q.r * q.r * 0.6)) break;
    }
    return Math.min(max, e - 0.4);
  }
  /** Free ground along a run, forgiving one stray obstacle. */
  roomOn(r: Run, max = 3) {
    const v: number[] = [], n = Math.max(2, Math.round((r.s1 - r.s0) / 2));
    for (let i = 0; i <= n; i++) v.push(this.room(r.s0 + 0.5 + ((r.s1 - r.s0 - 1) * i) / n, r.side, max));
    v.sort((a, b) => a - b);
    return v[Math.min(v.length - 1, n > 3 ? 1 : 0)]!;
  }
  /** Share of a run with onlookers standing within `e` metres behind it. */
  crowdOn(r: Run, e = 3) {
    let k = 0, n = 0;
    for (let s = r.s0 + 1; s < r.s1; s += 2, n++) if (this.watched(this.out(s, r.side, e / 2 + 0.5), e / 2 + 0.3)) k++;
    return n ? k / n : 0;
  }
  /** Whether `s` lies on the lead-in to a gate another layer builds. */
  leadIn(s: number, side: number) { return this.gated && s < this.gate + 2 && (side === this.outer ? s > this.gate - 26 : true); }
  /** How far the ground lies below the edge. */
  drop(s: number, side: number, e: number) { const p = this.out(s, side, e); return p[1] - this.env.ground(p[0], p[2], p[1]); }
  q(s: number): TrackSample { return this.ctx.frameAt(this.pi, s); }
  hw(s: number, side = 1) { return Ctx.edge(this.q(s), side); }
  p(s: number, d = 0, h = 0): V3 { return this.ctx.pt(this.pi, s, d, h); }
  /** Point `e` metres outside the edge. */
  out(s: number, side: number, e: number, h = 0): V3 { const q = this.q(s); return Ctx.pt(q, side * (Ctx.edge(q, side) + e), h); }
  dir(s: number, side: number): V3 { const o = Ctx.outDir(this.q(s), side); return [o[0], 0, o[2]]; }
  heading(s: number) { return this.q(s).heading; }
  /** +z toward oncoming karts; -x is the left of travel. */
  across(s: number, d = 0, h = 0) { return this.ctx.frame(this.pi, s, d, 0, h); }
  /** Frame x of a point `e` outside the edge. */
  x(s: number, side: number, e: number) { return -side * (this.hw(s, side) + e); }
  /** +z faces the track, turned toward oncoming karts. */
  beside(s: number, side: number, e: number, turn = 0, h = 0): Frame { return Frame.at(this.out(s, side, e, h), this.heading(s) + side * (Math.PI / 2 - turn)); }
  /** Same, dropped to the ground. */
  stand(s: number, side: number, e: number, turn = 0): Frame { const f = this.beside(s, side, e, turn); f.o = this.down(f.o); return f; }
  down(p: V3): V3 { const g = this.env.ground(p[0], p[2], p[1]); return [p[0], Math.abs(g - p[1]) < 3 ? g : p[1], p[2]]; }
  walled(s: number, side: number) { return this.walls.some((w) => w.side === side && s >= w.s0 && s <= w.s1); }
  loc(x: number, y: number, z: number, hint?: number) {
    const l = this.t.locateOn(this.i, x, y, z, hint);
    return { s: l.s, side: l.offset > 0 ? 1 : -1, e: Math.abs(l.offset) - l.halfWidth, y: l.y, h: y - l.y, d: l.offset, main: l.mainS };
  }
  /** Metres outside the main route. */
  gap(p: V3, s: number) { const l = this.t.locateOn(this.pi.p.branch!.parent, p[0], p[1], p[2], this.t.toMain(this.i, s)); return Math.abs(l.offset) - l.halfWidth; }
  /** First place from `s` where both sides have `room` metres clear of the main route. */
  clearAt(s: number, room: number, dir = 1) {
    for (let k = 0; k < 80; k++, s += dir) if (this.gap(this.out(s, this.inner, 0), s) >= room && this.walled(s, 1) && this.walled(s, -1)) return s;
    return s;
  }
  key(s: number) { return this.i * 100 + Math.floor(clamp(s, 0, 2000) / 24); }
  along(a: number, b: number, step = 8): V3[] { const o: V3[] = []; for (let s = a; s < b; s += step) o.push(this.p(s)); o.push(this.p(b)); return o; }

  edge(s0: number, s1: number, side: number, e = 0, step = 2.5): Run {
    const n = Math.max(1, Math.ceil((s1 - s0) / step)), P: V3[] = [], O: V3[] = [], S: number[] = [];
    for (let i = 0; i <= n; i++) { const s = s0 + ((s1 - s0) * i) / n; P.push(this.out(s, side, e)); O.push(this.dir(s, side)); S.push(s); }
    return run(new Line(P, O), S, side);
  }

  /** Walled stretches of one side between s0 and s1, following the kit's barrier lines where it drew any. */
  runs(side: number, s0 = 0, s1 = this.len, keep: (s: number) => boolean = () => true): Run[] {
    const res: Run[] = [];
    const lines: { p: V3; s: number }[][] = [];
    for (const bar of this.ctx.edgeCover.barriers) {
      const pts = bar.points as V3[];
      if (pts.length < 3) continue;
      const m = pts[pts.length >> 1]!, l = this.loc(m[0], m[1], m[2]);
      if (Math.abs(l.e) > 0.4 || l.side !== side || Math.abs(l.h) > 2 || l.s < 0.5 || l.s > this.len - 0.5) continue;
      const one = pts.map((p) => ({ p, s: this.loc(p[0], p[1], p[2], l.s).s }));
      lines.push(one[0]!.s > one[one.length - 1]!.s ? one.reverse() : one);
    }
    if (!lines.length) for (const w of this.walls) if (w.side === side) {
      const n = Math.max(1, Math.ceil((w.s1 - w.s0) / 2.5));
      lines.push(Array.from({ length: n + 1 }, (_, i) => { const s = w.s0 + ((w.s1 - w.s0) * i) / n; return { p: this.out(s, side, 0), s }; }));
    }
    // Join touching lines.
    lines.sort((a, b) => a[0]!.s - b[0]!.s);
    const all: typeof lines = [];
    for (const l of lines) { const last = all[all.length - 1]; if (last && l[0]!.s - last[last.length - 1]!.s < 1) last.push(...l.slice(1)); else all.push([...l]); }
    for (const l of all) {
      let cur: typeof l = [];
      const flush = () => {
        if (cur.length > 1 && cur[cur.length - 1]!.s - cur[0]!.s > 1.5) res.push(run(new Line(cur.map((c) => c.p), cur.map((c) => { const o = this.p(c.s); return norm([c.p[0] - o[0], 0, c.p[2] - o[2]]); })), cur.map((c) => c.s), side));
        cur = [];
      };
      for (let i = 0; i < l.length; i++) {
        const a = l[i]!, b = l[i + 1];
        const cutAt = (s: number) => { const u = (s - a.s) / Math.max(1e-6, b!.s - a.s); return { s, p: [a.p[0] + (b!.p[0] - a.p[0]) * u, a.p[1] + (b!.p[1] - a.p[1]) * u, a.p[2] + (b!.p[2] - a.p[2]) * u] as V3 }; };
        if (b && a.s < s0 && b.s > s0 && keep(s0)) cur.push(cutAt(s0));
        if (a.s >= s0 && a.s <= s1) { if (keep(a.s)) cur.push(a); else flush(); }
        if (b && a.s <= s1 && a.s >= s0 && b.s > s1 && cur.length) { cur.push(cutAt(s1)); flush(); }
      }
      flush();
    }
    return res;
  }

  /** Split a run into pieces of about `step` metres. */
  pieces(r: Run, step = 20): Run[] {
    const n = Math.max(1, Math.round(r.line.length / step));
    return Array.from({ length: n }, (_, i) => {
      const a = (i / n) * r.line.length, c = ((i + 1) / n) * r.line.length, line = r.line.slice(a, c);
      return { line, side: r.side, s0: r.at(a), s1: r.at(c), at: (d) => r.at(a + d), d: (s) => r.d(s) - a };
    });
  }

  nearCue(s: number, side: number, r = 3) { return this.cues.some((c) => c.side === side && Math.abs(c.s - s) < r); }
  nearLamp(s: number, side: number, r = 1.5) { return this.lamps.some((c) => c.side === side && Math.abs(c.s - s) < r); }
  /** Whether onlookers stand within r of p. */
  watched(p: V3, r: number) { return this.env.people.some((q) => (q.x - p[0]) ** 2 + (q.z - p[2]) ** 2 < r * r); }

  free(p: V3, r: number, o: { road?: boolean; trees?: boolean; wet?: boolean; crowd?: boolean } = {}) {
    const [x, y, z] = p;
    if (o.wet) { if (this.env.water(x, z) === null && this.env.water(x + r, z) === null) return false; for (const [a, c] of [[r, 0], [-r, 0], [0, r], [0, -r]] as const) if (this.env.water(x + a, z + c) === null) return false; }
    else {
      if (this.env.blocked(x, y, z, r) || this.env.water(x, z) !== null) return false;
      if (!o.road && this.env.onRoad(x, z, r)) return false;
      if (Math.abs(this.env.ground(x, z, y) - y) > 1.2) return false;
    }
    if (this.ctx.onTrack(x, y, z, r + 0.5, undefined, 8)) return false;
    if (this.env.busy(x, z, r)) return false;
    if (this.taken.some(([a, b, c]) => (a - x) ** 2 + (b - z) ** 2 < (c + r) ** 2)) return false;
    if (this.lamps.some((l) => (l.x - x) ** 2 + (l.z - z) ** 2 < (r + 0.6) ** 2)) return false;
    if (this.cues.some((c) => (c.f.o[0] - x) ** 2 + (c.f.o[2] - z) ** 2 < (r + 2) ** 2)) return false;
    if (o.crowd !== false && this.watched(p, r + 1)) return false;
    return o.trees === false || !this.env.trunks.some((q) => Math.abs(q.y - y) < 6 && (q.x - x) ** 2 + (q.z - z) ** 2 < (q.r + r) ** 2);
  }
  take(p: V3, r: number) { this.taken.push([p[0], p[2], r]); }
  /** Nearest free spot to (s, e), claimed. */
  spot(s: number, side: number, e: number, r: number, o: { reach?: number; more?: number; turn?: number; road?: boolean; trees?: boolean; wet?: boolean; crowd?: boolean } = {}): { f: Frame; s: number; e: number } | null {
    const reach = o.reach ?? 12;
    for (let k = 0; k <= reach; k += 3) for (const ds of k ? [k, -k] : [0]) for (let de = 0; de <= (o.more ?? 4); de += 1.5) {
      const q = s + ds;
      if (q < 2 || q > this.len - 2) continue;
      const f = o.wet ? this.beside(q, side, e + de, o.turn ?? 0) : this.stand(q, side, e + de, o.turn ?? 0);
      if (this.free(f.o, r, o)) { this.take(f.o, r); return { f, s: q, e: e + de }; }
    }
    return null;
  }

  /** Cut in the band beside the branch. */
  cut(layers: string[], s0: number, s1: number, e0: number, e1: number, h0: number, h1: number, o: { side?: number; keep?: (x: number, y: number, z: number, l: ReturnType<Branch['loc']>) => boolean; pad?: number } = {}): TracksideCut {
    let hint = (s0 + s1) / 2;
    return {
      layers, box: boxOf(this.along(s0, s1), 10 + e1 + (o.pad ?? 0), -h0 + 2, h1 + 2),
      hit: (x, y, z) => {
        const l = this.loc(x, y, z, hint); hint = l.s;
        if (l.s < s0 || l.s > s1 || l.e < e0 || l.e > e1 || l.h < h0 || l.h > h1 || (o.side && l.side !== o.side)) return false;
        return !o.keep?.(x, y, z, l);
      },
    };
  }
  /** The kit's crash cushion, where no other layer owns the entrance. */
  get cushion() { return this.gateNose || this.gated ? null : this.nose; }
  /** Cuts that remove the kit's chevrons and crash cushion. */
  stockCuts(o: { cues?: boolean; nose?: boolean } = {}): TracksideCut[] {
    const out: TracksideCut[] = [];
    if (o.cues !== false) for (const c of this.cues) {
      const f = c.f;
      out.push({ layers: ['solid', 'detail', 'sign'], box: boxOf([f.o], 3.5, 2, 4.5), hit: (x, y, z) => {
        const v = sub([x, y, z], f.o), a = v[0] * f.x[0] + v[2] * f.x[2], d = v[0] * f.z[0] + v[2] * f.z[2];
        return Math.abs(a) < 3 && Math.abs(d) < 0.45 && v[1] > -1 && v[1] < 4;
      } });
    }
    if (o.nose !== false && this.cushion) {
      const f = this.cushion.f, w = this.cushion.w * 1.2 + 0.2;
      out.push({ layers: ['solid', 'detail'], box: boxOf([f.o], 5, 1, 3), hit: (x, y, z) => {
        const v = sub([x, y, z], f.o), a = v[0] * f.x[0] + v[2] * f.x[2], d = v[0] * f.z[0] + v[2] * f.z[2];
        return Math.abs(a) < w && d > -3.6 && d < 3.4 && v[1] > -0.1 && v[1] < 2.2;
      } });
    }
    return out;
  }
}

function run(line: Line, S: number[], side: number): Run {
  const acc = line.acc;
  const map = (A: number[], B: number[], v: number) => {
    let i = 0; while (i < A.length - 2 && A[i + 1]! < v) i++;
    return B[i]! + ((B[i + 1]! - B[i]!) * clamp((v - A[i]!) / Math.max(1e-6, A[i + 1]! - A[i]!), 0, 1));
  };
  return { line, side, s0: S[0]!, s1: S[S.length - 1]!, at: (d) => map(acc, S, d), d: (s) => map(S, acc, s) };
}

/** Branches whose entrance `stunts-d2` dresses with a gate, lead-in bollards and a fork marker. */
const GATED: Record<string, true> = { 'lawn-cut': true, 'park-cut': true };
/** Leg offsets of the entrance gates. */
const GATE_OUT: Record<string, number> = { 'barge-cut': 0.75, 'lawn-cut': 0.8, 'park-cut': 0.9 };

/** Finds the entrance gate the way its owner does, and whether that gate brings a marker at the fork. */
function gateOf(ctx: Ctx, pi: PathInfo): [number, boolean] {
  const b = pi.p.branch!, out = GATE_OUT[pi.p.id] ?? 1, s0 = Math.max(6, b.commitS);
  const free = (p: V3, q: TrackSample, r: number) => !ctx.onTrack(p[0], p[1], p[2], r, q, 5) && !ctx.opts.site?.inBuilding?.(p[0], p[2], r * 0.5);
  const leg = (s: number, sd: number) => { const q = ctx.frameAt(pi, s); return Ctx.pt(q, sd * (Ctx.edge(q, sd) + out)); };
  let s = -1;
  if (ctx.track.id === 'chinatown-sprint') { const sand = pi.p.samples.find((q) => q.surface === 'sand'); if (sand) s = sand.s - 1; }
  else for (let t = s0; t < Math.min(pi.p.length * 0.6, s0 + 50); t += 1.5) {
    const q = ctx.frameAt(pi, t);
    if (q.solid && [1, -1].every((sd) => free(leg(t, sd), q, 0.7))) { s = t + 2; break; }
  }
  if (s < 0) return [b.commitS, false];
  for (let t = s0; t < s - 4; t += 1) {
    const g = ctx.frameAt(pi, t), p = Ctx.pt(g, -b.side * (Ctx.edge(g, -b.side) + 1.1));
    if (g.solid && free(p, g, 1.0)) return [s, true];
  }
  return [s, false];
}
