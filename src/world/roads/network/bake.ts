// Road network baker: geo layers -> RoadData.
import { clamp, frameAt, Grid, headingOf, laneCenter, inRing, wrapAngle } from '../kit/geom';
import type { Cover, Crossing, Feature, Footprint, Junction, Poly, RoadData, RoadEdge, SignalController, Turn, WaterArea } from '../kit/types';
import { armIn, armOut, banSet, inferTurns, junctionMovements, RANK, turnSide, type Movement } from '../sim/movements';
import { PolyIndex, PolyMask } from '../sim/spatial';
import { at, poly, push, r2, r4, SegIndex, type G, type Hit } from './common';
import { findTerrain, readGeoDir, readV1, type GeoSource } from './geo';
import { buildGraph } from './graph';
import { DECK_DEPTH, solveHeights, splitApproaches } from './heights';
import { buildJunctions, clusterJunctions, detectSlips } from './junctions';
import { findTwins, separate } from './layout';
import { buildShores, buildStructures, buildWalks, lineFeatures } from './scenery';
import { addWalkStage, planJunction, planMidblock, walkGroup } from './signals';
import { flatTerrain, sampler } from './terrain';

export { RANK };

export interface BakeOptions {
  /** Extra directories with (staged) v1 layers. */
  overlays?: string[];
  /** Ignore geo terrain and ship flat y=4. */
  flat?: boolean;
  /** Carry every raw LTA feature citywide. */
  fullFeatures?: boolean;
  report?: Record<string, unknown>;
}

const LTA_ARROW: Record<string, Turn[]> = {
  straight: ['through'], left: ['left'], right: ['right'], straight_left: ['left', 'through'], straight_right: ['through', 'right'],
  left_right: ['left', 'right'], straight_left_right: ['left', 'through', 'right'], merge_left: ['mergeLeft'], merge_right: ['mergeRight'], u_turn: ['uturn'],
};

export function bakeNetwork(geo: string | GeoSource, extra?: G, opts: BakeOptions = {}): RoadData {
  const src = typeof geo === 'string' ? readGeoDir(geo, opts.overlays) : geo;
  const man = src.manifest, coverage = src.coverage, waterY: number = man.waterY ?? 1;
  const v1 = readV1(src, opts);
  const gt = opts.flat ? null : findTerrain(src);
  const terrain = gt?.field ?? flatTerrain(coverage);
  const T = sampler(terrain);
  const useHeights = !!gt && v1.heights.size > 0;

  const land: Poly[] = src.items('land').map(poly);
  const landMask = new PolyMask(land);
  const isLand = (x: number, z: number) => landMask.test(x, z);
  const wRaw = new Map<string, G>();
  const water: WaterArea[] = src.items('water').filter((w: G) => w.cutsLand || ((w.kind === 'pond' || w.kind === 'water') && !(w.layer > 0))).map((w: G) => {
    wRaw.set(w.id, w);
    const lvl = gt ? v1.water.get(w.id)?.surfaceY : undefined;
    // without real terrain, raised pond levels make no sense
    const y = lvl ?? w.surfaceY ?? null;
    return { ...poly(w), geo: w.id, kind: w.kind, name: w.name ?? null, y: y == null ? null : r2(y), cutsLand: !!w.cutsLand };
  });
  const wet = new PolyIndex(water.filter((w) => w.cutsLand), coverage, 64);
  const waterAt = (x: number, z: number) => {
    if (isLand(x, z)) return null;
    const w = wet.at(x, z), raw = w ? wRaw.get(w.geo) : null;
    const kind = w?.kind ?? 'water';
    return { y: w?.y ?? waterY, kind, nav: !!raw?.navigable, name: w?.name ?? null, area: raw?.areaM2 ?? 0 };
  };
  const cover: Cover[] = [...src.items('green'), ...src.items('ground')].filter((g: G) => !(g.layer > 0) && g.footprint?.length >= 3).map((g: G) => ({ ...poly(g), geo: g.id, kind: g.kind, name: g.name ?? null, surface: g.surface ?? null }));
  const buildings: Footprint[] = src.items('buildings').filter((b: G) => !b.hidden).map((b: G) => ({ ...poly(b), geo: b.id, height: b.height, minHeight: b.minHeight ?? 0, name: b.name ?? null, type: b.type ?? 'yes', construction: !!b.underConstruction || b.type === 'construction' }));
  const bIdx = new PolyIndex(buildings.filter((b) => b.minHeight < 4 && !/roof|carport|canopy/.test(b.type)), coverage);
  const inBuilding = (x: number, z: number) => !!bIdx.at(x, z);

  const bridges = src.items('bridges');
  const bridgeName = new Map<string, string>();
  for (const b of bridges) if (b.edge && b.name) bridgeName.set(b.edge, b.name);
  const roads = src.layer('roads');
  roads.hasNoBusData = !roads.edges.some((e: G) => e.busLanes);
  for (const b of bridges) if (b.form === 'area' && b.name) {
    const ring = poly(b).ring;
    for (const e of roads.edges) if ((e.bridge || e.layer > 0) && !bridgeName.has(e.id) && inRing(ring, ...midOf(e.points))) bridgeName.set(e.id, b.name);
  }

  const { net, dropped } = buildGraph({ roads, v1, T, inBuilding, bridgeName, dest: extra?.dest ?? {}, useHeights });
  const { nodes, edges, info } = net;

  let idx = new SegIndex(edges);
  findTwins(net, idx);
  const sep = separate(net);
  idx = new SegIndex(edges);
  for (const e of edges) if (e.twin >= 0) {
    const f = frameAt(e.pts, e.cum, e.length / 2), h = idx.near(f.x, f.z, 45, (o) => o.twin === e.id || o.id === e.twin)[0];
    if (h) e.median = r2(Math.max(0, h.dist - e.width / 2 - h.e.width / 2));
    else e.median = 0;
  }
  detectSlips(net);
  const clusters = clusterJunctions(net);
  const { spans } = solveHeights(net, clusters, T, waterAt, waterY, useHeights);
  splitApproaches(net, T);
  idx = new SegIndex(edges);
  const junctions = buildJunctions(net, clusters);

  const byGeo = new Map<string, number>(), byWay = new Map<string, RoadEdge[]>();
  for (const e of edges) { for (const g of e.geo) byGeo.set(g, e.id); for (const w of e.ways) push(byWay, w, e); }

  // restrictions
  const banned: [number, number][] = [];
  for (const r of roads.restrictions ?? []) {
    if (!r.via || !r.type) continue;
    for (const f of byWay.get(r.from) ?? []) {
      const n = [f.b, f.a].find((k) => nodes[k].geo === r.via && (k === f.b || !f.oneway));
      if (n === undefined) continue;
      const j = junctions[nodes[n].junction];
      const others = (j ? j.arms.map((a) => a.edge) : nodes[n].edges).map((i) => edges[i]);
      const targets = others.filter((t) => t.ways.includes(r.to));
      if (!targets.length) continue;
      if (r.type.startsWith('no_')) for (const t of targets) { if (t !== f && (r.type !== 'no_u_turn' || j)) banned.push([f.id, t.id]); }
      else if (r.type.startsWith('only_')) for (const t of others) if (t !== f && !targets.includes(t)) banned.push([f.id, t.id]);
    }
  }
  const D = { edges, nodes, banned };
  const bs = banSet(D);

  // signal evidence
  const walkRaw = src.layer('walks') ?? { nodes: [], edges: [] };
  const crossKind = new Map<string, string>();
  for (const w of walkRaw.edges) if (w.crossing) for (const n of [w.from, w.to]) crossKind.set(n, w.crossing);
  const sigIds = new Set<string>((roads.signals ?? []).map((s: G) => s.id));

  const locate = (geoEdge: string | null | undefined, x: number, z: number, maxD: number, filter?: (e: RoadEdge) => boolean): Hit | null => {
    const id = geoEdge != null ? byGeo.get(geoEdge) : undefined;
    if (id !== undefined) { const h = idx.near(x, z, maxD * 1.5, (e) => e.id === id)[0]; if (h) return h; }
    return idx.near(x, z, maxD, filter)[0] ?? null;
  };
  /** Junction (and the arm edge) reached by walking from (e, s) toward either end within reach. */
  const junctionFrom = (e: RoadEdge, s: number, reach: number, only?: 1 | -1): { j: Junction; arm: number; d: number } | null => {
    if (info[e.id].inner >= 0) return { j: junctions[info[e.id].inner], arm: -1, d: 0 };
    let best: { j: Junction; arm: number; d: number } | null = null;
    for (const dir of [1, -1] as const) {
      if (only && dir !== only) continue;
      let cur = e, toB = dir === 1, d = toB ? e.length - s : s;
      for (let hop = 0; hop < 6 && d < reach; hop++) {
        const n = nodes[toB ? cur.b : cur.a];
        if (n.junction >= 0) {
          const j = junctions[n.junction];
          if (j.kind !== 'merge' && j.arms.filter((a) => edges[a.edge].kind !== 'service').length >= 3) {
            if (!best || d < best.d) best = { j, arm: j.arms.findIndex((a) => a.edge === cur.id && a.atA === !toB), d };
            break;
          }
        }
        const nxt = n.edges.map((i) => edges[i]).filter((o) => o !== cur && (n.edges.length === 2 || o.kind !== 'service'));
        if (nxt.length !== 1) break;
        cur = nxt[0]; toB = cur.a === n.id; d += cur.length;
      }
    }
    return best;
  };
  const roadsOnly = (e: RoadEdge) => e.kind !== 'service' && info[e.id].mode !== 'down';
  const walkable = (e: RoadEdge) => roadsOnly(e) && e.kind !== 'motorway';

  const votes = new Map<number, number>();
  const vote = (j: number, w: number) => votes.set(j, (votes.get(j) ?? 0) + w);
  type Seed = { geo: string; e: RoadEdge; s: number; kind: Crossing['kind']; width: number; inferred?: boolean };
  const seeds: Seed[] = [];
  const v1Cross = v1.crossings.length > 0;
  const orphanSignals: Hit[] = [];
  for (const e of edges) for (const g of info[e.id].marks) {
    const sig = g.kind === 'signal' || sigIds.has(g.id) || crossKind.get(g.id) === 'traffic_signals';
    if (g.kind !== 'signal' && g.kind !== 'crossing') continue;
    const s = locate(e.geo[0], g.x, g.z, 30)?.s ?? 0;
    const near = junctionFrom(e, s, 45, e.oneway ? 1 : undefined) ?? junctionFrom(e, s, 30);
    if (sig && near) vote(near.j.id, g.kind === 'signal' ? 2 : 1);
    if (sig && !near && g.kind === 'signal') { const h = locate(e.geo[0], g.x, g.z, 30); if (h) orphanSignals.push(h); }
    if (v1Cross || !walkable(e) || info[e.id].inner >= 0) continue;
    if (g.kind === 'signal' && !crossKind.has(g.id)) continue;
    const ck = crossKind.get(g.id) ?? '';
    const kind: Crossing['kind'] = sig ? 'signal' : ck === 'zebra' || ck === 'uncontrolled' ? 'zebra' : ck === 'marked' ? 'marked' : 'informal';
    seeds.push({ geo: g.id, e, s, kind, width: kind === 'signal' ? (RANK[e.kind] >= 3 ? 4 : 3) : 3 });
  }
  for (const c of v1.crossings) {
    const h = locate(c.edge, c.x, c.z, 12, walkable);
    if (!h) continue;
    const t = String(c.subtype ?? c.kind ?? '');
    const kind: Crossing['kind'] = /signal/i.test(t) ? 'signal' : /zebra/i.test(t) ? 'zebra' : /informal|unmarked/i.test(t) ? 'informal' : 'marked';
    if (kind === 'signal') { const nr = junctionFrom(h.e, h.s, 45); if (nr) vote(nr.j.id, 1); }
    if (!walkable(h.e) || info[h.e.id].inner >= 0) continue;
    seeds.push({ geo: c.id, e: h.e, s: h.s, kind, width: clamp(c.width ?? 3, 2.5, 6) });
  }
  const arrowHeads = new Grid<G>(32);
  for (const s of v1.signals) {
    if (/beacon|advance|flood|school|jumping/.test(s.subtype ?? '')) continue;
    if (/rag_arrow/.test(s.subtype ?? '')) arrowHeads.insert(at(s.x, s.z), s);
    const h = locate(s.edge, s.x, s.z, 25, roadsOnly);
    if (!h) continue;
    const nr = junctionFrom(h.e, h.s, 50);
    if (nr) vote(nr.j.id, /pedestrian/.test(s.subtype ?? '') ? 0.5 : 1);
  }

  // LTA arrows per approach
  const arrowList = new Map<number, { lane: number; d: number; t: Turn[] }[]>();
  for (const a of v1.arrows) {
    const id = byGeo.get(a.edge), t = LTA_ARROW[a.subtype];
    if (id === undefined || !t || typeof a.heading !== 'number') continue;
    const h = idx.near(a.x, a.z, 20, (e) => e.id === id)[0];
    if (!h) continue;
    const dir: 1 | -1 = Math.cos(a.heading - headingOf(h.dx, h.dz)) > 0 ? 1 : -1;
    const e = h.e, ls = dir === 1 ? e.fwd : e.bwd;
    if (!ls.length || (e.oneway && dir < 0)) continue;
    const d = (dir === 1 ? e.length - e.trimB - h.s : h.s - e.trimA);
    if (d < -2 || d > 70) continue;
    let lane = 0;
    for (let i = 1; i < ls.length; i++) if (Math.abs(laneCenter(e, dir, i) - h.lat) < Math.abs(laneCenter(e, dir, lane) - h.lat)) lane = i;
    if (Math.abs(laneCenter(e, dir, lane) - h.lat) > e.laneWidth) continue;
    push(arrowList, id * 2 + (dir === 1 ? 0 : 1), { lane, d, t });
  }

  const moves = new Map<number, Movement[]>();
  for (const j of junctions) {
    const m = junctionMovements(D, j, bs, true);
    moves.set(j.id, m);
    j.arms.forEach((a, i) => { if (armIn(D, j, i).length) a.exits = m.filter((q) => q.from === i).map((q) => q.to).sort((p, q) => p - q); });
    const lit = (votes.get(j.id) ?? 0) >= (j.inner.length || j.kind === 'cross' ? 0.5 : 1) && j.kind !== 'merge';
    if (lit) j.signal = 0; // placeholder
  }

  // Deduplicate and seat crossings beside their junctions.
  const placed = new Map<number, Seed[]>();
  const rank: Record<Crossing['kind'], number> = { signal: 3, zebra: 2, marked: 1, informal: 0 };
  seeds.sort((p, q) => rank[q.kind] - rank[p.kind]);
  for (const c of seeds) {
    const e = c.e, half = c.width / 2;
    const lo = e.trimA + (e.trimA ? half + 0.5 : half), hi = e.length - e.trimB - (e.trimB ? half + 0.5 : half);
    if (hi < lo) { if (e.length < c.width + 1) continue; c.s = (e.trimA + e.length - e.trimB) / 2; } else c.s = clamp(c.s, lo, hi);
    if (e.kind === 'trunk' && c.kind === 'informal' && e.speed > 60) continue;
    const list = placed.get(e.id) ?? [];
    if (list.some((o) => Math.abs(o.s - c.s) < 7)) continue;
    const end = c.s < 6 ? nodes[e.a] : c.s > e.length - 6 ? nodes[e.b] : null;
    if (end && end.edges.length === 2 && placed.get(end.edges[0] === e.id ? end.edges[1] : end.edges[0])?.some((o) => (o.e.a === end.id ? o.s : o.e.length - o.s) < 6)) continue;
    push(placed, e.id, c);
  }

  const signals: SignalController[] = [];
  const crossings: Crossing[] = [];
  const plans = new Map<number, NonNullable<ReturnType<typeof planJunction>>>();
  for (const j of junctions) {
    const lit = j.signal === 0;
    const m = moves.get(j.id)!;
    j.arms.forEach((a, i) => {
      const e = edges[a.edge], ls = armIn(D, j, i);
      if (!ls.length) return;
      const mine = m.filter((q) => q.from === i);
      const rel = mine.map((q) => { const f = edges[j.arms[q.to].edge]; return { side: turnSide(q.turn), cap: armOut(D, j, q.to).length, major: e.kind === 'service' || (f.kind !== 'service' && !f.restricted && (!e.name || !!f.name || f.link || RANK[f.kind] >= 1)) }; });
      const useful = rel.some((r) => r.major) ? rel.filter((r) => r.major || r.side === 0) : rel;
      const lta = arrowList.get(e.id * 2 + (a.atA ? 1 : 0));
      if (ls[0].inferred && lta && j.kind !== 'merge') {
        const got = ls.map((_, l) => lta.filter((q) => q.lane === l).sort((p, q) => p.d - q.d)[0]);
        if (got.filter(Boolean).length >= Math.ceil(ls.length * 0.6) && ls.length > 1) {
          const inf = inferTurns(ls.length, useful, lit);
          ls.forEach((l, k) => { l.turns = got[k] ? [...got[k].t] : inf[k]; if (got[k]) delete l.inferred; });
          return;
        }
      }
      if (!ls[0].inferred) return;
      if (j.kind === 'merge' || j.kind === 'roundabout' || !useful.length) {
        if (j.kind === 'merge' && useful.length === 1 && mine[0].turn === 'mergeRight' && ls.length > 1) ls[0].turns = ['mergeRight'];
        return;
      }
      const inf = inferTurns(ls.length, useful, lit);
      ls.forEach((l, k) => (l.turns = inf[k].map((t) => {
        if (t !== 'left' && t !== 'right') return t;
        const c = mine.filter((q) => turnSide(q.turn) === turnSide(t));
        return c.length && c.every((q) => q.turn === (t === 'left' ? 'slightLeft' : 'slightRight')) ? c[0].turn : t;
      })));
    });
    j.signal = -1;
    if (!lit) continue;
    const heads = arrowHeads.query(at(j.x, j.z, 45));
    const plan = planJunction(D, j, m, signals.length, (i) => heads.some((h) => typeof h.heading === 'number' && Math.abs(wrapAngle(h.heading - j.arms[i].heading)) < 0.7 && Math.hypot(h.x - j.arms[i].x, h.z - j.arms[i].z) < 30));
    if (plan) { signals.push(plan.c); plans.set(j.id, plan); }
  }
  // Carry inferred arrows upstream through short approach pieces.
  for (const j of junctions) for (const a of j.arms) {
    if (j.signal < 0) continue;
    let e = edges[a.edge], fwd = !a.atA, walked = e.length;
    const src0 = fwd ? e.fwd : e.bwd;
    while (src0.length > 1 && walked < 60) {
      const n = nodes[fwd ? e.a : e.b];
      if (n.edges.length !== 2) break;
      const o = edges[n.edges[0] === e.id ? n.edges[1] : n.edges[0]], of = o.b === n.id, ls = of ? o.fwd : o.bwd;
      if (ls.length !== src0.length || !ls[0].inferred) break;
      ls.forEach((l, k) => (l.turns = [...src0[k].turns]));
      e = o; fwd = of; walked += o.length;
    }
  }

  // yellow boxes
  if (v1.boxes.length) {
    const g = new Grid<G>(32);
    for (const b of v1.boxes) g.insert(at(b.x, b.z), b);
    for (const j of junctions) {
      const r = Math.max(10, ...j.arms.map((a) => Math.hypot(a.x - j.x, a.z - j.z)));
      j.yellowBox = j.kind !== 'merge' && g.query(at(j.x, j.z, r)).some((b) => Math.hypot(b.x - j.x, b.z - j.z) <= r);
    }
  }

  // Generated crossings on unserved legs of signalised junctions.
  for (const j of junctions) {
    if (!plans.has(j.id) || j.kind === 'roundabout') continue;
    const nearC = (a: typeof j.arms[number]) => { const e = edges[a.edge]; return placed.get(e.id)?.find((c) => (a.atA ? c.s - e.trimA : e.length - e.trimB - c.s) < 25); };
    for (const a of j.arms) {
      const e = edges[a.edge];
      if (!walkable(e) || e.slip || e.length - e.trimA - e.trimB < 10 || !(e.walkL || e.walkR)) continue;
      if (nearC(a)) continue;
      if (v1Cross) {
        // surveyed data is authoritative; only complete the missing half of a dual carriageway
        const twinArm = j.arms.find((o) => o.edge === e.twin);
        const tc = twinArm && nearC(twinArm);
        if (!tc || tc.inferred || tc.kind !== 'signal') continue;
      } else if (RANK[e.kind] < 2 || RANK[e.kind] > 5 || e.speed > 70) continue;
      const width = RANK[e.kind] >= 3 ? 4 : 3, off = width / 2 + 1;
      push(placed, e.id, { geo: `gen:${e.geo[0]}:${a.atA ? 'a' : 'b'}`, e, s: a.atA ? e.trimA + off : e.length - e.trimB - off, kind: 'signal', width, inferred: true });
    }
  }

  const mid = (e: RoadEdge, s: number) => {
    const f = frameAt(e.pts, e.cum, s);
    let q = signals.find((c) => c.junction < 0 && Math.hypot(c.x - f.x, c.z - f.z) < 35);
    if (!q) signals.push((q = planMidblock(signals.length, f.x, f.y, f.z, headingOf(f.dx, f.dz), e.twin >= 0 ? e.width * 1.6 : e.width, e.name)));
    return q.id;
  };
  for (const id of [...placed.keys()].sort((p, q) => p - q)) for (const sd of placed.get(id)!.sort((p, q) => p.s - q.s)) {
    const { e, s } = sd;
    const c: Crossing = { id: crossings.length, geo: sd.geo, at: { edge: e.id, s: r2(s), dir: 0 }, kind: sd.kind, width: r2(sd.width), signal: -1, group: -1, vehicleGroup: -1 };
    if (sd.inferred) c.inferred = true;
    if (c.kind === 'signal') {
      const nr = junctionFrom(e, s, 50), plan = nr && plans.get(nr.j.id);
      if (nr && plan && nr.arm >= 0) {
        c.group = walkGroup(plan, nr.j, nr.arm, D, moves.get(nr.j.id)!);
        c.signal = plan.c.id;
        if (c.group < 0) c.group = addWalkStage(plan.c);
      } else if (sd.inferred) continue;
      else if (e.slip) c.kind = 'zebra';
      else { c.signal = mid(e, s); c.group = 1; c.vehicleGroup = 0; }
    }
    crossings.push(c);
  }
  // Lone vehicle signals away from junctions behave as mid-block crossings.
  for (const h of orphanSignals) {
    if (!walkable(h.e) || h.e.length < 12 || crossings.some((c) => c.at.edge === h.e.id && c.signal >= 0 && Math.abs(c.at.s - h.s) < 60)) continue;
    const f = frameAt(h.e.pts, h.e.cum, h.s);
    if (signals.some((c) => c.junction >= 0 && Math.hypot(c.x - f.x, c.z - f.z) < 70)) continue;
    crossings.push({ id: crossings.length, geo: `sig:${h.e.geo[0]}`, at: { edge: h.e.id, s: r2(clamp(h.s, 3, h.e.length - 3)), dir: 0 }, kind: 'signal', width: 3.5, signal: mid(h.e, h.s), group: 1, vehicleGroup: 0, inferred: true });
  }

  // features
  const features: Feature[] = [];
  const haveLtaErp = v1.features.some((v) => v.f.kind === 'erp');
  for (const e of edges) for (const g of info[e.id].marks) {
    if (g.kind !== 'toll_gantry' || haveLtaErp) continue;
    const h = locate(e.geo[0], g.x, g.z, 40);
    if (h) features.push({ geo: g.id, kind: 'erp', x: r2(g.x), z: r2(g.z), heading: r4(headingOf(-h.dx, -h.dz)), at: { edge: e.id, s: r2(h.s), dir: 1, lat: 0 } });
  }
  features.push(...lineFeatures(src, v1, walkRaw, !!extra));
  const snap = (f: Feature, geoEdge: string | null, level: number) => {
    const stop = f.kind === 'busStop' || f.kind === 'taxiStand';
    const onSpan = f.kind === 'erp' || f.kind === 'gantry' || f.kind === 'exit';
    if (f.kind === 'linkway') return;
    const ok = (e: RoadEdge) => (level > 0 ? e.grade !== 'ground' || f.kind !== 'gantry' : level < 0 ? e.grade === 'tunnel' || e.grade === 'trench' : onSpan || (e.grade !== 'tunnel' && e.grade !== 'elevated')) && (!stop || (e.kind !== 'motorway' && e.kind !== 'service')) && (f.kind !== 'busStop' || !e.slip);
    let h: Hit | null = null;
    if (stop) {
      // prefer the carriageway on whose left kerb the stop stands
      const near = idx.near(f.x, f.z, 40, ok);
      const score = (q: Hit) => Math.max(0, q.dist - q.e.width / 2) + (q.e.oneway && q.lat < 0 ? 12 : 0) + (geoEdge && q.e.geo.includes(geoEdge) ? -4 : 0) + (info[q.e.id].inner >= 0 ? 10 : 0);
      h = near.sort((p, q) => score(p) - score(q))[0] ?? null;
    } else h = locate(geoEdge, f.x, f.z, onSpan ? 40 : 25, ok);
    if (!h) return;
    f.at = { edge: h.e.id, s: r2(h.s), dir: f.kind === 'hump' && !h.e.oneway ? 0 : h.lat > 0 || h.e.oneway ? 1 : -1, lat: r2(h.lat) };
    if (onSpan && f.heading === undefined) f.heading = r4(wrapAngle(headingOf(-h.dx, -h.dz)));
  };
  for (const v of v1.features) { snap(v.f, v.edge, v.level); features.push(v.f); }
  const v1Kinds = new Set(v1.features.map((v) => v.f.kind));
  for (const f0 of (extra?.features ?? []) as Feature[]) {
    if (v1Kinds.has(f0.kind) || ((f0.kind === 'sign' || f0.kind === 'bollard') && v1.layers.includes('furniture'))) continue;
    if (f0.x < coverage.minX || f0.x > coverage.maxX || f0.z < coverage.minZ || f0.z > coverage.maxZ) continue;
    const f: Feature = { ...f0 };
    if (f.props && !Object.keys(f.props).length) delete f.props;
    snap(f, null, 0);
    features.push(f);
  }
  for (const f of features) if (f.kind === 'busStop' && f.props?.ref != null) f.props = { ...f.props, code: String(f.props.ref) };
  // Close short gaps along a corridor.
  for (let it = 0; it < 2; it++) for (const e of edges) {
    if (!e.oneway || e.fwd.length < 3 || e.fwd[0].bus !== 'none' || e.length > 120) continue;
    const bus = (n: number, before: boolean) => nodes[n].edges.map((i) => edges[i]).find((o) => o !== e && o.name === e.name && (before ? o.b === n : o.a === n) && o.fwd[0].bus !== 'none');
    const p = bus(e.a, true), q = bus(e.b, false);
    if (p && q) e.fwd[0].bus = p.fwd[0].bus;
  }

  const ctx = { net, idx, T, isLand, waterAt, inBuilding, coverage, waterY, v1, bridges, junctions, crossings };
  const { walks, walkGeo } = buildWalks(ctx, walkRaw);
  const structures = buildStructures(ctx, walks, walkGeo, features);
  const owner = new Map<string, string>();
  for (const l of src.items('landmarks')) for (const b of l.bridges ?? []) owner.set(b, l.id);
  for (const s of structures) s.landmark = s.geo.map((g) => owner.get(g)).find(Boolean) ?? s.landmark;
  const cIdx = new PolyIndex(cover, coverage, 64);
  const shores = buildShores(ctx, land, (x, z) => cIdx.at(x, z));

  const sources = ['openstreetmap', ...new Set([...(gt?.sources ?? []), ...v1.sources])].filter((s, i, a) => a.indexOf(s) === i);
  const layersUsed = v1.layers.filter((l) => gt || !/road.?heights|water.?levels/.test(l));
  if (opts.report) Object.assign(opts.report, { dropped, separation: sep, spans: spans.map((s) => ({ up: s.up.id, dn: s.dn.id, x: r2(s.x), z: r2(s.z) })) });
  return {
    version: 1, release: `${man.release}${(gt || layersUsed.length) && man.release === "v0" ? "+v1" : ""}-net1`, coverage, waterY, sources, terrain, land, shores, water, cover, buildings,
    nodes, edges, junctions, signals, crossings, banned, walks, structures, features, layers: {},
    meta: { terrain: gt ? 'geo' : 'flat-pending', roadHeights: useHeights ? 'geo' : 'solved', deckDepth: DECK_DEPTH, v1Layers: layersUsed },
  };
}

function midOf(p: [number, number][]): [number, number] {
  const a = p[Math.floor((p.length - 1) / 2)], b = p[Math.min(p.length - 1, Math.floor((p.length - 1) / 2) + 1)];
  return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
}
