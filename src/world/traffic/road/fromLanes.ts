/** Builds the driving network from the roads team's lane graph (typed structurally so its absence is harmless). */
import { hashString, Rng } from '../../../core/rng';
import type { Demand } from './demand';
import { rankOf } from './fromGeo';
import { addConn, addMove, linkSpeed, markFringe, newLink, type Junction, type Link, type Move, type Net, type Parts, type Seg } from './net';
import { layParking, type Bay, type ParkRules } from './parking';
import { at, makePath, reversePath, sample, slicePath, turnAngle, type Path } from './path';
import { AMBER, BUS_FULL, BUS_NONE, BUS_PART, CLASS_FLOW, GREEN, RED, osmTurns, T_THRU, type Source, type SrcBusStop, type SrcEdge } from './source';

interface RLane {
  id: number; kind: string; edge: number; dir: number; index: number; edgeS0: number; edgeS1: number; length: number; width: number;
  turn: string; turns: readonly string[]; bus: string; roadKind: string; grade: string; restricted: boolean; junction: number;
  next: number[]; prev: number[]; controller: number; group: number; stops: { s: number; controller: number; group: number }[];
  readonly pts: ArrayLike<number>;
}
interface REdge { id: number; geo: string[]; ways: string[]; a: number; b: number; kind: string; link: boolean; slip?: boolean; flow?: number; zone?: string; name: string | null; pts: ArrayLike<number>; length: number; width: number; laneWidth: number; fwd: unknown[]; bwd: unknown[]; speed: number; grade: string; inBuilding: boolean; roundabout: boolean; split?: number; district?: string; twin?: number }
export interface RGraph {
  lanes: readonly RLane[];
  data: { nodes: { x: number; y: number; z: number; boundary?: boolean }[]; edges: REdge[]; junctions: { x: number; y: number; z: number; signal: number; yellowBox: boolean }[]; signals: { cycle: number }[]; crossings?: { at: { edge: number; s: number }; kind?: string }[]; features?: { kind: string; at?: { edge: number; s: number } }[] };
  signalState(c: number, g: number, t: number): string;
  laneCenter?(edge: number, dir: 1 | -1, lane: number): number;
  busStops?: { code: string; lane: number; s: number }[];
}
export const isLaneGraph = (g: any): g is RGraph => !!g && typeof g.signalState === 'function' && Array.isArray(g.lanes) && g.lanes.length > 0;

/** Cut `a` metres from the start and `b` from the end. */
/**
 * Lane centreline that follows the painted lane. Source geometry can spread a joint's sideways
 * correction over a whole straight, so rebuild it from the edge and ease onto the source ends.
 */
function centred(seg: Seg, l: RLane, lat: number): Path {
  const src = l.pts, m = src.length - 3, C = slicePath(seg.path, seg.s0, seg.s1, lat * l.dir), p = C.p, e = p.length - 3;
  const ax = src[0] - p[0], az = src[2] - p[2], bx = src[m] - p[e], bz = src[m + 2] - p[e + 2];
  const da = Math.hypot(ax, az), db = Math.hypot(bx, bz);
  if (Math.max(da, db) < 0.15 || Math.max(da, db) > 8 || C.len < 20) return makePath(src);
  const ta = Math.min(C.len / 2, 12 + da * 10), tb = Math.min(C.len / 2, 12 + db * 10);
  const cuts: number[] = Array.from(C.c);
  for (let i = 1; i <= 4; i++) { if (da > 0.05) cuts.push((ta * i) / 4); if (db > 0.05) cuts.push(C.len - (tb * i) / 4); }
  cuts.sort((u, v) => u - v);
  const q = sample(), out: number[] = [], ease = (d: number, t: number) => { const u = Math.max(0, 1 - d / t); return u * u * (3 - 2 * u); };
  for (const c of cuts) {
    at(C, c, q);
    const wa = ease(c, ta), wb = ease(C.len - c, tb);
    out.push(q.x + ax * wa + bx * wb, q.y, q.z + az * wa + bz * wb);
  }
  return makePath(out);
}

function trimmed(P: Path, a: number, b: number) {
  if (!a && !b) return P;
  const q = sample(), out: number[] = [], put = (s: number) => { at(P, s, q); out.push(q.x, q.y, q.z); };
  put(a);
  for (let i = 1; i < P.n - 1; i++) if (P.c[i] > a + 0.1 && P.c[i] < P.len - b - 0.1) out.push(P.p[i * 3], P.p[i * 3 + 1], P.p[i * 3 + 2]);
  put(P.len - b);
  return makePath(out);
}

export function* fromLanes(g: RGraph, demand: Demand, minRank = 1): Generator<void, Parts> {
  const d = g.data, L = g.lanes;
  const keep = (l: RLane) => l.kind === 'lane' && !l.restricted && rankOf(l.roadKind) >= minRank;
  const src: Source = {
    name: 'roads', nodes: [], edges: [], junctions: [], stops: [], busStops: new Map<string, SrcBusStop>(), banned: () => false,
    signals: d.signals.map((c, i) => ({ cycle: c.cycle, group: () => -1, state: (k, t) => { const s = g.signalState(i, k, t); return s === 'green' ? GREEN : s === 'amber' ? AMBER : RED; } })),
  };
  const junctions: Junction[] = d.junctions.map((j, id) => ({ id, x: j.x, y: j.y, z: j.z, sig: j.signal, box: j.yellowBox, moves: [], links: [], minor: false, built: false }));
  const segs: Seg[] = [], links: Link[] = [], byEdge = new Map<number, Seg[]>(), map = new Map<number, Link>();
  const direct = (ids: number[]) => ids.some((i) => keep(L[i]));

  for (let i = 0; i < L.length; i++) {
    const l = L[i];
    if (l.kind !== 'lane') break;
    if (!keep(l)) continue;
    if (i % 300 === 0) yield;
    let list = byEdge.get(l.edge);
    if (!list) byEdge.set(l.edge, (list = []));
    let seg = list.find((s) => s.dir === l.dir);
    const E = d.edges[l.edge];
    if (!seg) {
      let e = list[0]?.src;
      if (!e) {
        const rank = rankOf(E.kind), n = Math.max(1, E.fwd.length + E.bwd.length);
        let flow = 0, k = 0, c = 0;
        for (const w of E.ways) { const f = demand.flow.get(w), s = demand.speed.get(w); if (f) { flow += f; c++; } if (s) k = s; }
        e = { a: E.a, b: E.b, pts: [], width: E.width, laneW: E.laneWidth, fwd: [], bwd: [], speed: E.speed || 50, rank, link: E.link || !!E.slip, name: E.name ?? '',
          flow: c ? flow / c : E.flow ? Math.min(1500, Math.max(40, E.flow / n)) : CLASS_FLOW[Math.round(rank)], speedK: k || 1, geo: E.geo, ways: E.ways,
          trimA: 0, trimB: 0, stopA: -1, stopB: -1, roundabout: E.roundabout, covered: E.grade === 'tunnel' || E.inBuilding, inner: false };
        src.edges.push(e);
      }
      const full = makePath(E.pts), path = l.dir === 1 ? full : reversePath(full), s0 = l.dir === 1 ? l.edgeS0 : full.len - l.edgeS0;
      seg = { id: segs.length, edge: l.edge, dir: l.dir as 1 | -1, src: e, path, len: l.length, lanes: [], from: 0, to: 0, j: null, out: [], inc: [], s0, s1: s0 + l.length, turns: [], w: 0, closed: false, fringe: false, a: at(path, s0, sample()), b: at(path, s0 + l.length, sample()), twin: null };
      if (list[0]) { seg.twin = list[0]; list[0].twin = seg; }
      segs.push(seg); list.push(seg);
    }
    // Direct joints get a hair of connector so every transition has the same shape.
    const h = Math.min(0.5, l.length * 0.2), ca = direct(l.prev) ? h : 0, cb = direct(l.next) ? h : 0;
    const link = newLink(links, trimmed(g.laneCenter ? centred(seg, l, g.laneCenter(l.edge, l.dir as 1 | -1, l.index)) : makePath(l.pts), ca, cb), linkSpeed(seg.src.speed, seg.src));
    link.seg = seg; link.idx = seg.lanes.length; link.bus = l.bus === 'full' ? BUS_FULL : l.bus === 'part' ? BUS_PART : BUS_NONE;
    const conv = (s: number) => Math.max(0, Math.min(link.len, (s / l.length) * (link.len + ca + cb) - ca));
    link.stop = Math.max(0, link.len - (cb ? 0 : Math.min(1, link.len / 2)));
    // A directly joined lane carries its own signal; only connectors gate this one.
    const gated = l.next.find((n) => L[n].kind !== 'lane' && L[n].group >= 0);
    for (const st of l.stops) {
      if (st.controller < 0) continue;
      if (gated !== undefined && st.controller === L[gated].controller) link.stop = conv(st.s);
      else link.holds.push({ s: conv(st.s), sig: st.controller, group: st.group });
    }
    if (gated !== undefined && !l.stops.some((st) => st.controller === L[gated].controller)) link.stop = 0;
    seg.lanes.push(link); seg.turns.push(0); seg.w += seg.src.flow;
    map.set(l.id, link);
  }
  yield;

  const joints = new Map<number, Junction>();
  const joint = (s: Seg, node: number) => {
    let J = joints.get(node);
    if (!J) { const n = d.nodes[node]; joints.set(node, (J = { id: junctions.length, x: n.x, y: n.y, z: n.z, sig: -1, box: false, moves: [], links: [], minor: true, built: false })); junctions.push(J); }
    return J;
  };
  const move = (s: Seg, o: Seg, J: Junction, turn: number) => {
    s.j = J;
    let m: Move | undefined = s.out.find((q) => q.to === o);
    if (!m) m = addMove(s, o, turn, turnAngle(s.b, o.a), J);
    return m;
  };
  for (const [id, A] of map) {
    const l = L[id];
    if (id % 300 === 0) yield;
    for (const n of l.next) {
      const N = L[n];
      if (N.kind === 'lane') {
        const B = map.get(n); if (!B) continue;
        const E = d.edges[l.edge], S = A.seg!, m = move(S, B.seg!, joint(S, l.dir === 1 ? E.b : E.a), T_THRU);
        const p = A.path.p, i = p.length - 3, q = B.path.p;
        addConn(links, m, A, B, makePath([p[i], p[i + 1], p[i + 2], q[0], q[1], q[2]]));
      } else {
        const B = map.get(N.next[0]);
        if (!B || N.junction < 0 || B.seg === A.seg!.twin) continue;
        const J = junctions[N.junction];
        const c = addConn(links, move(A.seg!, B.seg!, J, osmTurns(N.turn)), A, B, makePath(N.pts));
        if (N.group >= 0 && N.controller >= 0) { J.sig = N.controller; c.group = N.group; }
      }
    }
    for (const c of A.next) c.sibs = A.next;
  }
  for (const b of g.busStops ?? []) {
    const l = map.get(b.lane);
    if (l && b.code) src.busStops.set(b.code, { code: b.code, edge: l.seg!.edge, s: b.s + l.seg!.s0, dir: l.seg!.dir });
  }
  const edgeOf = (s: Seg, end: boolean) => { const E = d.edges[s.edge]; return !!d.nodes[(s.dir === 1) === end ? E.b : E.a].boundary; };
  markFringe(segs, (s) => edgeOf(s, true), (s) => edgeOf(s, false));
  return { src, segs, links, junctions, byEdge };
}

const NO_PARK = new Set(['marina-bay', 'gardens-by-the-bay', 'cbd']);
const SHOPHOUSES = new Set(['chinatown', 'tanjong-pagar', 'bugis', 'outram', 'singapore-river']);
const KEEP_CLEAR: Record<string, number> = { busStop: 25, taxiStand: 20, pickupBay: 15, barrierGate: 12, yellowBox: 12, hydrant: 4 };

export function parkingFor(g: RGraph, net: Net, onRoute: Set<Seg>, surface: Pick<ParkRules, 'ground' | 'mouth'> = {}): Bay[] {
  const d = g.data, busy = new Map<number, [number, number][]>(), banned = new Set<number>();
  for (const s of onRoute) banned.add(s.edge);
  const add = (e: number, s: number, r: number) => { let L = busy.get(e); if (!L) busy.set(e, (L = [])); L.push([s - r, s + r]); };
  for (const c of d.crossings ?? []) add(c.at.edge, c.at.s, c.kind === 'informal' ? 6 : 12);
  for (const f of d.features ?? []) if (f.at && KEEP_CLEAR[f.kind]) add(f.at.edge, f.at.s, KEEP_CLEAR[f.kind]);
  for (const b of g.busStops ?? []) { const l = g.lanes[b.lane]; if (l) banned.add(l.edge); }
  return layParking(net, {
    ...surface,
    kerb(s) {
      const E = d.edges[s.edge], district = E.district ?? '';
      if (banned.has(s.edge) || E.grade !== 'ground' || NO_PARK.has(district) || (E.twin ?? -1) >= 0 || !g.laneCenter) return null;
      const two = E.fwd.length > 0 && E.bwd.length > 0;
      if (two && !s.twin) return null;
      const edge = g.laneCenter(s.edge, s.dir, 0) * s.dir + E.laneWidth / 2, kerb = Math.max(edge, Math.min(E.width / 2, edge + 1));
      const shop = SHOPHOUSES.has(district);
      // One character per street: packed, scattered or clear, on one side or both.
      const r = new Rng(hashString(`${E.name}:park`)), both = r.chance(0.6) && E.width >= 10.4, fill = 0.6 + 0.5 * r.next();
      // Where only one side parks, drivers may lean a little over the centre line.
      const limit = two ? (E.split ?? 0) * s.dir - (both ? 0 : 0.5) : -E.width / 2;
      const chance = s.src.rank > 1 ? (shop ? 0.5 : 0.25) : shop ? 0.9 : 0.65;
      return { kerb, limit, chance, fill: shop ? fill : fill * 0.85, oneSide: !both };
    },
    busy: (s) => (busy.get(s.edge) ?? []).map(([a, b]) => (s.dir === 1 ? [a, b] : [s.path.len - b, s.path.len - a])),
  });
}
