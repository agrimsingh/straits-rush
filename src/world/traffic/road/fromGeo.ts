import type { Demand } from './demand';
import { AMBER, BUS_FULL, BUS_NONE, BUS_PART, CLASS_FLOW, GREEN, RANK, RED, osmTurns, type Source, type SrcEdge, type SrcJunction, type SrcLane, type SrcNode, type SrcSignal } from './source';

/** Structural view of the geo road graph. */
export interface GeoEdge {
  id: string; way: string; from: string; to: string; points: readonly (readonly [number, number])[]; length: number;
  class: string; link?: boolean; name?: string | null; lanes?: number; lanesForward?: number; lanesBackward?: number; width?: number;
  oneway: number; layer?: number; bridge?: boolean; tunnel?: boolean; covered?: boolean; passage?: boolean; roundabout?: boolean;
  maxspeed?: number | null; restricted?: boolean; access?: string | null;
  busLanes?: number; busLanesConditional?: string | null; turnLanes?: string | null; turnLanesBackward?: string | null;
  elevation?: Record<string, unknown>; extras?: Record<string, unknown>;
}
export interface GeoGraph {
  nodes: readonly { id: string; x: number; z: number; signal?: boolean; kind?: string | null; boundary?: boolean }[];
  edges: readonly GeoEdge[];
  signals?: readonly { x: number; z: number; kind: string }[];
  restrictions?: readonly { from: string; via: string | null; to: string; type: string }[];
}

const DEFAULT_SPEED = [20, 40, 50, 50, 50, 60, 80];
export const rankOf = (cls: string) => RANK[cls.replace('_link', '')] ?? 1;

export function fromGeo(g: GeoGraph, ground: (x: number, z: number) => number, demand: Demand, minRank = 1): Source {
  const nidx = new Map<string, number>(), nodes: (SrcNode & { id: string; sig: boolean; adj: number[] })[] = [];
  const gnode = new Map(g.nodes.map((n) => [n.id, n]));
  const node = (id: string) => {
    let i = nidx.get(id);
    if (i === undefined) {
      const n = gnode.get(id)!; i = nodes.length; nidx.set(id, i);
      nodes.push({ id, x: n.x, y: ground(n.x, n.z), z: n.z, j: -1, boundary: !!n.boundary, sig: !!n.signal || n.kind === 'signal', adj: [] });
    }
    return i;
  };
  const raw: { e: SrcEdge; len: number; layer: number }[] = [];
  for (const e of g.edges) {
    const rank = rankOf(e.class);
    if (rank < minRank || e.restricted || e.points.length < 2 || !gnode.has(e.from) || !gnode.has(e.to) || e.from === e.to) continue;
    let nf = e.lanesForward ?? e.lanes ?? 1, nb = e.oneway ? 0 : e.lanesBackward ?? nf;
    if (!e.oneway) { nf = Math.max(1, nf); nb = Math.max(1, nb); }
    nf = Math.max(1, nf);
    const total = nf + nb, width = e.width || total * 3.3;
    const laneW = Math.min(3.6, Math.max(2.7, width / total));
    const split = e.oneway ? -(total * laneW) / 2 : ((nb - nf) * laneW) / 2;
    const xb = (e.extras?.busLane ?? null) as { type?: string } | null;
    const busN = e.busLanes || (xb ? 1 : 0);
    const regime = !busN ? BUS_NONE : (e.busLanesConditional ?? '').includes('09:30') || xb?.type === 'normal' ? BUS_PART : (e.busLanesConditional || xb?.type === 'full_day') ? BUS_FULL : BUS_PART;
    const lanes = (n: number, tl: string | null | undefined, f: (i: number) => number): SrcLane[] => {
      const t = tl ? tl.split('|') : [];
      return Array.from({ length: n }, (_, i) => ({ lat: f(i), turns: t.length === n ? osmTurns(t[i]) : 0, bus: i < Math.min(busN, n - 1) && n > 1 ? regime : BUS_NONE }));
    };
    const el = e.elevation as { y?: number[]; profile?: number[][] } | undefined;
    const pts: number[] = [];
    if (el?.profile?.length) for (const q of el.profile) pts.push(q[0], q[1], q[2]);
    else e.points.forEach((q, i) => pts.push(q[0], el?.y?.length === e.points.length ? el.y[i] : ground(q[0], q[1]), q[1]));
    const a = node(e.from), b = node(e.to);
    nodes[a].y = pts[1]; nodes[b].y = pts[pts.length - 2];
    nodes[a].adj.push(raw.length); nodes[b].adj.push(raw.length);
    const xf = (e.extras?.trafficFlow ?? null) as { vehiclesPerHour?: number } | null;
    raw.push({ len: e.length, layer: e.layer ?? 0, e: {
      a, b, pts, width, laneW, fwd: lanes(nf, e.turnLanes, (i) => split + (nf - i - 0.5) * laneW), bwd: lanes(nb, e.turnLanesBackward, (i) => split - (nb - i - 0.5) * laneW),
      speed: e.maxspeed || DEFAULT_SPEED[Math.round(rank)], rank, link: !!e.link || e.class.endsWith('_link'), name: e.name ?? '',
      flow: demand.flow.get(e.way) ?? (xf?.vehiclesPerHour ? xf.vehiclesPerHour / total : CLASS_FLOW[Math.round(rank)]), speedK: demand.speed.get(e.way) ?? 1,
      geo: [e.id], ways: [e.way], trimA: -1, trimB: -1, stopA: -1, stopB: -1, roundabout: !!e.roundabout, covered: !!(e.tunnel || e.passage), inner: false,
    } });
  }

  // Cluster nearby junction nodes (dual carriageways, slip islands).
  const parent = nodes.map((_, i) => i);
  const find = (i: number): number => (parent[i] === i ? i : (parent[i] = find(parent[i])));
  const box = nodes.map((n) => [n.x, n.x, n.z, n.z]);
  const isJ = (i: number) => nodes[i].adj.length >= 3;
  const cand: { a: number; b: number; len: number; via: number[] }[] = [];
  nodes.forEach((_, i) => {
    if (!isJ(i)) return;
    for (const r0 of nodes[i].adj) {
      let r = r0, cur = raw[r].e.a === i ? raw[r].e.b : raw[r].e.a, len = raw[r].len; const via: number[] = [];
      if (raw[r].e.roundabout) continue;
      while (nodes[cur].adj.length === 2 && len < 34) {
        via.push(cur); const adj = nodes[cur].adj; r = adj[0] === r ? adj[1] : adj[0];
        cur = raw[r].e.a === cur ? raw[r].e.b : raw[r].e.a; len += raw[r].len;
      }
      if (len < 34 && isJ(cur) && cur > i) cand.push({ a: i, b: cur, len, via });
    }
  });
  cand.sort((p, q) => p.len - q.len);
  const attached: [number, number][] = [];
  for (const r of cand) {
    const p = find(r.a), q = find(r.b);
    if (p !== q) {
      const A = box[p], B = box[q], U = [Math.min(A[0], B[0]), Math.max(A[1], B[1]), Math.min(A[2], B[2]), Math.max(A[3], B[3])];
      if (U[1] - U[0] > 60 || U[3] - U[2] > 60) continue;
      parent[q] = p; box[p] = U;
    }
    for (const v of r.via) attached.push([v, r.a]);
  }
  const junctions: (SrcJunction & { members: number[]; sigged: boolean })[] = [], jOf = new Map<number, number>();
  nodes.forEach((n, i) => {
    if (!isJ(i)) return;
    const r = find(i);
    let j = jOf.get(r);
    if (j === undefined) { j = junctions.length; jOf.set(r, j); junctions.push({ x: 0, y: 0, z: 0, sig: -1, box: false, members: [], sigged: false }); }
    n.j = j; junctions[j].members.push(i);
    if (n.sig) junctions[j].sigged = true;
  });

  for (const [v, i] of attached) { const j = nodes[i].j; nodes[v].j = j; junctions[j].members.push(v); }

  // Merge chains through degree-2 nodes with matching layout.
  const sig = (e: SrcEdge) => `${e.fwd.length}/${e.bwd.length}/${e.laneW}/${e.fwd[0].bus}/${e.rank}/${e.speed}`;
  const used = new Uint8Array(raw.length), edges: SrcEdge[] = [];
  const through = (i: number, r: number) => {
    const n = nodes[i];
    if (n.j >= 0 || n.adj.length !== 2) return -1;
    const o = n.adj[0] === r ? n.adj[1] : n.adj[0], A = raw[r].e, B = raw[o].e;
    if (o === r || B.a !== i || sig(A) !== sig(B)) return -1;
    return o;
  };
  const hasPrev = new Uint8Array(raw.length);
  raw.forEach((r, i) => { const o = through(r.e.b, i); if (o >= 0) hasPrev[o] = 1; });
  const emit = (i: number) => {
    used[i] = 1;
    const E = { ...raw[i].e, pts: [...raw[i].e.pts], geo: [...raw[i].e.geo], ways: [...raw[i].e.ways], fwd: raw[i].e.fwd.map((l) => ({ ...l })) };
    let cur = i, len = raw[i].len;
    if (nodes[E.a].j >= 0 && nodes[E.a].j === nodes[E.b].j) { E.inner = true; edges.push(E); return; }
    while (len < 500) {
      const o = through(raw[cur].e.b, cur);
      if (o < 0 || used[o] || raw[o].e.b === E.a) break;
      const N = raw[o].e;
      used[o] = 1; cur = o; len += raw[o].len;
      for (let k = 3; k < N.pts.length; k++) E.pts.push(N.pts[k]);
      E.geo.push(N.geo[0]); if (!E.ways.includes(N.ways[0])) E.ways.push(N.ways[0]);
      E.b = N.b; E.link = N.link && E.link; E.name ||= N.name;
      E.fwd.forEach((l, k) => (l.turns = N.fwd[k].turns));
    }
    edges.push(E);
  };
  raw.forEach((_, i) => { if (!hasPrev[i] && !used[i]) emit(i); });
  raw.forEach((_, i) => { if (!used[i]) emit(i); });

  // Mid-block vehicle signals near a junction belong to it.
  const sigCells = new Map<number, number[]>();
  const cell = (x: number, z: number) => (Math.floor(x / 64) + 512) * 1024 + Math.floor(z / 64) + 512;
  junctions.forEach((J, j) => {
    for (const m of J.members) { J.x += nodes[m].x; J.y += nodes[m].y; J.z += nodes[m].z; }
    const k = J.members.length; J.x /= k; J.y /= k; J.z /= k;
    const c = cell(J.x, J.z); (sigCells.get(c) ?? sigCells.set(c, []).get(c)!).push(j);
  });
  const marks: [number, number, number][] = [];
  for (const n of nodes) if (n.sig && n.j < 0) marks.push([n.x, n.z, 45]);
  for (const s of g.signals ?? []) if (s.kind === 'crossing') marks.push([s.x, s.z, 30]);
  for (const [x, z, r] of marks) {
    let best = -1, bd = r;
    for (let i = -1; i <= 1; i++) for (let k = -1; k <= 1; k++) for (const j of sigCells.get(cell(x, z) + i * 1024 + k) ?? []) {
      const d = Math.hypot(junctions[j].x - x, junctions[j].z - z);
      if (d < bd) { bd = d; best = j; }
    }
    if (best >= 0) junctions[best].sigged = true;
  }

  // Signal phases per junction: approaches on one axis share a phase.
  const arms: { e: number; hx: number; hz: number }[][] = junctions.map(() => []);
  edges.forEach((E, i) => {
    if (E.inner) return;
    const p = E.pts, n = p.length;
    const dir = (rev: boolean) => {
      const x0 = rev ? p[n - 3] : p[0], z0 = rev ? p[n - 1] : p[2];
      let dx = 0, dz = 0;
      for (let k = 3; k < n; k += 3) { const q = rev ? n - 3 - k : k; dx = p[q] - x0; dz = p[q + 2] - z0; if (Math.hypot(dx, dz) > 15) break; }
      const l = Math.hypot(dx, dz) || 1; return { e: i, hx: dx / l, hz: dz / l };
    };
    if (nodes[E.a].j >= 0) arms[nodes[E.a].j].push(dir(false));
    if (nodes[E.b].j >= 0) arms[nodes[E.b].j].push(dir(true));
  });
  const signals: SrcSignal[] = [];
  junctions.forEach((J, j) => {
    const A = arms[j].sort((p, q) => edges[q.e].rank - edges[p.e].rank || edges[q.e].width - edges[p.e].width);
    if (!J.sigged || A.length < 2) return;
    const axes: { hx: number; hz: number; rank: number }[] = [], grp = new Map<number, number>();
    for (const a of A) {
      let k = axes.findIndex((x) => Math.abs(x.hx * a.hx + x.hz * a.hz) > 0.8);
      if (k < 0) { if (axes.length < 3) { k = axes.length; axes.push({ hx: a.hx, hz: a.hz, rank: edges[a.e].rank }); } else k = Math.abs(axes[0].hx * a.hx + axes[0].hz * a.hz) > 0.6 ? 0 : 1; }
      grp.set(a.e, k);
    }
    J.box = axes[0].rank >= 3;
    J.sig = signals.length;
    const w = axes.map((x) => 14 + x.rank * 5);
    if (w.length === 1) w.push(8);
    signals.push(fixedSignal(w, ((J.x * 0.07 + J.z * 0.05) % 90 + 90) % 90, grp));
  });

  const banned = new Set<string>(), only = new Map<string, string>();
  for (const r of g.restrictions ?? []) {
    if (r.type === 'no_u_turn' || r.type.startsWith('allow')) continue;
    if (!r.via) continue;
    const vi = nidx.get(r.via);
    const key = vi === undefined ? `w${r.via}` : nodes[vi].j >= 0 ? `j${nodes[vi].j}` : `n`;
    if (r.type.startsWith('only')) only.set(`${r.from}|${key}`, r.to); else banned.add(`${r.from}|${key}|${r.to}`);
  }
  const innerWays = junctions.map(() => [] as string[]);
  for (const E of edges) if (E.inner) innerWays[nodes[E.a].j].push(...E.ways);
  return {
    name: 'geo', nodes, edges, junctions, signals, stops: [], busStops: new Map(),
    banned(f, t, j) {
      const a = edges[f].ways, b = edges[t].ways;
      const check = (w: string, key: string) => {
        const o = only.get(`${w}|${key}`);
        if (o && !b.includes(o)) return true;
        for (const v of b) if (banned.has(`${w}|${key}|${v}`)) return true;
        return false;
      };
      for (const w of a) {
        if (check(w, `j${j}`)) return true;
        for (const v of innerWays[j] ?? []) if (check(w, `w${v}`)) return true;
      }
      return false;
    },
  };
}

/** Sequential fixed-time controller: each group gets green for `greens[i]` seconds. */
export function fixedSignal(greens: number[], offset: number, grp: Map<number, number>): SrcSignal {
  const starts: number[] = []; let cycle = 0;
  for (const g of greens) { starts.push(cycle); cycle += g + 6; }
  return {
    cycle,
    group: (e) => grp.get(e) ?? -1,
    state(k, t) {
      const u = (((t + offset - starts[k]) % cycle) + cycle) % cycle;
      return u < greens[k] ? GREEN : u < greens[k] + 3 ? AMBER : RED;
    },
  };
}
