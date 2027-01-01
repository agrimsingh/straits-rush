// A carriageway graph over the loaded lanes, for laying out free-roam content.
import { headingFrom, wrapAngle } from '../../../../core/math';
import { world } from '../../../world';
import { hashSeed, type Rng } from '../../rng';
import { MODES_TUNING } from '../tuning';
import type { Spot } from './types';

const G = MODES_TUNING.roam.city;

/** Metres kept clear inside the edge of the playable world. */
export const AREA_MARGIN = 100;
export interface Bounds { minX: number; minZ: number; maxX: number; maxZ: number }
export const inArea = (p: { x: number; z: number }, margin = AREA_MARGIN, b: Bounds = world.bounds) =>
  p.x >= b.minX + margin && p.x <= b.maxX - margin && p.z >= b.minZ + margin && p.z <= b.maxZ - margin;

export interface Q { x: number; y: number; z: number }
export interface Pose3 extends Q { heading: number }

// The parts of the roads service read here.
export interface LaneLike {
  id: number; kind: string; edge: number; dir: number; index: number; length: number; width: number;
  turn: string; roadKind: string; grade: string; restricted: boolean; next: readonly number[]; prev?: readonly number[];
  bus?: string;
}
export interface EdgeLike { id: number; name?: string | null; district?: string; width: number; link?: boolean; slip?: boolean; inBuilding?: boolean; roundabout?: boolean; oneway?: boolean; pts?: ArrayLike<number> }
export interface GraphLike {
  lanes: readonly LaneLike[];
  sample(id: number, s: number, lateral?: number): Pose3 & { s?: number };
  nearest(x: number, z: number, o: { maxDist?: number; y?: number; heading?: number; filter?: (l: LaneLike) => boolean }): (Pose3 & { lane: number; s: number; dist: number }) | null;
  busStops?: readonly { name: string; lane: number; s: number; services?: readonly string[] }[];
}
export interface RoadsSource {
  laneGraph: GraphLike;
  edge(id: number): EdgeLike;
  surfaceAt?(x: number, z: number, y?: number): { y: number; kind: string; offroad: number } | null;
  groundHeight?(x: number, z: number): number;
  isOnRoad?(x: number, z: number, y?: number, margin?: number): boolean;
  gantries?(): { x: number; z: number; at?: { edge: number; s: number } }[];
  data?: { release?: string };
}

export const dist = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.hypot(a.x - b.x, a.z - b.z);
const r1 = (v: number) => Math.round(v * 10) / 10;
export const spotOf = (p: Q): Spot & Q => ({ x: r1(p.x), y: Math.round(p.y * 100) / 100, z: r1(p.z) });
export const roundHeading = (h: number) => Math.round(h * 1000) / 1000;

/** Polyline with arc-length lookup. */
export class Line {
  readonly c: number[] = [0];
  constructor(readonly p: Q[]) { for (let i = 1; i < p.length; i++) this.c.push(this.c[i - 1] + dist(p[i - 1], p[i])); }
  get length() { return this.c[this.c.length - 1]; }
  private seg(s: number) { let lo = 0, hi = this.p.length - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (this.c[m] <= s) lo = m; else hi = m; } return lo; }
  at(s: number, lat = 0): Pose3 {
    s = Math.max(0, Math.min(this.length, s));
    const i = this.seg(s), a = this.p[i], b = this.p[i + 1] ?? a, d = Math.max(1e-6, (this.c[i + 1] ?? 0) - this.c[i]), u = Math.min(1, (s - this.c[i]) / d);
    const dx = (b.x - a.x) / d, dz = (b.z - a.z) / d;
    return { x: a.x + (b.x - a.x) * u + dz * lat, y: a.y + (b.y - a.y) * u, z: a.z + (b.z - a.z) * u - dx * lat, heading: headingFrom(dx, dz) };
  }
  /** Signed turn across `w` metres either side of s. */
  bend(s: number, w = 15) { const a = this.at(s - w), m = this.at(s), b = this.at(s + w); return dist(a, m) < 1 || dist(m, b) < 1 ? 0 : wrapAngle(headingFrom(b.x - m.x, b.z - m.z) - headingFrom(m.x - a.x, m.z - a.z)); }
  turn(s: number, w = 15) { return Math.abs(this.bend(s, w)); }
  slice(a: number, b: number, step = 5): Line {
    const n = Math.max(1, Math.round((b - a) / step)), out: Q[] = [];
    for (let i = 0; i <= n; i++) { const q = this.at(a + ((b - a) * i) / n); out.push({ x: q.x, y: q.y, z: q.z }); }
    return new Line(out);
  }
  smooth(w = 2): Line {
    return new Line(this.p.map((q, i) => {
      const k = Math.min(w, i, this.p.length - 1 - i);
      if (!k) return q;
      let x = 0, y = 0, z = 0;
      for (let j = i - k; j <= i + k; j++) { x += this.p[j].x; y += this.p[j].y; z += this.p[j].z; }
      const n = 2 * k + 1;
      return { x: x / n, y: y / n, z: z / n };
    }));
  }
  /** Arc positions of distinct corners. */
  corners(min = 0.8): number[] {
    const out: number[] = [];
    for (let s = 20; s < this.length - 20; s += 5) {
      if (this.turn(s, 25) < min) continue;
      let best = s;
      for (let q = s; q < Math.min(this.length - 10, s + 40); q += 5) if (this.turn(q, 15) > this.turn(best, 15)) best = q;
      out.push(best); s = best + 45;
    }
    return out;
  }
  /** Drop points that add nothing to the shape. */
  thin(tol = 1, max = 80): (Spot & Q)[] {
    const keep = new Uint8Array(this.p.length), stack: [number, number][] = [[0, this.p.length - 1]];
    keep[0] = keep[this.p.length - 1] = 1;
    while (stack.length) {
      const [a, b] = stack.pop()!;
      if (b - a < 2) continue;
      const A = this.p[a], B = this.p[b], dx = B.x - A.x, dz = B.z - A.z, l2 = dx * dx + dz * dz || 1e-9;
      let w = 0, at = -1;
      for (let i = a + 1; i < b; i++) {
        const u = Math.max(0, Math.min(1, ((this.p[i].x - A.x) * dx + (this.p[i].z - A.z) * dz) / l2));
        const e = Math.hypot(this.p[i].x - A.x - dx * u, this.p[i].z - A.z - dz * u) + Math.abs(this.p[i].y - (A.y + (B.y - A.y) * u)) * 2;
        if (e > w) { w = e; at = i; }
      }
      if (w <= tol) { if (this.c[b] - this.c[a] <= max) continue; at = (a + b) >> 1; }
      keep[at] = 1; stack.push([a, at], [at, b]);
    }
    return this.p.filter((_, i) => keep[i]).map(spotOf);
  }
}

/** Speed model along a street line. */
export class Pace {
  readonly v: Float64Array; readonly t: Float64Array; readonly d: number; readonly n: number;
  constructor(readonly line: Line, top = G.top) {
    const n = (this.n = Math.max(1, Math.ceil(line.length / 5))), d = (this.d = line.length / n);
    this.v = new Float64Array(n + 1); this.t = new Float64Array(n + 1);
    for (let i = 0; i <= n; i++) {
      const c = line.turn(i * d, 12) / 12;
      this.v[i] = Math.max(G.floor, Math.min(top, Math.sqrt(G.grip / Math.max(c, 1e-4))));
    }
    for (let i = n - 1; i >= 0; i--) this.v[i] = Math.min(this.v[i], Math.sqrt(this.v[i + 1] ** 2 + 2 * G.brake * d));
    this.v[0] = 0;
    for (let i = 1; i <= n; i++) this.v[i] = Math.min(this.v[i], Math.sqrt(this.v[i - 1] ** 2 + 2 * G.accel * d));
    for (let i = 0; i < n; i++) this.t[i + 1] = this.t[i] + (2 * d) / Math.max(1, this.v[i] + this.v[i + 1]);
  }
  time(s: number) { const f = Math.max(0, Math.min(this.n, s / this.d)), i = Math.min(this.n - 1, Math.floor(f)); return this.t[i] + (this.t[i + 1] - this.t[i]) * (f - i); }
  /** Distance covered in `t` seconds. */
  reach(t: number) { let i = 0; while (i < this.n && this.t[i + 1] < t) i++; return i >= this.n ? this.line.length : (i + (t - this.t[i]) / Math.max(1e-6, this.t[i + 1] - this.t[i])) * this.d; }
  trace(dt = 0.5, max = 60) { const out = [0]; for (let t = dt; t <= Math.min(max, this.t[this.n] + dt); t += dt) out.push(this.reach(t)); return out; }
}

export interface Move { to: number; via: number; turn: string }
export interface Way {
  id: number; edge: number; dir: number; lane: number; lanes: number; length: number; width: number;
  kind: string; rank: number; grade: string; name: string; district: string;
  a: Pose3; b: Pose3; mid: Pose3;
  moves: Move[]; back: number[];
  /** In the largest connected part. */
  live: boolean;
  /** Off-centre shift from the chosen lane to the middle of the carriageway. */
  shift: number;
  minorLink: boolean;
}

const RANK: Record<string, number> = { trunk: 5, primary: 5, secondary: 4, tertiary: 3, minor: 2 };

class Heap {
  k: number[] = []; v: number[] = [];
  push(key: number, val: number) { let i = this.k.length; this.k.push(key); this.v.push(val); while (i > 0) { const p = (i - 1) >> 1; if (this.k[p] <= key) break; this.k[i] = this.k[p]; this.v[i] = this.v[p]; i = p; } this.k[i] = key; this.v[i] = val; }
  pop() {
    const top = this.v[0], key = this.k.pop()!, val = this.v.pop()!, n = this.k.length;
    if (n) {
      let i = 0;
      for (;;) { let c = 2 * i + 1; if (c >= n) break; if (c + 1 < n && this.k[c + 1] < this.k[c]) c++; if (this.k[c] >= key) break; this.k[i] = this.k[c]; this.v[i] = this.v[c]; i = c; }
      this.k[i] = key; this.v[i] = val;
    }
    return top;
  }
}

export interface Tree { cost: Float64Array; from: Int32Array; via: Int32Array; root: number }

export interface Roam { w: Way; s: number; cost: Float64Array; from: Int32Array; how: Int32Array }

export class Network {
  readonly ways: Way[] = [];
  readonly byLane = new Map<number, number>();
  readonly g: GraphLike;
  readonly sig: string;
  private geo = new Map<number, Q[]>();
  private blocked = new Map<number, boolean>();

  constructor(readonly roads: RoadsSource, readonly wall: (x: number, y: number, z: number, r: number) => boolean = () => false, readonly bounds: Bounds = { ...world.bounds }) {
    this.g = roads.laneGraph;
    const groups = new Map<number, LaneLike[]>();
    for (const l of this.g.lanes) {
      if (l.kind !== 'lane' || l.restricted || !RANK[l.roadKind] || l.grade === 'tunnel' || l.grade === 'trench' || l.length < 1) continue;
      const key = l.edge * 2 + (l.dir < 0 ? 1 : 0), a = groups.get(key);
      if (a) a.push(l); else groups.set(key, [l]);
    }
    let h = hashSeed('network');
    for (const ls of groups.values()) {
      const l = ls[Math.floor((ls.length - 1) / 2)], e = roads.edge(l.edge);
      if (!e || e.inBuilding) continue;
      const a = this.g.sample(l.id, 0), b = this.g.sample(l.id, l.length);
      if (!this.inside(a, AREA_MARGIN + 10) || !this.inside(b, AREA_MARGIN + 10)) continue;
      const mid = this.g.sample(l.id, l.length / 2);
      const id = this.ways.length;
      // Lanes count from the left; positive shift is left.
      const shift = -((ls.length - 1) / 2 - ls.indexOf(l)) * l.width;
      this.ways.push({ id, edge: l.edge, dir: l.dir, lane: l.id, lanes: ls.length, length: l.length, width: ls.length * l.width, kind: l.roadKind, rank: RANK[l.roadKind], grade: l.grade, name: e.name ?? '', district: e.district || 'city', a, b, mid, moves: [], back: [], live: false, shift, minorLink: !!(e.link || e.slip) });
      for (const q of ls) this.byLane.set(q.id, id);
      h = Math.imul(h ^ Math.round(a.x * 7 + b.z * 13 + l.length), 0x01000193) >>> 0;
    }
    this.sig = h.toString(36);
    for (const ls of groups.values()) {
      const from = this.byLane.get(ls[0].id);
      if (from === undefined) continue;
      const w = this.ways[from], seen = new Map<number, Move>();
      for (const l of [this.g.lanes[w.lane], ...ls]) for (const n of l.next) {
        const c = this.g.lanes[n];
        if (!c || c.turn === 'uturn') continue;
        const to = c.kind === 'lane' ? this.byLane.get(n) : this.byLane.get(c.next[0]);
        if (to === undefined || to === from || seen.has(to)) continue;
        const o = this.ways[to];
        if (o.edge === w.edge || Math.abs(wrapAngle(o.a.heading - w.b.heading)) > 2.3) continue;
        seen.set(to, { to, via: c.kind === 'lane' ? -1 : n, turn: c.turn });
      }
      w.moves = [...seen.values()].sort((x, y) => x.to - y.to);
      for (const m of w.moves) this.ways[m.to].back.push(from);
    }
    this.connect();
  }

  /** Mark the largest connected part. Karts may turn around, so direction is ignored here. */
  private connect() {
    const W = this.ways, comp = new Int32Array(W.length).fill(-1);
    let best = -1, size = 0;
    for (const s of W) {
      if (comp[s.id] >= 0) continue;
      let len = 0; const st = [s.id]; comp[s.id] = s.id;
      while (st.length) {
        const w = W[st.pop()!]; len += w.length;
        for (const v of [...w.back, ...w.moves.map((m) => m.to)]) if (comp[v] < 0) { comp[v] = s.id; st.push(v); }
      }
      if (len > size) { size = len; best = s.id; }
    }
    for (const w of W) w.live = comp[w.id] === best;
  }

  private alive: Way[] | null = null;
  get live() { return (this.alive ??= this.ways.filter((w) => w.live)); }
  inside(p: { x: number; z: number }, margin = AREA_MARGIN) { return inArea(p, margin, this.bounds); }

  pose(w: Way, s: number, lat = 0): Pose3 { return this.g.sample(w.lane, Math.max(0, Math.min(w.length, s)), w.shift + lat); }

  /** Centre line of a carriageway or connector. */
  points(w: Way): Q[] {
    let p = this.geo.get(w.lane);
    if (!p) { const n = Math.max(1, Math.ceil(w.length / 6)); p = []; for (let i = 0; i <= n; i++) { const q = this.pose(w, (w.length * i) / n); p.push({ x: q.x, y: q.y, z: q.z }); } this.geo.set(w.lane, p); }
    return p;
  }
  private viaPoints(id: number): Q[] {
    if (id < 0) return [];
    let p = this.geo.get(id);
    if (!p) { const L = this.g.lanes[id].length, n = Math.max(1, Math.ceil(L / 4)); p = []; for (let i = 1; i < n; i++) { const q = this.g.sample(id, (L * i) / n); p.push({ x: q.x, y: q.y, z: q.z }); } this.geo.set(id, p); }
    return p;
  }

  /** Whether something solid stands on a carriageway. */
  isBlocked(w: Way): boolean {
    let b = this.blocked.get(w.id);
    if (b === undefined) {
      b = false;
      for (let s = 2; s < w.length; s += 6) { const q = this.pose(w, s); if (this.wall(q.x, q.y, q.z, G.clearance)) { b = true; break; } }
      this.blocked.set(w.id, b);
    }
    return b;
  }
  moveBlocked(m: Move): boolean {
    if (this.isBlocked(this.ways[m.to])) return true;
    if (m.via < 0) return false;
    const k = -1 - m.via;
    let b = this.blocked.get(k);
    if (b === undefined) { b = this.viaPoints(m.via).some((q) => this.wall(q.x, q.y, q.z, G.clearance)); this.blocked.set(k, b); }
    return b;
  }

  /** Nearest live carriageway. */
  near(x: number, z: number, max = 150, o: { y?: number; heading?: number; filter?: (w: Way) => boolean } = {}): { w: Way; s: number; dist: number } | null {
    const h = this.g.nearest(x, z, { maxDist: max, y: o.y, heading: o.heading, filter: (l) => { const i = this.byLane.get(l.id); return i !== undefined && this.ways[i].live && (!o.filter || o.filter(this.ways[i])); } });
    if (!h) return null;
    const w = this.ways[this.byLane.get(h.lane)!];
    return { w, s: Math.min(w.length, h.s), dist: h.dist };
  }

  private gap(a: Way, m: Move) { return m.via < 0 ? dist(a.b, this.ways[m.to].a) : this.g.lanes[m.via].length; }

  /** Shortest drives from the end of `root`. Costs are metres to the start of each carriageway. */
  tree(root: number, max = 1500, o: { stop?: number; turns?: number; check?: boolean } = {}): Tree {
    const n = this.ways.length, cost = new Float64Array(n).fill(Infinity), from = new Int32Array(n).fill(-1), via = new Int32Array(n).fill(-1);
    const heap = new Heap(), done = new Uint8Array(n);
    const expand = (u: number, base: number) => {
      const w = this.ways[u];
      for (const m of w.moves) {
        if (done[m.to] || (o.check && this.moveBlocked(m))) continue;
        const c = base + this.gap(w, m) + (m.turn === 'left' || m.turn === 'right' ? (o.turns ?? 0) : 0);
        if (c < cost[m.to] && c <= max) { cost[m.to] = c; from[m.to] = u; via[m.to] = m.via; heap.push(c, m.to); }
      }
    };
    expand(root, 0);
    while (heap.k.length) {
      const u = heap.pop();
      if (done[u]) continue;
      done[u] = 1;
      if (u === o.stop) break;
      expand(u, cost[u] + this.ways[u].length);
    }
    return { cost, from, via, root };
  }

  /** Carriageways and connectors from the tree root to `to`. */
  steps(t: Tree, to: number): { w: number; via: number }[] | null {
    if (!Number.isFinite(t.cost[to])) return null;
    const out: { w: number; via: number }[] = [];
    for (let u = to; ;) {
      out.push({ w: u, via: t.via[u] });
      u = t.from[u];
      if (u === t.root) break;
    }
    out.push({ w: t.root, via: -1 });
    return out.reverse();
  }

  line(steps: { w: number; via: number }[], s0 = 0, s1?: number): Line {
    const out: Q[] = [];
    const push = (q: Q) => { const l = out[out.length - 1]; if (!l || dist(l, q) > 1) out.push({ x: q.x, y: q.y, z: q.z }); };
    steps.forEach((st, i) => {
      const w = this.ways[st.w];
      if (i) for (const q of this.viaPoints(st.via)) push(q);
      const a = i === 0 ? s0 : 0, b = i === steps.length - 1 ? (s1 ?? w.length) : w.length;
      if (a === 0 && b >= w.length) for (const q of this.points(w)) push(q);
      else { const n = Math.max(1, Math.ceil((b - a) / 6)); for (let k = 0; k <= n; k++) push(this.pose(w, a + ((b - a) * k) / n)); }
    });
    if (out.length < 2) { const w = this.ways[steps[0].w], q = this.pose(w, s0); out.push({ x: q.x - Math.sin(q.heading) * 2, y: q.y, z: q.z - Math.cos(q.heading) * 2 }); }
    const L = new Line(out);
    return L.slice(0, L.length).smooth(2);
  }

  /** Drive between two points on the network. */
  drive(a: { w: Way; s: number }, b: { w: Way; s: number }, max = 2000): Line | null {
    if (a.w === b.w && b.s > a.s + 2) return this.line([{ w: a.w.id, via: -1 }], a.s, b.s);
    const st = this.steps(this.tree(a.w.id, max, { stop: b.w.id, check: true }), b.w.id);
    return st ? this.line(st, a.s, b.s) : null;
  }

  // ---- Undirected travel, as karts drive when traffic is cleared.

  private free: { nodes: Q[]; of: Map<number, [number, number]>; adj: { to: number; len: number; w: number; rev: boolean }[][] } | null = null;
  private freeGraph() {
    if (this.free) return this.free;
    const W = this.live, parent = new Int32Array(this.ways.length * 2).map((_, i) => i);
    const find = (i: number): number => { while (parent[i] !== i) { parent[i] = parent[parent[i]]; i = parent[i]; } return i; };
    const join = (a: number, b: number) => { parent[find(a)] = find(b); };
    const twin = new Map<number, Way>();
    for (const w of W) {
      for (const m of w.moves) join(w.id * 2 + 1, m.to * 2);
      const o = twin.get(w.edge);
      if (o) { join(o.id * 2, w.id * 2 + 1); join(o.id * 2 + 1, w.id * 2); } else twin.set(w.edge, w);
    }
    const idx = new Map<number, number>(), nodes: Q[] = [], of = new Map<number, [number, number]>(), adj: { to: number; len: number; w: number; rev: boolean }[][] = [];
    const node = (k: number, p: Q) => { const r = find(k); let i = idx.get(r); if (i === undefined) { i = nodes.length; idx.set(r, i); nodes.push({ x: p.x, y: p.y, z: p.z }); adj.push([]); } return i; };
    for (const w of W) {
      const a = node(w.id * 2, w.a), b = node(w.id * 2 + 1, w.b);
      of.set(w.id, [a, b]);
      if (a === b || twin.get(w.edge) !== w) continue;
      adj[a].push({ to: b, len: w.length, w: w.id, rev: false });
      adj[b].push({ to: a, len: w.length, w: w.id, rev: true });
    }
    return (this.free = { nodes, of, adj });
  }

  /** Undirected distances from a point on a carriageway. */
  roam(w: Way, s: number, max = 800): Roam {
    const F = this.freeGraph(), n = F.nodes.length, cost = new Float64Array(n).fill(Infinity), from = new Int32Array(n).fill(-1), how = new Int32Array(n).fill(-1);
    const [a, b] = F.of.get(w.id)!, heap = new Heap();
    cost[a] = s; heap.push(s, a);
    if (w.length - s < cost[b]) { cost[b] = w.length - s; heap.push(cost[b], b); }
    const done = new Uint8Array(n);
    while (heap.k.length) {
      const u = heap.pop();
      if (done[u]) continue;
      done[u] = 1;
      for (const e of F.adj[u]) {
        const c = cost[u] + e.len + 12;
        if (c < cost[e.to] && c <= max && !this.isBlocked(this.ways[e.w])) { cost[e.to] = c; from[e.to] = u; how[e.to] = e.rev ? -1 - e.w : e.w; heap.push(c, e.to); }
      }
    }
    return { w, s, cost, from, how };
  }

  roamCost(r: Roam, w: Way, s: number): number {
    if (w.edge === r.w.edge) return Math.abs((w === r.w ? s : w.length - s) - r.s);
    const [a, b] = this.freeGraph().of.get(w.id)!;
    return Math.min(r.cost[a] + s, r.cost[b] + w.length - s);
  }

  roamLine(r: Roam, w: Way, s: number): Line | null {
    const F = this.freeGraph(), out: Q[] = [];
    const seg = (v: Way, x: number, y: number) => { const n = Math.max(1, Math.ceil(Math.abs(y - x) / 6)); for (let i = 0; i <= n; i++) { const q = this.pose(v, x + ((y - x) * i) / n), l = out[out.length - 1]; if (!l || dist(l, q) > 1) out.push({ x: q.x, y: q.y, z: q.z }); } };
    if (w.edge === r.w.edge) seg(r.w, r.s, w === r.w ? s : w.length - s);
    else {
      const [a, b] = F.of.get(w.id)!, viaA = r.cost[a] + s <= r.cost[b] + w.length - s, end = viaA ? a : b;
      if (!Number.isFinite(r.cost[end])) return null;
      const chain: number[] = [];
      let u = end;
      while (r.from[u] >= 0) { chain.push(r.how[u]); u = r.from[u]; }
      seg(r.w, r.s, u === F.of.get(r.w.id)![0] ? 0 : r.w.length);
      for (const h of chain.reverse()) { const v = this.ways[h < 0 ? -1 - h : h]; if (h < 0) seg(v, v.length, 0); else seg(v, 0, v.length); }
      seg(w, viaA ? 0 : w.length, s);
    }
    if (out.length < 2) return null;
    const L = new Line(out);
    return L.slice(0, L.length).smooth(2);
  }

  /**
   * Wander forward from a point for `len` metres. `wind` 0 keeps straight, 1 seeks corners.
   */
  walk(w: Way, s0: number, len: number, rng: Rng, o: { wind?: number; avoid?: (w: Way) => number; minRank?: number } = {}): { line: Line; steps: { w: number; via: number }[] } {
    const steps = [{ w: w.id, via: -1 }], used = new Set([w.edge]);
    const wind = o.wind ?? 0;
    let cur = w, run = w.length - s0, since = run;
    while (run < len) {
      let best: Move | null = null, bs = -Infinity;
      for (const m of cur.moves) {
        const n = this.ways[m.to];
        if (used.has(n.edge) || this.moveBlocked(m)) continue;
        const sharp = m.turn === 'left' || m.turn === 'right' ? 1 : Math.min(1, Math.abs(wrapAngle(n.a.heading - cur.b.heading)) / 1.2);
        let sc = rng.next() * 1.2 + n.rank * 0.5 - (o.avoid?.(n) ?? 0);
        if (n.rank < (o.minRank ?? 0)) sc -= 4;
        if (n.minorLink) sc -= 1.5;
        if (wind > 0) sc += sharp * (since > 110 ? 5 * wind : -3) + (n.rank > 4 ? -0.5 : 0);
        else sc += -sharp * 5 + (n.name && n.name === cur.name ? 1.5 : 0);
        // Prefer moves that lead somewhere.
        if (!n.moves.some((q) => !used.has(this.ways[q.to].edge))) sc -= 8;
        if (sc > bs) { bs = sc; best = m; }
      }
      if (!best) break;
      const n = this.ways[best.to], add = this.gap(cur, best) + n.length;
      since = best.turn === 'left' || best.turn === 'right' ? n.length : since + add;
      steps.push({ w: n.id, via: best.via }); used.add(n.edge);
      run += add; cur = n;
    }
    const L = this.line(steps, s0);
    return { line: L.length > len ? L.slice(0, len) : L, steps };
  }
}
