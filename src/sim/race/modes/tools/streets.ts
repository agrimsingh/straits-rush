// Laying and checking errand routes on the city's lane graph.
import { headingFrom, wrapAngle } from '../../../../core/math';
import type { Lane, LaneHit, Roads, Route } from '../../../../world/roads/sim/api';
import type { TrackRuntime } from '../../../trackTypes';
import { world } from '../../../world';
import { inArea } from '../roam/content';
import { dense, targets, type P } from './drive';
import type { ErrandDef, Spot } from '../roam/types';

export interface Q { x: number; y: number; z: number }
const dist = (a: P, b: P) => Math.hypot(a.x - b.x, a.z - b.z);
const SHARP = new Set(['left', 'right']);

export const usable = (l: Lane) => !l.restricted && l.roadKind !== 'service' && l.roadKind !== 'motorway' && l.grade !== 'tunnel' && l.grade !== 'trench';

export function cum(p: P[]): number[] { const c = [0]; for (let i = 1; i < p.length; i++) c.push(c[i - 1] + dist(p[i - 1], p[i])); return c; }

export class Line {
  readonly c: number[];
  constructor(readonly p: Q[]) { this.c = cum(p); }
  get length() { return this.c[this.c.length - 1]; }
  at(s: number, lat = 0): Spot & Q & { heading: number } {
    s = Math.max(0, Math.min(this.length - 1e-6, s));
    let i = 0;
    while (i < this.p.length - 2 && this.c[i + 1] < s) i++;
    const a = this.p[i], b = this.p[i + 1], d = Math.max(1e-6, this.c[i + 1] - this.c[i]), u = (s - this.c[i]) / d;
    const dx = (b.x - a.x) / d, dz = (b.z - a.z) / d;
    return { x: a.x + (b.x - a.x) * u + dz * lat, y: a.y + (b.y - a.y) * u, z: a.z + (b.z - a.z) * u - dx * lat, heading: headingFrom(dx, dz) };
  }
  turn(s: number, w = 15) { return Math.abs(wrapAngle(this.at(s + w).heading - this.at(s - w).heading)); }
  slice(a: number, b: number): Line { const n = Math.max(1, Math.round((b - a) / 4)); return new Line(Array.from({ length: n + 1 }, (_, i) => { const q = this.at(a + ((b - a) * i) / n); return { x: q.x, y: q.y, z: q.z }; })); }
  /** Round off lane hops and kinks. */
  smooth(w = 2): Line {
    return new Line(this.p.map((q, i) => {
      const k = Math.min(w, i, this.p.length - 1 - i);
      if (!k) return q;
      let x = 0, y = 0, z = 0;
      for (let j = i - k; j <= i + k; j++) { x += this.p[j].x; y += this.p[j].y; z += this.p[j].z; }
      return { x: x / (2 * k + 1), y: y / (2 * k + 1), z: z / (2 * k + 1) };
    }));
  }
}

export class Streets {
  g: Roads['laneGraph'];
  constructor(readonly roads: Roads, readonly rt: TrackRuntime) { this.g = roads.laneGraph; }

  name(id: number) { return this.roads.edge(this.g.lane(id).edge).name ?? ''; }

  /** One candidate lane per carriageway near a point. */
  near(p: P & { heading?: number }, r = 25, road?: string): LaneHit[] {
    const seen = new Map<string, LaneHit>();
    const wide = this.g.nearest(p.x, p.z, { maxDist: road ? 150 : 60, y: p.y, heading: p.heading, filter: (l) => usable(l) && (!road || (this.name(l.id) === road && l.grade === 'ground')) });
    if (!wide) return [];
    const R = road ? 60 : r;
    for (const id of this.g.lanesIn(wide.x - R, wide.z - R, wide.x + R, wide.z + R)) {
      const l = this.g.lane(id);
      if (l.kind !== 'lane' || !usable(l) || (road && (this.name(id) !== road || l.grade !== 'ground'))) continue;
      const h = this.g.nearest(p.x, p.z, { maxDist: R + wide.dist + 20, filter: (q) => q.id === id });
      if (!h) continue;
      const key = `${l.dir}:${Math.round(h.heading / 1.3)}`, o = seen.get(key);
      if (!o || h.dist < o.dist) seen.set(key, h);
    }
    const score = (h: LaneHit) => h.dist + (p.y !== undefined ? Math.abs(h.y - p.y) * 4 : 0) + (p.heading !== undefined ? Math.abs(wrapAngle(h.heading - p.heading)) * 15 : 0);
    const all = [...seen.values()].filter((h) => road || h.dist < wide.dist + 15).sort((a, b) => score(a) - score(b));
    return all.length ? all.slice(0, 4) : [wide];
  }

  poly(r: Route, a: LaneHit, b: LaneHit): Q[] {
    const out: Q[] = [];
    r.lanes.forEach((id, i) => {
      const L = this.g.lane(id).length, s0 = i === 0 ? Math.min(L, a.s) : 0, s1 = i === r.lanes.length - 1 ? Math.min(L, b.s) : L;
      if (s1 < s0) return;
      const n = Math.max(1, Math.ceil((s1 - s0) / 4));
      for (let k = i ? 1 : 0; k <= n; k++) { const q = this.g.sample(id, s0 + ((s1 - s0) * k) / n); out.push({ x: q.x, y: q.y, z: q.z }); }
    });
    return out;
  }

  leg(a: P & { heading?: number }, b: P, o: { roads?: [string?, string?]; from?: LaneHit; avoid?: boolean } = {}): { pts: Q[]; end: LaneHit } | null {
    const A = o.from ? [o.from] : this.near(a, 20, o.roads?.[0]), B = this.near(b, 20, o.roads?.[1]);
    let best: { pts: Q[]; end: LaneHit } | null = null, bc = Infinity;
    const span = dist(a, b);
    for (const i of A) for (const j of B) {
      const r = this.g.route(i.lane, j.lane, { vehicle: 'any', maxCost: span / 5 + 120, avoidRestricted: true, penalty: o.avoid ? (l) => (usable(l) ? 0 : 60) + (l.turn === 'uturn' ? 200 : SHARP.has(l.turn) ? 6 : 0) + (l.kind === 'lane' && l.roadKind === 'minor' ? 3 : 0) + (l.roadKind === 'trunk' && l.grade !== 'ground' ? 20 : 0) : undefined });
      if (!r) continue;
      const pts = this.poly(r, i, j);
      if (pts.length < 2) continue;
      const c = cum(pts).at(-1)! + (i.dist + j.dist) * 3 + (a.heading !== undefined ? Math.abs(wrapAngle(i.heading - a.heading)) * 60 : 0) + (a.y !== undefined ? Math.abs(i.y - a.y) * 20 : 0);
      if (c < bc) { bc = c; const lane = r.lanes.at(-1)!; best = { pts, end: { ...this.g.sample(lane, Math.min(j.s, this.g.lane(lane).length)), lane, dist: 0, lat: 0 } }; }
    }
    return best;
  }

  chain(via: { x: number; z: number; road?: string }[], avoid = true): Line | null {
    let pts: Q[] = [], from: LaneHit | undefined;
    for (let i = 1; i < via.length; i++) {
      const l = this.leg(via[i - 1], via[i], { roads: [via[i - 1].road, via[i].road], from, avoid });
      if (!l) return null;
      pts = pts.concat(l.pts); from = l.end;
    }
    const line = new Line(pts);
    return line.slice(0, line.length).smooth(2);
  }

  /** Street route through an errand's targets. */
  pathFor(e: ErrandDef): { pts: Q[]; straight: number; unrouted: number } {
    const o = e.objective;
    if (e.route) return { pts: dense([e.start, ...e.route]) as Q[], straight: cum(e.route).at(-1)!, unrouted: 0 };
    if (o.type === 'stunts' && o.line) return { pts: dense([e.start, ...o.line]) as Q[], straight: cum(o.line).at(-1)!, unrouted: 0 };
    if (o.type === 'chase' || o.type === 'shadow') return { pts: dense([e.start, ...o.path]) as Q[], straight: cum(o.path).at(-1)!, unrouted: 0 };
    const pts: Q[] = [{ x: e.start.x, y: e.start.y ?? 0, z: e.start.z }];
    let a: P & { heading?: number } = e.start, straight = 0, unrouted = 0;
    for (const b of targets(o)) {
      straight += dist(a, b);
      const direct = this.clear(a, b);
      const l = direct ? null : this.leg(a, b);
      if (l) pts.push(...l.pts.slice(1, -1));
      else if (!direct) unrouted++;
      pts.push({ x: b.x, y: b.y ?? 0, z: b.z });
      const q = pts[Math.max(0, pts.length - 3)];
      a = { ...b, heading: headingFrom(b.x - q.x, b.z - q.z) };
    }
    const z = pts.at(-1)!, y = pts[Math.max(0, pts.length - 3)], d = Math.max(1, dist(z, y));
    pts.push({ x: z.x + ((z.x - y.x) / d) * 20, y: z.y, z: z.z + ((z.z - y.z) / d) * 20 });
    return { pts, straight, unrouted };
  }

  clear(a: P, b: P): boolean {
    const n = Math.ceil(dist(a, b) / 4);
    for (let i = 0; i <= n; i++) {
      const u = n ? i / n : 0, x = a.x + (b.x - a.x) * u, z = a.z + (b.z - a.z) * u, y = a.y !== undefined && b.y !== undefined ? a.y + (b.y - a.y) * u : undefined;
      if (!this.roads.isOnRoad(x, z, y, 0.5) || (y !== undefined && this.rt.wallAt({ x, y: y + 0.3, z }, 0.8))) return false;
    }
    return true;
  }

  /** What is wrong with a spot, if anything. */
  check(s: Spot, lot = false): { kind: string; issue: string | null } {
    const g = world.groundHeight(s.x, s.z);
    const y = s.y ?? this.rt.groundAt({ x: s.x, y: g + 3, z: s.z }, 30)?.y ?? g;
    const hit = this.roads.surfaceAt(s.x, s.z, y);
    const kind = hit?.kind ?? 'none';
    const lane = this.g.nearest(s.x, s.z, { maxDist: 30, y, connectors: true });
    let issue: string | null = null;
    if (!inArea(s)) issue = 'outside the play area';
    else if (lot) issue = !hit || hit.kind === 'water' || hit.offroad > 0.5 ? `surface ${kind}` : this.rt.wallAt({ x: s.x, y: y + 0.3, z: s.z }, 2) ? 'inside a wall' : null;
    else if (kind !== 'road' && kind !== 'junction') issue = `surface ${kind}`;
    else if (Math.abs(hit!.y - y) > 1) issue = 'height off the road';
    else if (lane && Math.abs(lane.y - y) > 2) issue = 'wrong level';
    else if (this.rt.wallAt({ x: s.x, y: y + 0.3, z: s.z }, 1)) issue = 'inside a wall';
    return { kind, issue };
  }
}
