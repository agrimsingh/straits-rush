// Vertical solve over a vertex graph shared at joints.
import { project as projOn } from '../kit/geom';
import { setPts } from './graph';
import type { RoadEdge } from '../kit/types';
import { RANK } from '../sim/movements';
import { DSU, intersect, r2, SegIndex, type Net } from './common';
import type { Cluster } from './junctions';

/** Assumed structural depth between deck top and soffit. */
export const DECK_DEPTH = 1.2;
const HEADROOM = 5.6; // > 5.4 with margin for smoothing
export const SEPARATION = HEADROOM + DECK_DEPTH;

export interface Span { up: RoadEdge; uk: number; ut: number; dn: RoadEdge; dk: number; dt: number; x: number; z: number }

const yAt = (e: RoadEdge, k: number, t: number) => e.pts[k * 3 + 1] + (e.pts[k * 3 + 4] - e.pts[k * 3 + 1]) * t;

/** Minimum bidders for named river/bay bridges: deck top above water. */
const WATER_BRIDGES: [RegExp, number, number][] = [
  // [name, deck top above water, extra lift tolerated at nearby junctions]
  [/esplanade bridge/i, 6.0, 2.4],
  [/bayfront bridge/i, 6.0, 2.4],
  [/coleman bridge|elgin bridge/i, 6.4, 2.2],
  [/clemenceau bridge|pulau saigon/i, 6.0, 1.6],
];

export function findSpans({ edges, info, nodes }: Net, idx: SegIndex): Span[] {
  const out: Span[] = [];
  const level = (e: RoadEdge) => e.layer + (info[e.id].mode === 'up' ? 0.5 : info[e.id].mode === 'down' ? -0.5 : 0);
  const seen = new Set<string>();
  for (const e of edges) {
    if (info[e.id].mode === 'ground') continue;
    for (let k = 0; k < e.cum.length - 1; k++) {
      const i = k * 3, p = e.pts;
      for (const c of idx.segsNear(Math.min(p[i], p[i + 3]), Math.min(p[i + 2], p[i + 5]), Math.max(p[i], p[i + 3]), Math.max(p[i + 2], p[i + 5]))) {
        const o = c.e;
        if (o === e || (info[o.id].mode !== 'ground' && o.id < e.id)) continue;
        const de = level(e) - level(o);
        if (Math.abs(de) < 0.4) continue;
        const j = c.k * 3, q = o.pts;
        const hit = intersect(p[i], p[i + 2], p[i + 3], p[i + 5], q[j], q[j + 2], q[j + 3], q[j + 5]);
        if (!hit) continue;
        const x = p[i] + (p[i + 3] - p[i]) * hit[0], z = p[i + 2] + (p[i + 5] - p[i + 2]) * hit[0];
        if ([e.a, e.b].some((n) => (n === o.a || n === o.b) && Math.hypot(nodes[n].x - x, nodes[n].z - z) < 15)) continue;
        const key = `${Math.min(e.id, o.id)}_${Math.max(e.id, o.id)}_${Math.round(x / 20)}_${Math.round(z / 20)}`;
        if (seen.has(key)) continue;
        seen.add(key);
        out.push(de > 0 ? { up: e, uk: k, ut: hit[0], dn: o, dk: c.k, dt: hit[1], x, z } : { up: o, uk: c.k, ut: hit[1], dn: e, dk: k, dt: hit[0], x, z });
      }
    }
  }
  return out;
}

export function solveHeights(net: Net, clusters: Cluster[], T: (x: number, z: number) => number, waterAt: (x: number, z: number) => { y: number; nav: boolean; kind: string } | null, waterY: number, fromGeo: boolean) {
  const { nodes, edges, info } = net;
  // vertex graph
  const first = new Int32Array(edges.length);
  let N = nodes.length;
  for (const e of edges) { first[e.id] = N; N += e.cum.length - 2; }
  const V = (e: RoadEdge, k: number) => (k === 0 ? e.a : k === e.cum.length - 1 ? e.b : first[e.id] + k - 1);
  const y0 = new Float64Array(N), ter = new Float64Array(N);
  const nb: number[][] = Array.from({ length: N }, () => []);
  const lims: number[][] = Array.from({ length: N }, () => []);
  const sheares = (e: RoadEdge) => /sheares/i.test(info[e.id].bridgeName ?? '') || /sheares/i.test(e.name ?? '');
  const gradeLimit = (e: RoadEdge) => (RANK[e.kind] >= 5 ? 0.065 : RANK[e.kind] >= 2 ? 0.07 : e.kind === 'minor' ? 0.08 : 0.1);
  const link = (a: number, b: number, m: number) => { nb[a].push(b); lims[a].push(m); nb[b].push(a); lims[b].push(m); };
  const cnt = new Int32Array(nodes.length);
  for (const e of edges) {
    for (let k = 0; k < e.cum.length; k++) {
      const v = V(e, k), i = k * 3;
      ter[v] = T(e.pts[i], e.pts[i + 2]);
      if (v < nodes.length) { y0[v] += e.pts[i + 1]; cnt[v]++; } else y0[v] = e.pts[i + 1];
      if (k) { const d = e.cum[k] - e.cum[k - 1]; link(V(e, k - 1), v, d); }
    }
  }
  for (let i = 0; i < nodes.length; i++) y0[i] = cnt[i] ? y0[i] / cnt[i] : T(nodes[i].x, nodes[i].z);
  // per-vertex grades
  const gv = new Float64Array(N).fill(1);
  for (const e of edges) for (let k = 0; k < e.cum.length; k++) { const v = V(e, k); gv[v] = Math.min(gv[v], gradeLimit(e)); }

  /** Propagate a max-plus envelope: val[b] >= val[a] - g*d. */
  const envelope = (val: Float64Array, slope: (v: number) => number) => {
    const q: number[] = [], inq = new Uint8Array(N);
    for (let v = 0; v < N; v++) if (val[v] > -1e8) { q.push(v); inq[v] = 1; }
    for (let h = 0; h < q.length; h++) {
      const v = q[h]; inq[v] = 0;
      for (let k = 0; k < nb[v].length; k++) {
        const w = nb[v][k], c = val[v] - slope(w) * lims[v][k];
        if (c > val[w] + 1e-4) { val[w] = c; if (!inq[w]) { inq[w] = 1; q.push(w); } }
      }
    }
    return val;
  };

  const idx = new SegIndex(edges);
  const spans = findSpans(net, idx);

  // groups of connected structure edges
  const dsu = new DSU(edges.length);
  for (const n of nodes) {
    const es = n.edges.filter((i) => info[i].mode !== 'ground');
    for (const i of es) for (const j of es) if (i < j && info[i].mode === info[j].mode) dsu.union(i, j);
  }
  const grpLen = new Map<number, number>(), grpName = new Map<number, string>();
  for (const e of edges) if (info[e.id].mode !== 'ground') {
    const g = dsu.find(e.id); grpLen.set(g, (grpLen.get(g) ?? 0) + e.length);
    if (sheares(e)) grpName.set(g, 'sheares');
  }
  const isSheares = (e: RoadEdge) => info[e.id].mode === 'up' && sheares(e) || (info[e.id].mode === 'up' && grpName.get(dsu.find(e.id)) === 'sheares' && RANK[e.kind] >= 5);
  const soft = new Float64Array(N).fill(0.06);
  for (const e of edges) if (isSheares(e) || RANK[e.kind] === 6) for (let k = 0; k < e.cum.length; k++) soft[V(e, k)] = isSheares(e) ? 0.04 : 0.05;

  // How far the solver may move each vertex away from its base. Hard anchors are at-grade urban junctions.
  const up = new Float64Array(N).fill(-1e9), down = new Float64Array(N).fill(-1e9);
  const tol = new Float64Array(N).fill(fromGeo ? 3 : 40);
  const named = (e: RoadEdge) => WATER_BRIDGES.find(([r]) => r.test(info[e.id].bridgeName ?? ''));

  // Track allocation: maximum allowed lift per vertex, from anchors that tolerate `allow` metres.
  const anchor = new Float64Array(N).fill(-1e9); // negated allowance
  const allowance = new Map<number, number>();
  for (const e of edges) {
    const nb2 = named(e);
    if (nb2 && info[e.id].mode === 'up') for (const n of [e.a, e.b]) allowance.set(n, nb2[2]);
  }
  const near = (x: number, z: number) => {
    let a = 0.8;
    for (const [n, v] of allowance) if (Math.hypot(nodes[n].x - x, nodes[n].z - z) < 130) a = Math.max(a, v);
    return a;
  };
  const urban = (n: number) => {
    const es = nodes[n].edges.map((i) => edges[i]);
    if (es.length < 3) return false;
    const ground = es.filter((e) => info[e.id].mode === 'ground');
    return ground.filter((e) => RANK[e.kind] >= 1 && e.kind !== 'motorway' && !e.link).length >= 2;
  };
  for (const n of nodes) if (urban(n.id)) anchor[n.id] = -near(n.x, n.z);
  // motorway/flyover approaches may climb
  for (const e of edges) if (info[e.id].mode !== 'ground' && (e.kind === 'motorway' || /flyover|viaduct/i.test(info[e.id].bridgeName ?? ''))) {
    const stack = [e.a, e.b], dist = new Map(stack.map((s) => [s, 0]));
    while (stack.length) {
      const n = stack.pop()!;
      const urbanN = nodes[n].edges.filter((i) => edges[i].kind !== 'motorway' && !edges[i].link && edges[i].kind !== 'service' && info[i].mode === 'ground').length;
      if (anchor[n] > -1e8 && urbanN >= 2) anchor[n] = Math.min(anchor[n], info[e.id].mode === 'down' ? -10 : dist.get(n)! < 60 ? -3.5 : -2);
      for (const i of nodes[n].edges) {
        const o = edges[i], m = o.a === n ? o.b : o.a, d = dist.get(n)! + o.length;
        if (info[o.id].mode === 'ground' && (o.link || o.kind === 'motorway' || (nodes[n].edges.length === 2 && dist.get(n)! < 100)) && d < 400 && d < (dist.get(m) ?? 1e9)) { dist.set(m, d); stack.push(m); }
      }
    }
  }


  // ---------------- base for missing geo profiles
  if (!fromGeo) {
    const reqU = new Float64Array(N).fill(-1e9), reqD = new Float64Array(N).fill(-1e9);
    const free = envelope(Float64Array.from(anchor), (v) => soft[v]);
    for (let v = 0; v < N; v++) tol[v] = Math.max(0, -free[v]);
    const req = (arr: Float64Array, e: RoadEdge, k: number, val: number, half: number) => {
      for (let j = 0; j < e.cum.length; j++) if (Math.abs(e.cum[j] - e.cum[k]) <= half) { const v = V(e, j); arr[v] = Math.max(arr[v], val); }
    };
    // order spans bottom-up
    const e6 = (s: Span) => s.dn.kind === 'motorway' && info[s.dn.id].mode === 'ground' && RANK[s.up.kind] < 5;
    const cutD = new Float64Array(N).fill(-1e9);
    const order = [...spans].sort((a, b) => a.up.layer - b.up.layer);
    for (const s of order) {
      if (info[s.dn.id].mode === 'down') { const dd = info[s.up.id].mode === 'down' ? 10 + SEPARATION : SEPARATION + 0.4; req(reqD, s.dn, s.dk, dd, 20); req(reqD, s.dn, s.dk + 1, dd, 12); }
      else if (e6(s)) {
        // short overbridges above an expressway cutting: sink the expressway
        const want = SEPARATION + 0.4;
        req(cutD, s.dn, s.dk, want, 20); req(cutD, s.dn, s.dk + 1, want, 12);
      } else {
        const below = Math.max(0, reqU[V(s.dn, s.dk)]);
        const want = y0[V(s.dn, s.dk)] - ter[V(s.up, s.uk)] + below + SEPARATION;
        req(reqU, s.up, s.uk, want + 0.3, 25); req(reqU, s.up, s.uk + 1, want + 0.3, 12);
      }
    }
    for (const e of edges) {
      const inf = info[e.id], L = grpLen.get(dsu.find(e.id)) ?? 0;
      for (let k = 0; k < e.cum.length; k++) {
        const v = V(e, k), w = waterAt(e.pts[k * 3], e.pts[k * 3 + 2]);
        if (inf.mode === 'up') {
          if (sheares(e)) { if (e.layer >= 2 && e.kind === 'motorway') reqU[v] = Math.max(reqU[v], 21); }
          else if (w?.nav && RANK[e.kind] >= 2 && !(e.link && RANK[e.kind] >= 5)) reqU[v] = Math.max(reqU[v], w.y + (named(e)?.[1] ?? 5.8) - ter[v]);
          else if (e.kind === 'motorway' && !e.link && L > 300) reqU[v] = Math.max(reqU[v], SEPARATION + 0.5 * Math.max(0, e.layer - 1) * 4);
          else if (!w && L > 60 && /flyover|viaduct/i.test(inf.bridgeName ?? '')) reqU[v] = Math.max(reqU[v], SEPARATION);
        } else if (inf.mode === 'down' && L > 80) {
          // bore through hills without going under the portal level
          const depth = e.kind === 'motorway' ? (w ? 16 : 10) : 8;
          reqD[v] = Math.max(reqD[v], w ? Math.max(depth, ter[v] - w.y + 12) : Math.max(0, Math.min(depth, depth + (ter[v] - 4) * 0.8)));
        }
      }
    }
    for (let v = 0; v < N; v++) { if (reqU[v] > tol[v]) reqU[v] = tol[v] > 0.5 ? tol[v] : -1e9; if (reqD[v] > tol[v]) reqD[v] = tol[v] > 0.5 ? tol[v] : -1e9; }
    // Sheares links climb on their own long ramps; anchor only junctions off the motorway system
    const freeS = envelope(Float64Array.from(anchor, (a, v) => (a > -1e8 && nodes[v].edges.some((i) => edges[i].kind === 'motorway' || (edges[i].link && RANK[edges[i].kind] >= 5)) ? -1e9 : a)), (v) => soft[v]);
    for (const e of edges) if (isSheares(e)) for (let k = 0; k < e.cum.length; k++) { const v = V(e, k); if (e.layer >= 2 && e.kind === 'motorway') reqU[v] = Math.max(reqU[v], Math.min(20, -freeS[v])); }
    for (let v = 0; v < N; v++) reqD[v] = Math.max(reqD[v], cutD[v]);
    const D = envelope(reqD, (v) => Math.max(0.055, soft[v]));
    const U = envelope(reqU, (v) => soft[v]);
    for (let v = 0; v < N; v++) y0[v] = ter[v] + Math.max(0, U[v]) - Math.max(0, D[v]);
    writeBack(y0);
  }

  // ---------------- corrections on top of the base
  const realSpans = spans.filter((s) => !fromGeo || Math.abs(yAt(s.up, s.uk, s.ut) - yAt(s.dn, s.dk, s.dt)) > 2.5);
  const free = envelope(Float64Array.from(anchor), (v) => soft[v] * 0.9);
  const limit = (v: number) => Math.min(fromGeo ? 3.5 : 6, Math.max(0, -free[v]));
  const demand = (arr: Float64Array, e: RoadEdge, k: number, val: number, half: number) => {
    const c = (e.cum[k] + e.cum[k + 1]) / 2;
    for (let j = 0; j < e.cum.length; j++) if (j === k || j === k + 1 || Math.abs(e.cum[j] - c) <= half) { const v = V(e, j); arr[v] = Math.max(arr[v], Math.min(val, limit(v))); }
  };
  for (const s of realSpans) {
    // Race bridges are pinned to a surveyed-style deck height.
    if (/esplanade bridge|bayfront bridge/i.test(info[s.up.id].bridgeName ?? '')) continue;
    const gap = yAt(s.up, s.uk, s.ut) - yAt(s.dn, s.dk, s.dt);
    const need = SEPARATION + 0.4 - gap;
    if (need <= 0.4) continue;
    const half = s.dn.width / 2 + 6;
            const cu = limit(V(s.up, s.uk)), cd = fromGeo ? limit(V(s.dn, s.dk)) : Math.max(limit(V(s.dn, s.dk)), info[s.dn.id].mode === 'down' ? 6 : 0);
    if (info[s.up.id].mode === 'up' && (cu >= need || info[s.dn.id].mode !== 'down' && (cu >= cd || RANK[s.dn.kind] >= 2 && y0[V(s.dn, s.dk)] > ter[V(s.dn, s.dk)] - 2))) demand(up, s.up, s.uk, need, half + 4);
    else if (fromGeo || info[s.dn.id].mode !== 'down') demand(down, s.dn, s.dk, need, s.up.width / 2 + 6);
    else for (let j = 0; j < s.dn.cum.length; j++) if (Math.abs(s.dn.cum[j] - s.dn.cum[s.dk]) < s.up.width / 2 + 14) { const v = V(s.dn, j); down[v] = Math.max(down[v], need); }
  }
  for (const e of edges) {
    if (info[e.id].mode !== 'up') continue;
    const target = isSheares(e) || e.kind === 'motorway' ? 0 : named(e)?.[1] ?? (RANK[e.kind] >= 2 ? 5.8 : 0);
    if (!target) continue;
    // lift only the middle of each wet run so short spans keep gentle shoulders
    let k = 0;
    while (k < e.cum.length) {
      const wet = (j: number) => waterAt(e.pts[j * 3], e.pts[j * 3 + 2])?.nav;
      if (!wet(k)) { k++; continue; }
      let m = k;
      while (m + 1 < e.cum.length && wet(m + 1)) m++;
      const a = e.cum[k], b = e.cum[m], mid = (a + b) / 2, inset = Math.min(30, (b - a) * 0.25);
      for (let j = k; j <= m; j++) {
        if (Math.min(e.cum[j] - a, b - e.cum[j]) < inset && Math.abs(e.cum[j] - mid) > 5) continue;
        const v = V(e, j), need = waterY + target - y0[v];
        if (need > 0) up[v] = Math.max(up[v], Math.min(need, limit(v)));
      }
      k = m + 1;
    }
  }
  // tie twins and cluster nodes together so decks stay level across
  const tie: [number, number, number][] = [];
  const level: [number, number, number][] = [], levelT: number[] = [];
  for (const c of clusters) for (let i = 1; i < c.nodes.length; i++) {
    const a = nodes[c.nodes[0]], b = nodes[c.nodes[i]];
    tie.push([a.id, b.id, 0.03 * Math.hypot(a.x - b.x, a.z - b.z)]);
  }
  for (const e of edges) {
    const ei = info[e.id];
    if (ei.mode !== 'up') continue;
    for (let k = 1; k < e.cum.length - 1; k++) {
      const h = idx.near(e.pts[k * 3], e.pts[k * 3 + 2], 45, (o) => o !== e && info[o.id].mode === 'up' && (o.id === e.twin || o.twin === e.id || (!!ei.bridgeName && info[o.id].bridgeName === ei.bridgeName && o.name === e.name && o.oneway && !o.link && !e.link)))[0];
      if (!h || h.s < 0.5 || h.s > h.e.length - 0.5) continue;
      const dx = e.pts[k * 3 + 3] - e.pts[k * 3], dz = e.pts[k * 3 + 5] - e.pts[k * 3 + 2];
      if (Math.abs(dx * h.dx + dz * h.dz) < 0.9 * Math.hypot(dx, dz)) continue;
      const a = V(e, k), b = V(h.e, h.k), c = V(h.e, h.k + 1);
      if (Math.abs(y0[a] - (y0[b] + (y0[c] - y0[b]) * h.t)) < 1.5) level.push([a, b, c]); levelT.push(h.t);
    }
  }
  // branches leaving one node stay level while their carriageways overlap
  const fork: [number, number, number][] = [];
  for (const n of nodes) {
    if (n.edges.length < 3) continue;
    for (const i of n.edges) for (const j of n.edges) {
      const e = edges[i], o = edges[j];
      if (i >= j || (fromGeo ? Math.abs(y0[n.id] - ter[n.id]) < 1 : info[i].mode === 'ground' && info[j].mode === 'ground' && Math.abs(y0[n.id] - ter[n.id]) < 0.5)) continue;
      for (let q = 1; q < e.cum.length - 1; q++) {
        const k = e.a === n.id ? q : e.cum.length - 1 - q;
        const pr = projOn(o.pts, o.cum, e.pts[k * 3], e.pts[k * 3 + 2]);
        if (q * 8 > 150 || pr.dist > (e.width + o.width) / 2 + 1) break;
        let m = 0; while (m < o.cum.length - 1 && o.cum[m] < pr.s) m++;
        fork.push([V(e, k), V(o, m), 0.2 + pr.dist * 0.04 + (o.cum[m] - pr.s) * 0.07]);
      }
    }
  }
    // share lift across twin decks before spreading it
  const U0 = envelope(Float64Array.from(up), (v) => soft[v] * 0.8);
  for (const [a, b] of level) {
    const want = Math.min(limit(a), Math.max(0, U0[b]) + y0[b] - y0[a]);
    if (want > 0.05) up[a] = Math.max(up[a], want);
  }
  envelope(up, (v) => soft[v] * 0.8);
  envelope(down, (v) => soft[v] * 0.85);
  // round off the lift profile without losing any of it
  const blur = (arr: Float64Array) => {
    let cur = Float64Array.from(arr, (v) => Math.max(0, v));
    const base = Float64Array.from(cur);
    for (let it = 0; it < 12; it++) {
      const nx = Float64Array.from(cur);
      for (let v = 0; v < N; v++) {
        if (!nb[v].length) continue;
        let s = 0;
        for (const w of nb[v]) s += cur[w];
        nx[v] = Math.max(base[v], 0.5 * cur[v] + (0.5 * s) / nb[v].length);
      }
      cur = nx;
    }
    return cur;
  };
  const U = blur(up), D = blur(down);

  // Relax under grade limits.
  const y = new Float64Array(N);
  for (let v = 0; v < N; v++) y[v] = y0[v] + U[v] - D[v];
  const gmax = lims.map((l, v) => l.map((d, k) => Math.max(d * Math.min(gv[v], gv[nb[v][k]]), fromGeo ? Math.abs(y0[v] - y0[nb[v][k]]) : 0)));
  const smoothV = new Uint8Array(N);
  for (const e of edges) for (let k = 0; k < e.cum.length; k++) {
    const v = V(e, k);
    if (!fromGeo ? Math.abs(y[v] - ter[v]) > 0.01 : info[e.id].mode !== 'ground' || U[v] > 0 || D[v] > 0 || info[e.id].geoKind === 'trench') smoothV[v] = 1;
  }
  const project = (iters: number) => {
    for (let it = 0; it < iters; it++) {
      let worst = 0;
      for (let q = 0; q < N; q++) {
        const v = it & 1 ? N - 1 - q : q;
        for (let k = 0; k < nb[v].length; k++) {
          const w = nb[v][k];
          if (w < v) continue;
          const d = y[v] - y[w], ex = Math.abs(d) - gmax[v][k];
          if (ex > 1e-5) { const m = (Math.sign(d) * ex) / 2; y[v] -= m; y[w] += m; worst = Math.max(worst, ex); }
        }
      if (it >= iters - 60) continue;
      }
      for (const [a, b, m] of fork) {
        const d = y[a] - y[b], ex = Math.abs(d) - m;
        if (ex > 0) { const s = Math.sign(d) * ex * 0.5; y[a] -= s; y[b] += s; }
      }
      for (let q = 0; q < level.length; q++) {
        const [a, b, c] = level[q], t = levelT[q];
        const d = y[a] - (y[b] * (1 - t) + y[c] * t), ex = Math.abs(d) - 0.05;
        if (ex <= 0) continue;
        const m = Math.sign(d) * ex * 0.4, g = m / ((1 - t) ** 2 + t * t);
        y[a] -= m; y[b] += g * (1 - t); y[c] += g * t;
        worst = Math.max(worst, ex);
      }
      worst = 1;
      for (const [a, b, m] of tie) {
        const d = y[a] - y[b], ex = Math.abs(d) - m;
        if (ex > 0) { const s = Math.sign(d) * ex * 0.25; y[a] -= s; y[b] += s; }
      }
      if (worst < 0.002) break;
    }
  };
  for (let it = 0; it < (fromGeo ? 6 : 20); it++) {
    const ny = Float64Array.from(y);
    for (let v = 0; v < N; v++) {
      if (!smoothV[v] || nb[v].length !== 2) continue;
      const [a, b] = nb[v], [la, lb] = lims[v];
      const t = (y[a] * lb + y[b] * la) / (la + lb || 1);
      ny[v] = y[v] + (t - y[v]) * 0.5;
    }
    y.set(ny);
  }
  project(fromGeo ? 200 : 400);
  for (let v = 0; v < N; v++) y[v] = r2(y[v]);
  writeBack(y);
  function writeBack(arr: Float64Array) {
    for (const n of nodes) n.y = arr[n.id];
    for (const e of edges) for (let k = 0; k < e.cum.length; k++) e.pts[k * 3 + 1] = arr[V(e, k)];
  }

  // ---------------- classify
  const nearS = structureReach(net);
  for (const e of edges) {
    const inf = info[e.id];
    if (inf.mode !== 'ground') continue;
    let hi = 0, lo = 0, corr = 0, off = 0;
    for (let k = 0; k < e.cum.length; k++) {
      const v = V(e, k), d = y[v] - ter[v];
      hi = Math.max(hi, d); lo = Math.min(lo, d); corr = Math.max(corr, Math.abs(y[v] - y0[v]));
      if (k && Math.abs(d) > 1) off += e.cum[k] - e.cum[k - 1];
    }
    const major = Math.max(hi, -lo);
    const th = fromGeo ? (inf.geoKind === 'trench' ? 1 : RANK[e.kind] >= 2 ? 1.8 : 3) : 1.2;
    if (major > th && (off > 15 || major > 3 || off > e.length * 0.4)) {
      if (fromGeo && inf.geoKind !== 'trench' && corr < 1.2 && !nearS[e.id]) continue;
      e.grade = hi > -lo ? 'ramp' : 'trench';
    }
  }
  return { spans: realSpans };
}

/** Ground edges reachable within 250 m of a structure along non-branching approaches. */
function structureReach({ nodes, edges, info }: Net) {
  const hit = new Uint8Array(edges.length), best = new Map<number, number>(), q: number[] = [];
  for (const e of edges) if (info[e.id].mode !== 'ground') for (const n of [e.a, e.b]) { best.set(n, 0); q.push(n); }
  for (let h = 0; h < q.length; h++) {
    const n = q[h], d = best.get(n)!;
    if (d > 0 && nodes[n].edges.length > 2) continue;
    for (const i of nodes[n].edges) {
      const e = edges[i];
      if (info[i].mode !== 'ground') continue;
      hit[i] = 1;
      const m = e.a === n ? e.b : e.a, nd = d + e.length + 0.01;
      if (nd < 250 && nd < (best.get(m) ?? Infinity)) { best.set(m, nd); q.push(m); }
    }
  }
  return hit;
}

/** Split long classified approaches so each piece has one grade. Returns nothing; appends nodes and edges. */
export function splitApproaches(net: Net, T: (x: number, z: number) => number) {
  const { nodes, edges, info } = net;
  const count = edges.length;
  for (let id = 0; id < count; id++) {
    const e = edges[id];
    if ((e.grade !== 'ramp' && e.grade !== 'trench') || e.length < 120) continue;
    const n = e.cum.length;
    const cls = (k: number) => { const d = e.pts[k * 3 + 1] - T(e.pts[k * 3], e.pts[k * 3 + 2]); return d > 0.8 ? 1 : d < -0.8 ? -1 : 0; };
    const runs: { c: number; a: number; b: number }[] = [];
    for (let k = 0; k < n - 1; k++) {
      const c = cls(k) || cls(k + 1), l = runs[runs.length - 1];
      if (l && l.c === c) l.b = k + 1; else runs.push({ c, a: k, b: k + 1 });
    }
    for (let i = 0; i < runs.length && runs.length > 1; i++) {
      const r = runs[i];
      if (e.cum[r.b] - e.cum[r.a] >= 40) continue;
      if (i > 0) runs[i - 1].b = r.b; else runs[1].a = r.a;
      runs.splice(i, 1); i = -1;
    }
    for (let i = runs.length - 1; i > 0; i--) if (runs[i].c === runs[i - 1].c) { runs[i - 1].b = runs[i].b; runs.splice(i, 1); }
    if (runs.length < 2) continue;
    const orig = { ...e }, inf = info[id];
    const pieces: RoadEdge[] = [];
    let a = orig.a;
    runs.forEach((r, i) => {
      const pts = orig.pts.slice(r.a * 3, r.b * 3 + 3);
      let b = orig.b;
      if (i < runs.length - 1) { b = nodes.length; nodes.push({ id: b, geo: `cut:${orig.geo[0]}:${i}`, x: pts[pts.length - 3], y: pts[pts.length - 2], z: pts[pts.length - 1], edges: [], junction: -1, boundary: false }); }
      const grade = r.c > 0 ? 'ramp' : r.c < 0 ? 'trench' : 'ground';
      const last = i === runs.length - 1, firstP = i === 0;
      const copy = (ls: typeof e.fwd, keep: boolean) => ls.map((l) => (keep || !l.turns.some((t) => t !== 'through') && !l.inferred ? { ...l, turns: [...l.turns] } : { turns: ['through' as const], bus: l.bus, inferred: true }));
      const p: RoadEdge = i === 0 ? e : { ...orig, id: edges.length };
      Object.assign(p, { a, b, grade, fwd: copy(orig.fwd, last), bwd: copy(orig.bwd, firstP) });
      setPts(p, pts);
      const pi = { ...inf, turnsF: last ? inf.turnsF : null, turnsB: firstP ? inf.turnsB : null, marks: inf.marks.filter((m) => { const s = projOn(orig.pts, orig.cum, m.x, m.z).s; return s >= orig.cum[r.a] && (last || s < orig.cum[r.b]); }) };
      if (i === 0) { info[id] = pi; nodes[orig.b].edges = nodes[orig.b].edges.filter((q) => q !== id); }
      else { nodes[a].edges.push(p.id); edges.push(p); info.push(pi); pieces.push(p); }
      nodes[b].edges.push(p.id);
      a = b;
    });
    if (orig.twin >= 0) {
      const all = [e, ...pieces], t = edges[orig.twin];
      if (t.twin === id) t.twin = all.reduce((p, q) => (q.length > p.length ? q : p)).id;
    }
  }
}
