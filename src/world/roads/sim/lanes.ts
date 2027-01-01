// Directed lane graph with smooth junction connectors and routing.
import { frameAt, headingOf, laneCenter, wrapAngle, cumulative, frames, offX, offZ } from '../kit/geom';
import { stopLineS as liveStopLine } from '../kit/footway';
import type { City } from '../kit/city';
import { KERB_HEIGHT, type Crossing, type Feature, type Grade, type LaneSpec, type ParkingStretch, type RoadData, type RoadEdge, type RoadKind, type SignalState, type Turn } from '../kit/types';
import { signalState } from '../kit/signal-timing';
import { assignLanes, banSet, junctionMovements, RANK, turnSide } from './movements';
import type { FootData } from './footdata';
import { FlatGrid } from './spatial';

export interface StopLine {
  /** distance along the lane */
  s: number;
  /** controlling SignalController and group, -1 when uncontrolled */
  controller: number;
  group: number;
  /** crossing this stop line protects, or -1 */
  crossing: number;
}

export interface Lane {
  /** dense index into LaneGraph.lanes (valid for this bake only) */
  id: number;
  /** stable key derived from geo ids; use it for anything persisted */
  key: string;
  kind: 'lane' | 'connector';
  /** source edge (for connectors: the edge it leaves) */
  edge: number;
  /** direction along `edge`; 0 on connectors */
  dir: 1 | -1 | 0;
  /** 0 = leftmost */
  index: number;
  /** edge-space s of the lane start (lane start .. end maps linearly) */
  edgeS0: number; edgeS1: number;
  length: number;
  width: number;
  /** m/s */
  speed: number;
  turns: readonly Turn[];
  /** connector movement; 'through' on plain lanes */
  turn: Turn;
  bus: LaneSpec['bus'];
  roadKind: RoadKind;
  grade: Grade;
  restricted: boolean;
  junction: number;
  /** successors and predecessors */
  next: number[]; prev: number[];
  /** neighbours for lane changes, -1 if none */
  left: number; right: number;
  /** controller group gating this connector (or the end of this lane), -1 if none */
  controller: number; group: number;
  stops: StopLine[];
  /** ends at the coverage edge / dead end */
  exit: boolean;
  /** centreline, lazily filled on first read */
  readonly pts: Float32Array;
}

export interface LanePose { x: number; y: number; z: number; heading: number; pitch: number; s: number }
export interface LaneHit extends LanePose { lane: number; dist: number; lat: number }
export interface NearestOpts {
  maxDist?: number;
  /** approximate height to prefer */
  y?: number;
  /** preferred travel heading */
  heading?: number;
  connectors?: boolean;
  filter?: (l: Lane) => boolean;
}
export interface RouteOpts {
  vehicle?: 'car' | 'bus' | 'any';
  avoidRestricted?: boolean;
  /** seconds added per movement */
  penalty?: (l: Lane) => number;
  maxCost?: number;
}
export interface Route { lanes: number[]; length: number; time: number }

export interface GeoRef { edge: number; /** +1 if the geo edge runs a->b */ dir: 1 | -1; lanes: number[] }

export interface LaneCrossing {
  id: number; geo: string; kind: Crossing['kind'];
  width: number; length: number;
  /** kerb points: `a` on the left of the edge, `b` on the right */
  a: { x: number; y: number; z: number }; b: { x: number; y: number; z: number };
  edge: number; edgeS: number;
  controller: number; group: number;
  lanes: { lane: number; s: number }[];
}
export interface BusStop {
  geo: string; code: string; name: string; services: string[];
  lane: number; s: number;
  /** stopping point on the lane centre */
  stop: LanePose;
  /** boarding point on the kerb */
  kerb: { x: number; y: number; z: number };
  shelter: boolean;
}

const cos = Math.cos, sin = Math.sin;
const TURNS_THROUGH: readonly Turn[] = ['through'];

function spline(ax: number, ay: number, az: number, ah: number, bx: number, by: number, bz: number, bh: number, turn: number): number[] {
  const dx = bx - ax, dz = bz - az, d = Math.hypot(dx, dz);
  const adx = -sin(ah), adz = -cos(ah), bdx = -sin(bh), bdz = -cos(bh);
  let k1 = d * 0.4, k2 = d * 0.4;
  const den = adx * bdz - adz * bdx;
  if (Math.abs(den) > 0.2 && Math.abs(turn) < 2.6) {
    const t1 = (dx * bdz - dz * bdx) / den, t2 = (adx * dz - adz * dx) / den;
    if (t1 > 0 && t2 > 0 && t1 < d * 2 && t2 < d * 2) { k1 = t1 * 0.58; k2 = t2 * 0.58; }
  } else if (Math.abs(turn) > 2.4) k1 = k2 = Math.max(d * 0.9, 5);
  const n = Math.max(2, Math.ceil((d * (1 + Math.abs(turn) * 0.3)) / 2.5));
  const out: number[] = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n, u = 1 - t;
    const w0 = u * u * u, w1 = 3 * u * u * t, w2 = 3 * u * t * t, w3 = t * t * t;
    const e = t * t * (3 - 2 * t);
    out.push(w0 * ax + w1 * (ax + adx * k1) + w2 * (bx - bdx * k2) + w3 * bx, ay + (by - ay) * e, w0 * az + w1 * (az + adz * k1) + w2 * (bz - bdz * k2) + w3 * bz);
  }
  return out;
}

class Heap {
  k: number[] = []; v: number[] = [];
  get size() { return this.k.length; }
  push(key: number, val: number) {
    let i = this.k.length; this.k.push(key); this.v.push(val);
    while (i > 0) { const p = (i - 1) >> 1; if (this.k[p] <= key) break; this.k[i] = this.k[p]; this.v[i] = this.v[p]; i = p; }
    this.k[i] = key; this.v[i] = val;
  }
  pop(): number {
    const top = this.v[0], key = this.k.pop()!, val = this.v.pop()!, n = this.k.length;
    if (n) {
      let i = 0;
      for (;;) {
        let c = 2 * i + 1;
        if (c >= n) break;
        if (c + 1 < n && this.k[c + 1] < this.k[c]) c++;
        if (this.k[c] >= key) break;
        this.k[i] = this.k[c]; this.v[i] = this.v[c]; i = c;
      }
      this.k[i] = key; this.v[i] = val;
    }
    return top;
  }
}

class LaneImpl implements Lane {
  id = 0; key = ''; kind: 'lane' | 'connector' = 'lane'; edge = 0; dir: 1 | -1 | 0 = 1; index = 0; edgeS0 = 0; edgeS1 = 0;
  length = 0; width = 3; speed = 10; turns: readonly Turn[] = TURNS_THROUGH; turn: Turn = 'through'; bus: LaneSpec['bus'] = 'none';
  roadKind: RoadKind = 'minor'; grade: Grade = 'ground'; restricted = false; junction = -1; next: number[] = []; prev: number[] = [];
  left = -1; right = -1; controller = -1; group = -1; stops: StopLine[] = []; exit = false;
  /** lateral offset in edge space */
  lat = 0;
  geom: Float32Array | null = null;
  cum: Float32Array | null = null;
  src: RoadEdge | null = null;
  fix0: [number, number] | null = null; fix1: [number, number] | null = null;
  get pts() { return this.load().geom!; }
  load() {
    if (this.geom) return this;
    const e = this.src!, lo = Math.min(this.edgeS0, this.edgeS1), hi = Math.max(this.edgeS0, this.edgeS1);
    const fr = frames(e.pts, e.cum, lo, hi);
    if (this.dir < 0) fr.reverse();
    const L = Math.max(0.01, hi - lo), taper = Math.min(15, L / 2), s0 = fr[0].s;
    const g: number[] = [], at: number[] = [];
    for (const f of fr) { g.push(offX(f, this.lat), f.y, offZ(f, this.lat)); at.push(Math.abs(f.s - s0)); }
    const span = at[at.length - 1];
    // Close each taper with its own vertex so the shift cannot stretch along a longer span.
    for (const cut of [this.fix0 ? taper : -1, this.fix1 ? span - taper : -1]) {
      if (cut <= 0) continue;
      const k = at.findIndex((v) => v > cut);
      if (k < 1 || cut - at[k - 1] < 0.05 || at[k] - cut < 0.05) continue;
      const t = (cut - at[k - 1]) / (at[k] - at[k - 1]), i = k * 3;
      g.splice(i, 0, g[i - 3] + (g[i] - g[i - 3]) * t, g[i - 2] + (g[i + 1] - g[i - 2]) * t, g[i - 1] + (g[i + 2] - g[i - 1]) * t);
      at.splice(k, 0, cut);
    }
    for (const [fx, end] of [[this.fix0, false], [this.fix1, true]] as const) {
      if (!fx) continue;
      const o = end ? g.length - 3 : 0, sx = fx[0] - g[o], sz = fx[1] - g[o + 2];
      at.forEach((v, i) => { const w = Math.max(0, 1 - (end ? span - v : v) / taper); g[i * 3] += sx * w; g[i * 3 + 2] += sz * w; });
    }
    // Parameterise by edge s, so that toLaneS/toEdgeS hold exactly even where curves lengthen the lane.
    this.geom = Float32Array.from(g);
    this.cum = Float32Array.from(at, (v) => (span > 1e-4 ? (v * this.length) / span : v));
    return this;
  }
  setGeom(g: Float32Array) {
    this.geom = g; this.cum = Float32Array.from(cumulative(g));
    const L = this.cum[this.cum.length - 1];
    if (L > 1e-4) for (let i = 0; i < this.cum.length; i++) this.cum[i] *= this.length / L; // keep length as promised
  }
}

export class LaneGraph {
  readonly lanes: Lane[] = [];
  /** Plain lanes occupy [0, plainCount); connectors follow. */
  plainCount = 0;
  private impl: LaneImpl[] = [];
  private first = new Int32Array(0);
  private keys: Map<string, number> | null = null;
  private grid: FlatGrid | null = null;
  private segLane = new Int32Array(0); private segK = new Int32Array(0);
  private geo: Map<string, GeoRef[]> | null = null; private ways: Map<string, number[]> | null = null;
  private _cross: LaneCrossing[] | null = null; private _stops: BusStop[] | null = null;
  private endX: Float32Array; private endZ: Float32Array;

  constructor(readonly city: City, private baked?: FootData | null) {
    const stopLineS = (_c: City, e: RoadEdge, atB: boolean) => this.stopOf(e, atB);
    const d = city.data;
    this.first = new Int32Array(d.edges.length * 2).fill(-1);
    const seenKey = new Map<string, number>();
    const uniq = (k: string) => { const n = seenKey.get(k) ?? 0; seenKey.set(k, n + 1); return n ? `${k}~${n}` : k; };
    for (const e of d.edges) {
      if (city.innerEdges.has(e.id)) continue;
      for (const dir of [1, -1] as const) {
        const ls = dir === 1 ? e.fwd : e.bwd;
        if (!ls.length) continue;
        const base = this.impl.length;
        this.first[e.id * 2 + (dir === 1 ? 0 : 1)] = base;
        const g0 = dir === 1 ? e.geo[0] : e.geo[e.geo.length - 1] ?? `e${e.id}`;
        const flips = e.geoDir?.[dir === 1 ? 0 : e.geo.length - 1] ?? 1;
        ls.forEach((spec, i) => {
          const l = new LaneImpl();
          l.id = base + i; l.key = uniq(`${g0}|${dir * flips > 0 ? 'f' : 'b'}${i}`);
          l.edge = e.id; l.dir = dir; l.index = i; l.src = e; l.lat = laneCenter(e, dir, i);
          const a = e.trimA, b = Math.max(a, e.length - e.trimB);
          l.edgeS0 = dir === 1 ? a : b; l.edgeS1 = dir === 1 ? b : a;
          l.length = Math.max(0.01, b - a); l.width = e.laneWidth; l.speed = e.speed / 3.6;
          l.turns = spec.turns; l.bus = spec.bus; l.roadKind = e.kind; l.grade = e.grade; l.restricted = e.restricted;
          l.left = i > 0 ? l.id - 1 : -1; l.right = i < ls.length - 1 ? l.id + 1 : -1;
          this.impl.push(l);
        });
      }
    }
    this.lanes.push(...this.impl);
    this.plainCount = this.impl.length;

    const link = (a: LaneImpl, b: LaneImpl) => { a.next.push(b.id); b.prev.push(a.id); };
    const endPose = (l: LaneImpl, end: boolean) => this.edgePose(l, end ? l.length : 0);

    // plain joints and dead ends
    for (const n of d.nodes) {
      if (n.junction >= 0) continue;
      const ins: LaneImpl[][] = [], outs: LaneImpl[][] = [];
      for (const ei of n.edges) {
        if (city.innerEdges.has(ei)) continue;
        const e = d.edges[ei];
        if (e.b === n.id) { const i = this.group(ei, 1), o = this.group(ei, -1); if (i.length) ins.push(i); if (o.length) outs.push(o); }
        if (e.a === n.id) { const i = this.group(ei, -1), o = this.group(ei, 1); if (i.length) ins.push(i); if (o.length) outs.push(o); }
      }
      for (const I of ins) {
        const O = outs.find((o) => o[0].edge !== I[0].edge);
        if (!O) {
          const back = outs.find((o) => o[0].edge === I[0].edge);
          if (back && !n.boundary) { const a = I[I.length - 1], b = back[back.length - 1]; this.connect(a, b, 'uturn', -1, Math.PI, endPose); }
          else for (const l of I) l.exit = true;
          continue;
        }
        const m = Math.max(I.length, O.length);
        for (let k = 0; k < m; k++) {
          const a = I[Math.min(k, I.length - 1)], b = O[Math.min(k, O.length - 1)];
          if (a.next.includes(b.id)) continue;
          // Taper both lanes onto a shared point so joints never jump sideways.
          const p = endPose(a, true), q = endPose(b, false);
          if (Math.hypot(p.x - q.x, p.z - q.z) > 0.01) {
            const fresh = a.next.length && a.fix1 ? a : b.prev.length && b.fix0 ? b : null;
            const mx = fresh === a ? a.fix1![0] : fresh === b ? b.fix0![0] : (p.x + q.x) / 2, mz = fresh === a ? a.fix1![1] : fresh === b ? b.fix0![1] : (p.z + q.z) / 2;
            a.fix1 ??= [mx, mz]; b.fix0 ??= [mx, mz];
          }
          link(a, b);
        }
      }
    }
    const bs = banSet(d);
    for (const j of d.junctions) {
      const moves = junctionMovements(d, j, bs);
      j.arms.forEach((arm, i) => {
        const I = this.group(arm.edge, arm.atA ? -1 : 1);
        if (!I.length) return;
        const mine = moves.filter((m) => m.from === i);
        const links = assignLanes(d, j, i, mine);
        if (!links.length) { for (const l of I) l.exit = true; return; }
        if (arm.group >= 0 && j.signal >= 0) {
          const e = d.edges[arm.edge];
          const along = (stopLineS(city, e, !arm.atA) - I[0].edgeS0) * (I[0].dir || 1);
          // stop lines on a short approach may fall on the previous lane
          if (along < 0) this.stopUpstream(I, -along, j.signal, arm.group);
          else for (const l of I) l.stops.push({ s: Math.min(along, l.length), controller: j.signal, group: arm.group, crossing: -1 });
          for (const l of I) { l.controller = j.signal; l.group = arm.group; }
        }
        for (const k of links) {
          const to = j.arms[k.move.to], O = this.group(to.edge, to.atA ? 1 : -1);
          if (!O[k.to]) continue;
          const c = this.connect(I[k.from], O[k.to], k.move.turn, j.id, k.move.angle, endPose);
          if (arm.group >= 0 && j.signal >= 0) {
            c.controller = j.signal;
            c.group = arm.arrowGroup !== undefined && (turnSide(k.move.turn) === -1 || turnSide(k.move.turn) === 2) ? arm.arrowGroup : arm.group;
          }
        }
      });
    }
    for (const c of d.crossings) {
      if (c.signal < 0 || c.vehicleGroup < 0) continue;
      for (const dir of [1, -1] as const) for (const l of this.group(c.at.edge, dir)) {
        const s = (c.at.s - l.edgeS0) * dir - (c.width / 2 + 1.5);
        l.stops.push({ s: Math.max(0, Math.min(l.length, s)), controller: c.signal, group: c.vehicleGroup, crossing: c.id });
      }
    }
    for (const l of this.impl) if (l.stops.length > 1) l.stops.sort((p, q) => p.s - q.s);
    this.endX = new Float32Array(this.impl.length); this.endZ = new Float32Array(this.impl.length);
    for (const l of this.impl) {
      if (l.kind === 'lane') { const e = l.src!, n = d.nodes[l.dir === 1 ? e.b : e.a]; this.endX[l.id] = n.x; this.endZ[l.id] = n.z; }
      else { const g = l.geom!; this.endX[l.id] = g[g.length - 3]; this.endZ[l.id] = g[g.length - 1]; }
    }
  }

  private stopUpstream(I: LaneImpl[], back: number, controller: number, group: number) {
    for (const l of I) {
      const host = l.prev.map((i) => this.impl[i]).find((q) => q.kind === 'lane');
      if (host && host.kind === 'lane' && host.length > back) host.stops.push({ s: host.length - back, controller, group, crossing: -1 });
      else l.stops.push({ s: 0, controller, group, crossing: -1 });
    }
  }

  private group(edge: number, dir: 1 | -1): LaneImpl[] {
    const f = this.first[edge * 2 + (dir === 1 ? 0 : 1)];
    if (f === undefined || f < 0) return [];
    const e = this.city.data.edges[edge];
    return this.impl.slice(f, f + (dir === 1 ? e.fwd.length : e.bwd.length));
  }

  private connect(a: LaneImpl, b: LaneImpl, turn: Turn, junction: number, angle: number, pose: (l: LaneImpl, end: boolean) => LanePose) {
    const p = pose(a, true), q = pose(b, false);
    const raw = spline(p.x, p.y, p.z, p.heading, q.x, q.y, q.z, q.heading, angle);
    const cum = cumulative(raw);
    const c = new LaneImpl();
    c.id = this.impl.length; c.key = `${a.key}>${b.key}`; c.kind = 'connector'; c.edge = a.edge; c.dir = 0; c.index = a.index;
    c.edgeS0 = a.edgeS1; c.edgeS1 = b.edgeS0; c.length = Math.max(0.01, cum[cum.length - 1]); c.width = Math.min(a.width, b.width);
    c.turn = turn; c.turns = [turn]; c.bus = a.bus === b.bus ? a.bus : 'none';
    c.roadKind = RANK[a.roadKind] < RANK[b.roadKind] ? a.roadKind : b.roadKind; c.grade = a.grade; c.restricted = b.restricted; c.junction = junction;
    const ang = Math.abs(angle), lim = Math.min(a.speed, b.speed);
    c.speed = ang < 0.3 ? lim : Math.max(3, Math.min(lim, Math.sqrt((2.5 * c.length) / ang)));
    c.setGeom(Float32Array.from(raw));
    this.impl.push(c); this.lanes.push(c);
    a.next.push(c.id); c.prev.push(a.id); c.next.push(b.id); b.prev.push(c.id);
    return c;
  }

  private edgePose(l: LaneImpl, s: number): LanePose {
    const e = l.src!, dir = l.dir || 1;
    s = s < 0 ? 0 : s > l.length ? l.length : s;
    const es = l.edgeS0 + dir * s, f = frameAt(e.pts, e.cum, es);
    const g = frameAt(e.pts, e.cum, es + (es + dir * 1 > e.length || es + dir < 0 ? -dir : dir));
    const dd = Math.hypot(g.x - f.x, g.z - f.z) || 1, sg = Math.sign((g.s - f.s) * dir) || 1;
    return { x: f.x + f.dz * l.lat, y: f.y, z: f.z - f.dx * l.lat, heading: headingOf(f.dx * dir, f.dz * dir), pitch: Math.atan2((g.y - f.y) * sg, dd), s };
  }

  // ---------------- adapter surface for external traffic sims
  get data(): RoadData { return this.city.data; }
  /** Signed lateral offset of a lane centre on its edge. */
  laneCenter(edge: number, dir: 1 | -1, lane: number): number { return laneCenter(this.city.data.edges[edge], dir, lane); }
  /** Kerbside parking rows on an edge. */
  parkingOn(edge: number): readonly ParkingStretch[] { return this.city.data.edges[edge]?.parking ?? []; }
  /** Absolute s of the stop line along an edge. */
  stopLineS(edge: number, enteringAtB: boolean): number { return this.stopOf(this.city.data.edges[edge], enteringAtB); }
  /** Stop line without generating layout when a precomputed table (or null) was supplied. */
  private stopOf(e: RoadEdge, atB: boolean): number {
    if (this.baked === undefined) return liveStopLine(this.city, e, atB);
    const s = this.baked ? this.baked.stopLine(e.id, atB) : -1;
    if (s >= 0) return s;
    const near = (this.city.crossingsByEdge.get(e.id) ?? []).map((c) => c.at.s + (atB ? -1 : 1) * (c.width / 2 + 1.5)).filter((q) => (atB ? e.length - q : q) < 45);
    if (near.length) return atB ? Math.max(0, Math.min(...near)) : Math.min(e.length, Math.max(...near));
    return atB ? Math.max(0, e.length - e.trimB - 1) : Math.min(e.length, e.trimA + 1);
  }
  signalState(controller: number, group: number, t: number): SignalState { const c = this.city.data.signals[controller]; return c ? signalState(c, group, t) : 'green'; }
  arrowGroup(junction: number, arm: number): number { return this.city.data.junctions[junction]?.arms[arm]?.arrowGroup ?? -1; }

  // ---------------- queries
  lane(id: number): Lane { return this.impl[id]; }

  laneByKey(key: string): Lane | undefined {
    this.keys ??= new Map(this.impl.map((l) => [l.key, l.id]));
    const i = this.keys.get(key);
    return i === undefined ? undefined : this.impl[i];
  }

  /** Lanes on an edge, optionally for one direction. Inner junction edges have none. */
  lanesOnEdge(edge: number, dir?: 1 | -1): Lane[] {
    return dir ? this.group(edge, dir) : [...this.group(edge, 1), ...this.group(edge, -1)];
  }

  /** Pose at distance s along a lane; `lateral` shifts left (+) of the lane centre. Reuses `out` when given. */
  sample(id: number, s: number, lateral = 0, out?: LanePose): LanePose {
    const l = this.impl[id].load(), g = l.geom!, c = l.cum!, n = c.length;
    s = s < 0 ? 0 : s > l.length ? l.length : s;
    let lo = 0, hi = n - 1;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (c[m] <= s) lo = m; else hi = m; }
    const len = c[hi] - c[lo] || 1e-6, t = Math.min(1, (s - c[lo]) / len), i = lo * 3;
    const dx = g[i + 3] - g[i], dy = g[i + 4] - g[i + 1], dz = g[i + 5] - g[i + 2], h = Math.sqrt(dx * dx + dz * dz) || 1;
    const o = out ?? ({} as LanePose);
    o.x = g[i] + dx * t + (dz / h) * lateral; o.y = g[i + 1] + dy * t; o.z = g[i + 2] + dz * t - (dx / h) * lateral;
    o.heading = Math.atan2(-dx, -dz); o.pitch = Math.atan2(dy, h); o.s = s;
    return o;
  }

  /** Convert edge-space s to lane s and back. */
  toLaneS(id: number, edgeS: number) { const l = this.impl[id]; return (edgeS - l.edgeS0) * (l.dir || 1); }
  toEdgeS(id: number, s: number) { const l = this.impl[id]; return l.edgeS0 + (l.dir || 1) * s; }

  private index() {
    if (this.grid) return this.grid;
    const g = FlatGrid.forRect(this.city.data.coverage, 24), L: number[] = [], K: number[] = [];
    for (const l of this.impl) {
      const p = l.load().geom!;
      for (let k = 0; k + 5 < p.length; k += 3) {
        // for plain lanes index every segment; connectors are short
        const id = L.length; L.push(l.id); K.push(k / 3);
        g.add(Math.min(p[k], p[k + 3]), Math.min(p[k + 2], p[k + 5]), Math.max(p[k], p[k + 3]), Math.max(p[k + 2], p[k + 5]), id);
      }
    }
    this.segLane = Int32Array.from(L); this.segK = Int32Array.from(K);
    return (this.grid = g.finish());
  }

  nearest(x: number, z: number, o: NearestOpts = {}): LaneHit | null {
    const grid = this.index(), R = o.maxDist ?? 50;
    let best = Infinity, bl = -1, bs = 0, bd = 0, blat = 0;
    for (let r = Math.min(16, R); ; r = Math.min(R, r * 2.5)) {
      grid.each(x - r, z - r, x + r, z + r, (sid) => {
        const li = this.segLane[sid], l = this.impl[li];
        if (l.kind === 'connector' && !o.connectors) return;
        const k = this.segK[sid], p = l.geom!, i = k * 3;
        const ax = p[i], az = p[i + 2], ex = p[i + 3] - ax, ez = p[i + 5] - az, l2 = ex * ex + ez * ez || 1e-9;
        const t = Math.max(0, Math.min(1, ((x - ax) * ex + (z - az) * ez) / l2));
        const qx = x - ax - ex * t, qz = z - az - ez * t, d = Math.sqrt(qx * qx + qz * qz);
        if (d > r) return;
        let score = d;
        if (o.y !== undefined) score += 3 * Math.abs(o.y - (p[i + 1] + (p[i + 4] - p[i + 1]) * t));
        if (o.heading !== undefined) score += 6 * Math.abs(wrapAngle(Math.atan2(-ex, -ez) - o.heading));
        if (score >= best || (o.filter && !o.filter(l))) return;
        best = score; bl = li; bd = d; bs = l.cum![k] + (l.cum![k + 1] - l.cum![k]) * t; blat = (qx * ez - qz * ex) / Math.sqrt(l2);
      });
      if ((bl >= 0 && best <= r) || r >= R) break;
    }
    return bl < 0 ? null : { ...this.sample(bl, bs), lane: bl, dist: bd, lat: blat };
  }

  /** Lane ids touching a rectangle. */
  lanesIn(minX: number, minZ: number, maxX: number, maxZ: number): number[] {
    const out = new Set<number>();
    this.index().each(minX, minZ, maxX, maxZ, (s) => out.add(this.segLane[s]));
    return [...out].sort((a, b) => a - b);
  }

  /** Connectors inside a junction that cross or merge with this one. */
  conflicts(id: number): number[] {
    const c = this.impl[id];
    if (c.kind !== 'connector') return [];
    const out: number[] = [];
    const p = c.geom!;
    for (const o of this.connectorsAt(c.junction)) {
      if (o === c || o.prev[0] === c.prev[0]) continue;
      if (o.next[0] === c.next[0]) { out.push(o.id); continue; }
      const A = this.impl[c.prev[0]], B = this.impl[o.prev[0]];
      if (A.edge === B.edge && A.dir === B.dir) continue;
      if (crosses(p, o.geom!)) out.push(o.id);
    }
    return out;
  }
  private byJ: Map<number, LaneImpl[]> | null = null;
  private connectorsAt(j: number): LaneImpl[] {
    if (!this.byJ) { this.byJ = new Map(); for (let i = this.plainCount; i < this.impl.length; i++) { const c = this.impl[i]; if (c.junction < 0) continue; const a = this.byJ.get(c.junction); if (a) a.push(c); else this.byJ.set(c.junction, [c]); } }
    return this.byJ.get(j) ?? [];
  }

  /** Fastest path between two lanes (inclusive), allowing lane changes on the same carriageway. */
  route(from: number, to: number, o: RouteOpts = {}): Route | null {
    if (!this.impl[from] || !this.impl[to]) return null;
    const T = this.impl[to];
    const isGoal = (l: LaneImpl) => l === T || (T.kind === 'lane' && l.kind === 'lane' && l.edge === T.edge && l.dir === T.dir);
    const tx = this.endX[to], tz = this.endZ[to], VMAX = 100 / 3.6;
    const cost = new Map<number, number>([[from, 0]]), back = new Map<number, number>();
    const heap = new Heap(); heap.push(0, from);
    const done = new Set<number>();
    const step = (a: number, b: number, c: number) => {
      if (done.has(b)) return;
      const nc = cost.get(a)! + c;
      if (nc < (cost.get(b) ?? Infinity) && nc <= (o.maxCost ?? Infinity)) {
        cost.set(b, nc); back.set(b, a);
        heap.push(nc + Math.hypot(this.endX[b] - tx, this.endZ[b] - tz) / VMAX, b);
      }
    };
    while (heap.size) {
      const i = heap.pop();
      if (done.has(i)) continue;
      done.add(i);
      const l = this.impl[i];
      if (isGoal(l)) {
        const path = [i];
        while (back.has(path[path.length - 1])) path.push(back.get(path[path.length - 1])!);
        path.reverse();
        let length = 0, time = 0;
        for (let k = 0; k < path.length; k++) { const q = this.impl[path[k]], p = this.impl[path[k - 1]]; if (p && p.kind === 'lane' && q.kind === 'lane' && p.edge === q.edge) continue; length += q.length; time += q.length / q.speed; }
        // replace lateral hops: keep the lane the route leaves on
        const lanes = path.filter((id, k) => { const a = this.impl[id], b = this.impl[path[k + 1]]; return !(b && a.kind === 'lane' && b.kind === 'lane' && a.edge === b.edge && a.dir === b.dir); });
        return { lanes, length, time };
      }
      for (const n of l.next) {
        const q = this.impl[n];
        if (o.avoidRestricted && q.restricted && !isGoal(q)) continue;
        step(i, n, this.cost(q, o));
      }
      if (l.kind === 'lane') for (const n of [l.left, l.right]) if (n >= 0) step(i, n, 3 + (this.impl[n].bus === 'full' && o.vehicle === 'car' ? 20 : 0));
    }
    return null;
  }
  private cost(l: LaneImpl, o: RouteOpts) {
    let c = l.length / Math.max(2, l.speed);
    if (l.turn === 'uturn') c += 30; else if (l.kind === 'connector' && l.turn !== 'through') c += 2;
    if (l.kind === 'connector' && l.group >= 0) c += 10;
    if (l.kind === 'lane' && l.roadKind === 'service') c += 10;
    if (o.vehicle === 'car' && l.bus === 'full') c += l.length / l.speed * 2;
    if (o.vehicle === 'bus' && l.kind === 'lane' && l.index > 0) c += 0.5;
    return c + (o.penalty?.(l) ?? 0);
  }

  /** Route between two world points. */
  routeBetween(ax: number, az: number, bx: number, bz: number, o: RouteOpts & { maxDist?: number } = {}): Route | null {
    const filter = (l: Lane) => l.roadKind !== 'service' && !l.restricted;
    const maxDist = o.maxDist ?? 150;
    const a = this.nearest(ax, az, { maxDist, filter }), b = this.nearest(bx, bz, { maxDist, filter });
    if (!a || !b) return null;
    const sides = (h: LaneHit) => { const l = this.impl[h.lane]; return [h.lane, ...(this.group(l.edge, l.dir === 1 ? -1 : 1)[0] ? [this.group(l.edge, l.dir === 1 ? -1 : 1)[0].id] : [])]; };
    let best: Route | null = null;
    for (const i of sides(a)) for (const j of sides(b)) { const r = this.route(i, j, o); if (r && (!best || r.time < best.time)) best = r; }
    return best;
  }

  /** Sequence of edges visited by a route. */
  routeEdges(r: Route): { edge: number; dir: 1 | -1 }[] {
    const out: { edge: number; dir: 1 | -1 }[] = [];
    for (const id of r.lanes) { const l = this.impl[id]; if (l.kind === 'lane') out.push({ edge: l.edge, dir: l.dir as 1 | -1 }); }
    return out;
  }

  private buildGeo() {
    if (this.geo) return;
    this.geo = new Map(); this.ways = new Map();
    for (const e of this.city.data.edges) {
      e.geo.forEach((g, i) => {
        const dir = e.geoDir?.[i] ?? 1;
        const r: GeoRef = { edge: e.id, dir, lanes: this.group(e.id, dir).map((l) => l.id) };
        const a = this.geo!.get(g); if (a) a.push(r); else this.geo!.set(g, [r]);
      });
      for (const w of e.ways) { const a = this.ways.get(w); if (a) a.push(e.id); else this.ways.set(w, [e.id]); }
    }
  }
  /** Edges carrying a geo edge id. `lanes` run in the geo edge's own from->to direction. */
  byGeo(id: string): GeoRef[] { this.buildGeo(); return this.geo!.get(id) ?? []; }
  /** Edge ids carrying an OSM way id ('w123' or 123). */
  byWay(id: string | number): number[] { this.buildGeo(); const k = String(id); return this.ways!.get(k[0] === 'w' ? k : 'w' + k) ?? []; }

  /**
   * Map an ordered list of geo edge ids (as in geo bus routes) or way ids to a drivable lane route.
   * Unknown ids and ids inside junctions are skipped; gaps are bridged.
   */
  routeAlong(ids: string[], o: RouteOpts = { vehicle: 'bus' }): (Route & { gaps: number; missed: number }) | null {
    const seq: Set<number>[] = [];
    for (const id of ids) {
      const g = this.byGeo(id), set = new Set((g.length ? g.map((r) => r.edge) : this.byWay(id)).filter((e) => !this.city.innerEdges.has(e)));
      if (!set.size) continue;
      const last = seq[seq.length - 1];
      if (last && last.size === set.size && [...set].every((e) => last.has(e))) continue;
      seq.push(set);
    }
    if (!seq.length) return null;
    const corridor = new Set<number>(); seq.forEach((q) => q.forEach((e) => corridor.add(e)));
    const opts: RouteOpts = { maxCost: 300, ...o, penalty: (l) => (corridor.has(l.edge) ? 0 : 15 + l.length / 5) + (o.penalty?.(l) ?? 0) };
    const starts = (q: Set<number>) => [...q].flatMap((e) => this.lanesOnEdge(e)).filter((l) => l.index === 0);
    const end = (r: Route) => r.lanes[r.lanes.length - 1];
    const direct = (from: number, q: Set<number>): number[] | null => {
      const l = this.impl[from], group = this.group(l.edge, l.dir as 1 | -1).sort((a, b) => (a === l ? -1 : b === l ? 1 : 0));
      for (const g of group) for (const n of g.next) {
        const m = this.impl[n];
        if (m.kind === 'lane' && q.has(m.edge)) return [g.id, n];
        if (m.kind === 'connector' && q.has(this.impl[m.next[0]].edge)) return [g.id, n, m.next[0]];
      }
      return null;
    };
    const leg = (from: number, q: Set<number>): number[] | null => {
      const d = direct(from, q);
      if (d) return d;
      let best: Route | null = null;
      for (const t of starts(q)) { const r = this.route(from, t.id, opts); if (r && r.lanes.length > 1 && (!best || r.length < best.length)) best = r; }
      return best?.lanes ?? null;
    };
    let cur: Route & { gaps: number; missed: number } | null = null, i0 = 0;
    for (; i0 < seq.length - 1 && !cur; i0++) {
      let best: number[] | null = null, bl = Infinity;
      for (const s0 of starts(seq[i0])) {
        const r = leg(s0.id, seq[i0 + 1]);
        const len = r ? r.reduce((t, i) => t + this.impl[i].length, 0) : Infinity;
        if (r && len < bl) { bl = len; best = r; }
      }
      if (best) { cur = { lanes: [...best], length: 0, time: 0, gaps: 0, missed: 0 }; if (!direct(best[0], seq[i0 + 1])) cur.gaps++; }
    }
    if (!cur) { const s0 = starts(seq[0])[0]; return seq.length === 1 && s0 ? { lanes: [s0.id], length: s0.length, time: s0.length / s0.speed, gaps: 0, missed: 0 } : null; }
    for (let k = i0 + 1; k < seq.length; k++) {
      const tail = end(cur);
      if (seq[k].has(this.impl[tail].edge)) continue;
      const r = leg(tail, seq[k]);
      if (!r) { cur.missed++; continue; }
      const mid = r.slice(1, -1).some((i) => this.impl[i].kind === 'lane');
      if (mid) cur.gaps++;
      cur.lanes[cur.lanes.length - 1] = r[0];
      cur.lanes.push(...r.slice(1));
    }
    for (const i of cur.lanes) { const l = this.impl[i]; cur.length += l.length; cur.time += l.length / l.speed; }
    return cur;
  }

  /** Pedestrian crossings with kerb points and the lanes they cut. */
  get crossings(): readonly LaneCrossing[] {
    return (this._cross ??= this.city.data.crossings.map((c) => {
      const e = this.city.data.edges[c.at.edge], f = frameAt(e.pts, e.cum, c.at.s), h = e.width / 2;
      const pt = (l: number) => ({ x: f.x + f.dz * l, y: f.y, z: f.z - f.dx * l });
      return {
        id: c.id, geo: c.geo, kind: c.kind, width: c.width, length: e.width, a: pt(h), b: pt(-h), edge: e.id, edgeS: c.at.s, controller: c.signal, group: c.group,
        lanes: this.lanesOnEdge(e.id).map((l) => ({ lane: l.id, s: this.toLaneS(l.id, c.at.s) })),
      };
    }));
  }

  /** Bus stops mapped to the kerbside lane. */
  get busStops(): readonly BusStop[] {
    if (this._stops) return this._stops;
    const out: BusStop[] = [];
    for (const f of this.city.featureKinds.get('busStop') ?? []) { const b = this.stopFor(f); if (b) out.push(b); }
    return (this._stops = out);
  }
  busStop(code: string): BusStop | undefined { return this.busStops.find((b) => b.code === code); }

  private stopFor(f: Feature): BusStop | null {
    let hit: { lane: number; s: number } | null = null;
    if (f.at) {
      const dir = f.at.dir === -1 ? -1 : 1, l = this.group(f.at.edge, dir)[0] ?? this.group(f.at.edge, 1)[0];
      if (l) hit = { lane: l.id, s: Math.max(0, Math.min(l.length, this.toLaneS(l.id, f.at.s))) };
    }
    hit ??= this.nearest(f.x, f.z, { maxDist: 40, filter: (l) => l.index === 0 && l.roadKind !== 'service' && l.roadKind !== 'motorway' });
    if (!hit) return null;
    const p = f.props ?? {}, stop = this.sample(hit.lane, hit.s), w = this.impl[hit.lane].width / 2 + 0.6;
    const k = this.sample(hit.lane, hit.s, w);
    const sv = p.services ?? p.route_ref;
    return {
      geo: f.geo, code: String(p.ref ?? ''), name: f.name ?? '', services: Array.isArray(sv) ? sv : typeof sv === 'string' ? sv.split(/[;,]\s*/).filter(Boolean) : [],
      lane: hit.lane, s: hit.s, stop, kerb: { x: k.x, y: k.y + KERB_HEIGHT, z: k.z }, shelter: p.shelter === true || p.shelter === 'yes',
    };
  }
}

function crosses(a: Float32Array, b: Float32Array) {
  for (let i = 0; i + 5 < a.length; i += 3) for (let j = 0; j + 5 < b.length; j += 3) {
    const rx = a[i + 3] - a[i], rz = a[i + 5] - a[i + 2], sx = b[j + 3] - b[j], sz = b[j + 5] - b[j + 2], den = rx * sz - rz * sx;
    if (Math.abs(den) < 1e-9) continue;
    const qx = b[j] - a[i], qz = b[j + 2] - a[i + 2], t = (qx * sz - qz * sx) / den, u = (qx * rz - qz * rx) / den;
    if (t >= 0 && t <= 1 && u >= 0 && u <= 1) return true;
  }
  return false;
}
