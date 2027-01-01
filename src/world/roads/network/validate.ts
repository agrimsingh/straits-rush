// Headless validation of a baked network.
// npm run headless -- src/world/roads/network/validate.ts [roads.bin|roads.json] [metrics.json] [--drives=N] [--geo=dir] [--dump=file.json for plot.py]
import fs from 'node:fs';
import { City } from '../kit/city';
import { frameAt, project, rng } from '../kit/geom';
import { signalState } from '../kit/signal-timing';
import type { RoadEdge } from '../kit/types';
import { createRoads } from '../sim/api';
import { decodeRoadDataAsync } from '../sim/data';
import { drive, makeRoamSim } from '../sim/driver';
import { RANK } from '../sim/movements';
import { DSU, intersect, SegIndex } from './common';
import { DISTRICTS } from './districts';
import { dump } from './dump';

const r3 = (v: number) => Math.round(v * 1000) / 1000;
const pct = (a: number[], p: number) => { const s = [...a].sort((x, y) => x - y); return s.length ? r3(s[Math.min(s.length - 1, Math.floor(s.length * p))]) : 0; };

export default async function main(args: string[]) {
  const [file = 'public/__cursor/assets/roads/roads.bin', out] = args.filter((a) => !a.startsWith('--'));
  const drives = Number(args.find((a) => a.startsWith('--drives='))?.slice(9) ?? 12);
  const buf = fs.readFileSync(file);
  let t = performance.now();
  const lap = () => { const n = performance.now(), d = Math.round(n - t); t = n; return d; };
  const data = await decodeRoadDataAsync(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) as ArrayBuffer);
  const decodeMs = lap();
  const city = new City(data), cityMs = lap();
  const R = createRoads(city);
  void R.field; const fieldMs = lap();
  const G = R.laneGraph, lanesMs = lap();
  const C = R.collision, colMs = lap();
  const { edges, nodes, junctions } = data;
  const deck = data.meta?.deckDepth ?? 1.2;

  // ---- reference integrity
  const errors: string[] = [];
  edges.forEach((e, i) => {
    if (e.id !== i) errors.push(`edge id ${i}`);
    if (!nodes[e.a]?.edges.includes(i) || !nodes[e.b]?.edges.includes(i)) errors.push(`edge ${i} node link`);
    if (!(e.length > 0) || e.pts.some((v) => !Number.isFinite(v))) errors.push(`edge ${i} geometry`);
    if (e.trimA + e.trimB > e.length + 0.01) errors.push(`edge ${i} trim`);
  });
  junctions.forEach((j) => { if (j.signal >= data.signals.length) errors.push('signal ref'); });

  // ---- connectivity
  const L = G.lanes, n = L.length;
  const cv = data.coverage;
  const outside = (i: number) => { const q = nodes[i]; return q.boundary || Math.min(q.x - cv.minX, cv.maxX - q.x, q.z - cv.minZ, cv.maxZ - q.z) < 60; };
  const isPub = (i: number) => L[i].kind === 'lane' && L[i].roadKind !== 'service' && !L[i].restricted;
  /** Kosaraju SCCs; lanes of one carriageway are mutually reachable. With `wrap`, trips may leave and re-enter the coverage. */
  const scc = (wrap: boolean) => {
    const N2 = n + 1, S2: number[][] = [], P2: number[][] = Array.from({ length: N2 }, () => []);
    for (const l of L) {
      const o = [...l.next]; if (l.left >= 0) o.push(l.left); if (l.right >= 0) o.push(l.right);
      S2.push(o);
    }
    S2.push([]);
    if (wrap) for (const l of L) if (l.kind === 'lane') { const e = edges[l.edge]; if (!l.next.length && outside(l.dir === 1 ? e.b : e.a)) S2[l.id].push(n); if (!l.prev.length && outside(l.dir === 1 ? e.a : e.b)) S2[n].push(l.id); }
    S2.forEach((o, i) => o.forEach((m) => P2[m].push(i)));
    const seen = new Uint8Array(N2), order: number[] = [];
    for (let s = 0; s < N2; s++) {
      if (seen[s]) continue;
      const st: [number, number][] = [[s, 0]]; seen[s] = 1;
      while (st.length) {
        const top = st[st.length - 1], nx = S2[top[0]];
        if (top[1] < nx.length) { const m = nx[top[1]++]; if (!seen[m]) { seen[m] = 1; st.push([m, 0]); } } else { order.push(top[0]); st.pop(); }
      }
    }
    const comp = new Int32Array(N2).fill(-1); let nc = 0;
    for (let q = N2 - 1; q >= 0; q--) {
      const s = order[q]; if (comp[s] >= 0) continue;
      const st = [s]; comp[s] = nc;
      while (st.length) for (const m of P2[st.pop()!]) if (comp[m] < 0) { comp[m] = nc; st.push(m); }
      nc++;
    }
    const clen = new Float64Array(nc); let pub = 0, main = 0;
    for (let i = 0; i < n; i++) if (isPub(i)) { clen[comp[i]] += L[i].length; pub += L[i].length; }
    clen.forEach((v, i) => { if (v > clen[main]) main = i; });
    return { comp, main, share: clen[main] / pub };
  };
  const { comp, main, share } = scc(false), wrapped = scc(true);
  const dsu = new DSU(nodes.length); edges.forEach((e) => dsu.union(e.a, e.b));
  const wl = new Map<number, number>(); let tot = 0;
  edges.forEach((e) => { wl.set(dsu.find(e.a), (wl.get(dsu.find(e.a)) ?? 0) + e.length); tot += e.length; });
  const stray = L.filter((l) => isPub(l.id) && wrapped.comp[l.id] !== wrapped.main && RANK[l.roadKind] >= 2).sort((a, b) => b.length - a.length);
  const gaps: number[] = [];
  for (const l of L) for (const m of l.next) { const a = G.sample(l.id, l.length), b = G.sample(m, 0); gaps.push(Math.hypot(a.x - b.x, a.z - b.z)); }

  // ---- grade
  let step = 0, all = 0, over7 = 0, over8 = 0; const grades: number[] = [];
  const worst: { g: number; name: string | null; kind: string; x: number; z: number }[] = [];
  for (const e of edges) {
    step = Math.max(step, Math.abs(e.pts[1] - nodes[e.a].y), Math.abs(e.pts[e.pts.length - 2] - nodes[e.b].y));
    let wg = 0, wx = 0, wz = 0;
    // measure over >= 5 m windows to ignore cm rounding
    let a = 0;
    for (let k = 1; k < e.cum.length; k++) {
      const l = e.cum[k] - e.cum[a];
      if (l < 5 && k < e.cum.length - 1) continue;
      if (l < 5) break;
      const g = Math.abs(e.pts[k * 3 + 1] - e.pts[a * 3 + 1]) / l;
      if (RANK[e.kind] >= 2) { all += l; if (g > 0.075) over7 += l; if (g > 0.085) over8 += l; grades.push(g); }
      if (g > wg) { wg = g; wx = e.pts[k * 3]; wz = e.pts[k * 3 + 2]; }
      a = k;
    }
    if (RANK[e.kind] >= 2) worst.push({ g: r3(wg), name: e.name, kind: e.cls, x: Math.round(wx), z: Math.round(wz) });
  }
  worst.sort((a, b) => b.g - a.g);

  // ---- clearance at grade separations
  const idx = new SegIndex(edges), lvl = (e: RoadEdge) => e.layer + (e.grade === 'elevated' ? 0.5 : e.grade === 'tunnel' ? -0.5 : 0);
  const sep: { clear: number; up: string; dn: string; x: number; z: number; service: boolean; lo: number; hi: number }[] = [];
  const done = new Set<string>();
  for (const e of edges) {
    if (e.grade !== 'elevated' && e.grade !== 'tunnel') continue;
    for (let k = 0; k < e.cum.length - 1; k++) {
      const i = k * 3, p = e.pts;
      for (const c of idx.segsNear(Math.min(p[i], p[i + 3]) - 0.1, Math.min(p[i + 2], p[i + 5]) - 0.1, Math.max(p[i], p[i + 3]) + 0.1, Math.max(p[i + 2], p[i + 5]) + 0.1)) {
        const o = c.e, j = c.k * 3;
        if (o === e || Math.abs(lvl(e) - lvl(o)) < 0.4) continue;
        const h = intersect(p[i], p[i + 2], p[i + 3], p[i + 5], o.pts[j], o.pts[j + 2], o.pts[j + 3], o.pts[j + 5]);
        if (!h) continue;
        const x = p[i] + (p[i + 3] - p[i]) * h[0], z = p[i + 2] + (p[i + 5] - p[i + 2]) * h[0];
        if ([e.a, e.b].some((q) => (q === o.a || q === o.b) && Math.hypot(nodes[q].x - x, nodes[q].z - z) < 15)) continue;
        const key = `${Math.min(e.id, o.id)}/${Math.max(e.id, o.id)}/${Math.round(x / 25)}`;
        if (done.has(key)) continue; done.add(key);
        const y1 = p[i + 1] + (p[i + 4] - p[i + 1]) * h[0], y2 = o.pts[j + 1] + (o.pts[j + 4] - o.pts[j + 1]) * h[1], up = lvl(e) > lvl(o);
        sep.push({ clear: r3((up ? y1 - y2 : y2 - y1) - deck), up: (up ? e : o).name ?? (up ? e : o).cls, dn: (up ? o : e).name ?? (up ? o : e).cls, x: Math.round(x), z: Math.round(z), service: e.kind === 'service' || o.kind === 'service', lo: Math.min(y1, y2), hi: Math.max(y1, y2) });
      }
    }
  }
  sep.sort((a, b) => a.clear - b.clear);
  const sepPub = sep.filter((s) => !s.service);
  const bridges: Record<string, number> = {};
  for (const s of data.structures) if (s.name && (s.kind === 'bridge' || s.kind === 'flyover')) for (const i of s.edges) for (let k = 0; k < edges[i].pts.length; k += 3) {
    const p = edges[i].pts;
    if (!R.field.isLand(p[k], p[k + 2])) bridges[s.name] = r3(Math.max(bridges[s.name] ?? 0, p[k + 1] - data.waterY));
  }

  // ---- signals
  let clashes = 0, groups = 0;
  for (const c of data.signals) for (const g of c.groups) {
    groups++;
    for (const o of g.conflicts ?? []) if (o > g.id) for (let s = 0; s < c.cycle; s += 0.5) {
      if (signalState(c, g.id, s) !== 'red' && signalState(c, o, s) !== 'red') { clashes++; break; }
    }
  }
  // ---- overlap between parallel carriageways
  let ovl = 0, olen = 0;
  for (const e of edges) {
    if (city.innerEdges.has(e.id) || e.kind === 'service') continue;
    for (let s = 40; s < e.length - 40; s += 10) {
      const f = frameAt(e.pts, e.cum, s); olen += 10;
      if (idx.near(f.x, f.z, 20, (o) => o !== e && o.kind !== 'service' && Math.abs(o.pts[1] - f.y) < 50).some((h) => Math.abs(h.y - f.y) < 1.5 && Math.abs(h.dx * f.dx + h.dz * f.dz) > 0.9 && h.dist < (e.width + h.e.width) / 2 - 0.5 && h.s > 20 && h.s < h.e.length - 20)) ovl += 10;
    }
  }

  // ---- routes between districts
  const hubFilter = (l: (typeof L)[number]) => comp[l.id] === main && RANK[l.roadKind] >= 2 && l.roadKind !== 'motorway' && l.grade === 'ground' && !l.restricted && l.length > 20;
  const hubs = DISTRICTS.map((d) => ({ ...d, h: G.nearest(d.x, d.z, { maxDist: 800, filter: hubFilter }) })).filter((d) => d.h);
  const routes: { from: string; to: string; length: number; ratio: number }[] = [];
  const keep: { name: string; lanes: number[] }[] = [];
  // allow either travel direction at each hub
  const alts = hubs.map((h) => { const q = G.nearest(h.h!.x, h.h!.z, { maxDist: 80, filter: (l) => hubFilter(l) && Math.abs(Math.atan2(Math.sin(G.sample(l.id, 0).heading - h.h!.heading), Math.cos(G.sample(l.id, 0).heading - h.h!.heading))) > 2 }); return q ? [h.h!.lane, q.lane] : [h.h!.lane]; });
  let failed = 0, queries = hubs.length * (hubs.length - 1); lap();
  for (let i = 0; i < hubs.length; i++) for (let j = 0; j < hubs.length; j++) {
    if (i === j) continue;
    const a = hubs[i], b = hubs[j];
    let r = G.route(a.h!.lane, b.h!.lane, { avoidRestricted: true });
    for (const l of alts[i]) for (const m of alts[j]) { const q = G.route(l, m, { avoidRestricted: true }); queries++; if (q && (!r || q.time < r.time)) r = q; }
    if (!r) { failed++; continue; }
    routes.push({ from: a.id, to: b.id, length: Math.round(r.length), ratio: r3(r.length / Math.hypot(a.h!.x - b.h!.x, a.h!.z - b.h!.z)) });
    if ((i * 7 + j) % 9 === 0) keep.push({ name: `${a.id}->${b.id}`, lanes: r.lanes });
  }
  const routeMs = (performance.now() - t) / Math.max(1, queries);
  keep.sort((a, b) => a.lanes.length - b.lanes.length);

  // structured drives across structures
  const rand = rng(7);
  const special = edges.filter((e) => (e.grade === 'elevated' || e.grade === 'tunnel') && RANK[e.kind] >= 2 && e.length > 50);
  for (let k = 0; k < 40 && special.length; k++) {
    const e = special[Math.floor(rand() * special.length)], l = G.lanesOnEdge(e.id, 1).find((q) => comp[q.id] === main);
    if (!l) continue;
    const p = G.lanes.filter((q) => hubFilter(q));
    const a = p[Math.floor(rand() * p.length)], b = p[Math.floor(rand() * p.length)];
    const r1 = G.route(a.id, l.id), r2 = G.route(l.id, b.id);
    if (r1 && r2 && keep.filter((q) => q.name.startsWith('via')).length < Math.floor(drives / 2)) keep.unshift({ name: `via ${e.grade} ${e.name ?? e.cls}`, lanes: [...r1.lanes, ...r2.lanes.slice(1)] });
    if (keep.filter((q) => q.name.startsWith('via')).length >= Math.floor(drives / 2)) break;
  }
  const pathOf = (lanes: number[]) => {
    const p: number[] = [];
    for (const id of lanes) { const l = L[id]; for (let s = 0; s < l.length; s += 3) { const q = G.sample(id, s); if (p.length && Math.hypot(q.x - p[p.length - 3], q.z - p[p.length - 1]) < 1) continue; p.push(q.x, q.y, q.z); } }
    return p;
  };
  const driveRes = keep.slice(0, drives).map((k) => { const r = drive(C, pathOf(k.lanes), 14); return { route: k.name, ...r, distance: Math.round(r.distance), maxDev: r3(r.maxDev), maxJump: r3(r.maxJump), seconds: Math.round(r.seconds), stuckAt: r.stuckAt && { x: Math.round(r.stuckAt.x), y: r3(r.stuckAt.y), z: Math.round(r.stuckAt.z) } }; });

  // edge-off tests
  const offTest = (list: RoadEdge[], want: (e: RoadEdge, y: number, t: number) => boolean) => {
    let tried = 0, held = 0; const bad: number[][] = [];
    for (const e of list) {
      const s = (e.trimA + e.length - e.trimB) / 2, f = frameAt(e.pts, e.cum, s);
      if (e.length - e.trimA - e.trimB < 50 || !want(e, f.y, R.field.terrain(f.x, f.z))) continue;
      for (const sg of [1, -1]) {
        if (sg < 0 && e.twin >= 0) continue;
        // skip where another carriageway continues outside
        const o = R.field.reach(e, sg as 1 | -1) + 6;
        if (R.deckHeight(f.x + f.dz * o * sg, f.z - f.dx * o * sg, f.y) !== null && Math.abs(R.deckHeight(f.x + f.dz * o * sg, f.z - f.dx * o * sg, f.y)! - f.y) < 1.5) continue;
        const h = Math.atan2(-f.dx, -f.dz) + sg * 0.35;
        const sim = makeRoamSim(C, { pos: { x: f.x, y: f.y, z: f.z }, heading: h });
        sim.forced.set(0, { throttle: 0.35, steer: sg * 0.05 });
        sim.stepSeconds(2.5);
        const k = sim.karts[0], pr = project(e.pts, e.cum, k.pos.x, k.pos.z);
        if (pr.s > e.length - 6 || pr.s < 6) continue;
        tried++;
        if (Math.abs(k.pos.y - pr.y) < 1 && pr.dist < o) held++; else bad.push([Math.round(f.x), Math.round(f.z)]);
      }
      if (tried >= 40) break;
    }
    return { tried, held, escapes: bad.slice(0, 5) };
  };
  const offDeck = offTest(edges.filter((e) => e.grade === 'elevated'), (e, y, tr) => (y - tr > 3 || !R.field.isLand(e.pts[0], e.pts[2]) || !R.field.isLand(...mid(e))));
  const offTrench = offTest(edges.filter((e) => e.grade === 'trench' || e.grade === 'tunnel'), (_e, y, tr) => tr - y > 3);
  let kerbTried = 0, kerbOk = 0, kerbMax = 0;
  for (const e of edges) {
    if (e.grade !== 'ground' || !e.walkL || e.length - e.trimA - e.trimB < 60 || e.id % 20) continue;
    const s = (e.trimA + e.length - e.trimB) / 2;
    let prev = NaN, mx = 0;
    for (let l = 0; l < e.width / 2 + e.walkL + 5; l += 0.1) { const q = R.pointOnEdge(e.id, s, l), g = C.groundAt({ x: q.x, y: (Number.isNaN(prev) ? q.y : prev), z: q.z }, 1.2); if (!g) break; if (!Number.isNaN(prev)) mx = Math.max(mx, Math.abs(g.y - prev)); prev = g.y; }
    kerbTried++; if (mx < 0.1) kerbOk++; kerbMax = Math.max(kerbMax, mx);
  }

  // ---- performance
  const pts = Array.from({ length: 20000 }, () => { const e = edges[Math.floor(rand() * edges.length)]; return R.pointOnEdge(e.id, rand() * e.length, (rand() - 0.5) * 30); });
  const bench = (fn: (p: (typeof pts)[number]) => unknown) => {
    for (let i = 0; i < 5000; i++) fn(pts[i]);
    const s = performance.now(); let acc = 0;
    for (const p of pts) if (fn(p) !== undefined) acc++;
    return acc ? r3(((performance.now() - s) * 1000) / pts.length) : 0;
  };
  // City-wide scatter would generate every footway tile; roam-check.ts measures those.
  const B = createRoads(city, { footways: false }), BC = B.collision;
  const perf = { groundAtUs: bench((p) => BC.groundAt(p, 1.2)), wallAtUs: bench((p) => C.wallAt(p, 0.9)), groundHeightUs: bench((p) => B.groundHeight(p.x, p.z)), deckHeightUs: bench((p) => R.deckHeight(p.x, p.z, p.y)), isOnRoadUs: bench((p) => R.isOnRoad(p.x, p.z, p.y)), nearestLaneUs: bench((p) => (p.x * 10 | 0) % 10 ? 0 : G.nearest(p.x, p.z, { maxDist: 30 })) * 10 };

  const count = <T,>(a: T[], f: (t: T) => string) => a.reduce<Record<string, number>>((m, v) => { const k = f(v); m[k] = (m[k] ?? 0) + 1; return m; }, {});
  const km = (g: string) => r3(edges.filter((e) => e.grade === g).reduce((s, e) => s + e.length, 0) / 1000);
  function twins() {
    let mx = 0; const per: Record<string, number> = {};
    for (const s of data.structures) if (s.name && s.kind === 'bridge') for (const i of s.edges) {
      const e = edges[i], o = edges[e.twin];
      if (!o || o.grade !== 'elevated') continue;
      for (let d = 5; d < e.length - 5; d += 10) { const f = frameAt(e.pts, e.cum, d), p = project(o.pts, o.cum, f.x, f.z); if (p.s > 2 && p.s < o.length - 2) { per[s.name] = Math.max(per[s.name] ?? 0, r3(Math.abs(p.y - f.y))); mx = Math.max(mx, Math.abs(p.y - f.y)); } }
    }
    return { max: r3(mx), per };
  }
  const metrics = {
    file: { mb: r3(buf.length / 1e6), release: data.release, meta: data.meta },
    counts: { nodes: nodes.length, edges: edges.length, km: r3(tot / 1000), kmByGrade: Object.fromEntries(['ground', 'ramp', 'elevated', 'trench', 'tunnel'].map((g) => [g, km(g)])), junctions: junctions.length, junctionKinds: count(junctions, (j) => j.kind), maxClusterNodes: Math.max(...junctions.map((j) => j.nodes.length)), maxClusterSpan: r3(Math.max(...junctions.flatMap((j) => j.nodes.map((q) => Math.hypot(nodes[q].x - j.x, nodes[q].z - j.z))))), signals: data.signals.length, crossings: count(data.crossings, (c) => c.kind), lanes: G.plainCount, connectors: n - G.plainCount, busStops: data.features.filter((f) => f.kind === 'busStop').length, busStopsMapped: G.busStops.length, walks: data.walks.length, walkOwners: count(data.walks, (w) => w.owner), structures: count(data.structures, (s) => s.kind), shores: count(data.shores, (s) => s.kind), features: data.features.length, twins: edges.filter((e) => e.twin >= 0).length, slips: edges.filter((e) => e.slip).length },
    integrity: { errors: errors.length, maxJointStep: r3(step) },
    connectivity: { largestWeakComponent: r3(Math.max(...wl.values()) / tot), weakComponents: wl.size, largestStrongComponentPublic: r3(wrapped.share), largestStrongComponentWithoutOutside: r3(share), maxLaneGap: pct(gaps, 1), laneGapsOver0_5: gaps.filter((g) => g > 0.5).length, strandedMajorKm: r3(stray.reduce((s, l) => s + l.length, 0) / 1000), strandedExamples: stray.slice(0, 6).map((l) => ({ name: edges[l.edge].name, cls: edges[l.edge].cls, len: Math.round(l.length), x: Math.round(l.pts[0]), z: Math.round(l.pts[2]) })) },
    grade: { p99: pct(grades, 0.99), max: pct(grades, 1), shareOver7_5: r3(over7 / (all || 1)), shareOver8_5: r3(over8 / (all || 1)), worst: worst.slice(0, 5) },
    clearance: { twinDeckStep: twins(), separations: sepPub.length, meeting5_4: sepPub.filter((s) => s.clear >= 5.4 - 0.05).length, median: pct(sepPub.map((s) => s.clear), 0.5), lowest: sepPub.slice(0, 8), serviceBelow: sep.filter((s) => s.service && s.clear < 5.3).length, bridgeTopAboveWater: bridges },
    signals: { controllers: data.signals.length, groups, clashes },
    overlapShare: r3(ovl / (olen || 1)),
    routes: { hubs: hubs.length, ok: routes.length, failed, avgMs: r3(routeMs), medianDetour: pct(routes.map((r) => r.ratio), 0.5) },
    driving: { runs: driveRes.length, reached: driveRes.filter((d) => d.reached).length, km: r3(driveRes.reduce((s, d) => s + d.distance, 0) / 1000), falls: driveRes.reduce((s, d) => s + d.falls, 0), results: driveRes },
    offEdge: { decks: offDeck, trenches: offTrench, kerbProfiles: kerbTried, kerbSmooth: kerbOk, kerbMaxStepPer10cm: r3(kerbMax) },
    perf: { decodeMs, cityMs, fieldMs, lanesMs, colMs, walls: C.wallCount, ...perf, nearestLaneUs: r3(perf.nearestLaneUs) },
  };
  const geoDir = args.find((a) => a.startsWith('--geo='))?.slice(6);
  let busRoutes: unknown;
  if (geoDir && fs.existsSync(geoDir + '/buses.json')) {
    const list = (JSON.parse(fs.readFileSync(geoDir + '/buses.json', 'utf8')).routes as { id: string; edges: string[] }[]).filter((r) => r.edges?.length > 3);
    let ok = 0, bridged = 0, legs = 0, missed = 0;
    for (const r of list.filter((_, i) => i % 4 === 0)) {
      const m = G.routeAlong(r.edges); legs++;
      if (!m) continue;
      const lastEdges = r.edges.map((e) => G.byGeo(e)[0]?.edge).filter((e) => e !== undefined && !city.innerEdges.has(e));
      bridged += m.gaps; missed += m.missed;
      if (G.lane(m.lanes[m.lanes.length - 1]).edge === lastEdges[lastEdges.length - 1]) ok++;
    }
    busRoutes = { sampled: legs, complete: ok, bridgedGaps: bridged, unmappedLegs: missed };
  }
  const dumpTo = args.find((a) => a.startsWith('--dump='))?.slice(7);
  if (dumpTo) dump(dumpTo, R, hubs.map((h) => ({ id: h.id, x: h.h!.x, z: h.h!.z, lane: h.h!.lane })), sep);
  if (busRoutes) Object.assign(metrics, { busRoutes });
  const json = JSON.stringify(metrics, null, 1);
  if (out) fs.writeFileSync(out, json); else console.log(json);
  console.log(`errors ${errors.length}, SCC ${metrics.connectivity.largestStrongComponentPublic}, drives ${metrics.driving.reached}/${driveRes.length}`);
  if (errors.length || failed) throw new Error(`network validation failed: ${errors.slice(0, 5).join(", ")} ${failed} unroutable`);
}
const mid = (e: RoadEdge): [number, number] => { const f = frameAt(e.pts, e.cum, e.length / 2); return [f.x, f.z]; };
