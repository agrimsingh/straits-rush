import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { setAssetReader } from '../../../core/assets-io';
import { WorldShared } from '../../../sim/world';
import { City } from '../kit/city';
import { footwayAt, plantingStrips } from '../kit/footway';
import { signalRemaining, signalState } from '../kit/signal-timing';
import { bakeNetwork } from '../network/bake';
import { buildFoot } from '../network/foot-bake';
import { fixtureExtra, fixtureSource } from '../network/fixture';
import { DECK_DEPTH } from '../network/heights';
import { createRoads, getRoads, loadRoads, setRoads } from './api';
import { gzip } from './codec';
import { encodeFootData, FootData } from './footdata';
import { decodeRoadData, decodeRoadDataAsync, encodeRoadData, readRoadData } from './data';
import { drive, makeRoamSim } from './driver';
import roadsWorld, { registerRoads } from './roads.world';

const ab = (u: Uint8Array) => u.buffer.slice(u.byteOffset, u.byteOffset + u.byteLength) as ArrayBuffer;
const data = bakeNetwork(fixtureSource(), fixtureExtra);
const mk = (o = {}) => createRoads(new City(data), o);
const R = mk();

describe('codec', () => {
  it('round-trips geometry, terrain bits and layer payloads', async () => {
    const layers = { markings: { a: [0.123456789, -3.3e-7, 1e20], s: '路口', n: null, b: { c: [true, 'x'] } } };
    const heights = Float32Array.from(data.terrain.heights, (v, i) => v + Math.sin(i) * 0.1234567);
    const bin = encodeRoadData({ ...data, layers, terrain: { ...data.terrain, heights } });
    const d = await decodeRoadDataAsync(ab(await gzip(bin)));
    expect(d.layers).toEqual(layers);
    expect(Array.from(d.terrain.heights)).toEqual(Array.from(heights));
    expect(d.edges.length).toBe(data.edges.length);
    d.edges.forEach((e, i) => { expect(e.pts).toEqual(data.edges[i].pts); expect(e.length).toBeCloseTo(data.edges[i].length, 6); expect(e.fwd).toEqual(data.edges[i].fwd); });
    expect(d.junctions).toEqual(data.junctions);
    expect(d.signals).toEqual(data.signals);
    expect(d.features).toEqual(data.features);
    expect(decodeRoadData(JSON.stringify({ ...data, terrain: { ...data.terrain, heights: [4] } })).edges.length).toBe(data.edges.length);
  });

  it('registers nothing when assets are absent', async () => {
    setAssetReader(async () => { throw new Error('missing'); });
    setRoads(undefined);
    expect(await loadRoads()).toBeNull();
    const w = new WorldShared();
    await roadsWorld.load(w);
    expect(w.services.size).toBe(0); expect(w.colliders.size).toBe(0); expect(w.terrain).toBeNull();
    setRoads(undefined);
  });
  it('prefers the binary file and falls back to JSON', async () => {
    const z = ab(await gzip(encodeRoadData({ ...data, release: 'bin' })));
    const j = ab(new TextEncoder().encode(JSON.stringify({ ...data, release: 'json', terrain: { ...data.terrain, heights: [4] } })));
    setAssetReader(async (p) => (p.endsWith('.bin') ? z : j));
    expect((await readRoadData()).release).toBe('bin');
    setAssetReader(async (p) => { if (p.endsWith('.bin')) throw new Error('404'); return j; });
    expect((await readRoadData()).release).toBe('json');
  });
});

describe('bake', () => {
  const E = (w: string) => R.edgesByWay(w)[0];
  it('drops junk and keeps joints watertight', () => {
    expect(R.edgesByWay('w900')).toEqual([]); expect(R.edgesByWay('w901')).toEqual([]);
    expect(E('w100')).toBe(E('w101'));
    expect(E('w300').destination).toBe('Somewhere');
    expect(data.meta?.terrain).toBe('flat-pending');
    for (const e of data.edges) {
      expect(e.pts[1]).toBe(data.nodes[e.a].y); expect(e.pts[e.pts.length - 2]).toBe(data.nodes[e.b].y);
      for (let k = 1; k < e.cum.length; k++) {
        const l = e.cum[k] - e.cum[k - 1];
        expect(l).toBeLessThan(10.01);
        if (l > 1) expect(Math.abs(e.pts[k * 3 + 1] - e.pts[k * 3 - 2]) / l).toBeLessThan(0.08);
      }
    }
  });
  it('lifts flyovers and bridges, sinks tunnels', () => {
    const lv = R.levelsAt(-150, 0);
    expect(lv.length).toBe(2);
    expect(lv[0] - lv[1] - DECK_DEPTH).toBeGreaterThanOrEqual(5.4);
    expect(R.deckHeight(-150, 0, 10)).toBeCloseTo(lv[0], 1);
    expect(R.deckHeight(-150, 0, 4.5)).toBeCloseTo(4, 1);
    expect(R.groundHeight(-150, 0)).toBeCloseTo(4, 1);
    expect(R.deckHeight(0, 270)!).toBeGreaterThan(6);
    expect(R.levelsAt(450, 0).at(-1)!).toBeLessThan(4 - 6.6 + 0.01);
    expect(data.edges.some((e) => e.grade === 'trench')).toBe(true);
    expect(data.structures.map((s) => s.kind)).toEqual(expect.arrayContaining(['flyover', 'bridge', 'overhead']));
    expect(R.deckHeight(-400, 0, 10)).toBeGreaterThan(9);
  });
  it('separates twins and marks bus lanes', () => {
    const a = E('w500');
    expect(a.twin).toBe(E('w501').id);
    expect(a.median).toBeGreaterThan(0.5);
    expect(E('w200').fwd[0].bus).toBe('full');
    const turns = E('w200').fwd.flatMap((l) => l.turns);
    expect(turns).toEqual(expect.arrayContaining(['left', 'through', 'right']));
  });
  it('assigns walk owners and shores', () => {
    expect(R.walkByGeo('k10')!.owner).toBe('surface');
    expect(R.walkByGeo('k13')!.owner).toBe('ground');
    const c = R.walkByGeo('k11')!;
    expect(c.owner).toBe('none'); expect(c.crossing).toBeDefined();
    expect(R.walkSignal(c.id, 0)?.controller).toBeGreaterThanOrEqual(0);
    expect(data.shores.length).toBe(2);
  });
  it('consumes v1 terrain, heights and street layers', () => {
    const nx = 76, heights = Array.from({ length: nx * nx }, (_, i) => 4 + (i % nx) * 0.0625);
    const src = fixtureSource({
      terrain: { x0: -600, z0: -600, width: nx, height: nx, spacing: 16, heights, sources: ['dem'] },
      furniture: { sources: ['lta'], items: [{ id: 'f1', kind: 'bus_stop', x: 11, z: -100, ref: '08057', services: ['7'], edge: 'w200:0', name: 'Stop' }, { id: 'f2', kind: 'lamp_post', x: 12, z: -150, edge: 'w200:0' }, { id: 'f3', kind: 'signal', subtype: 'ground', x: 8, z: 8, edge: 'w200:0' }] },
      structures: { items: [{ id: 'g1', kind: 'gantry', subtype: 'erp', points: [[-8, -300], [8, -300]], edge: 'w200:0' }] },
      'road-extras': { items: [{ edge: 'w200:0', measuredWidth: 13.1, kerbCoverage: 1 }] },
      'road-heights': { items: [{ edge: 'w101:0', y: [4, 4], kind: 'ground' }] },
    });
    const d = bakeNetwork(src, fixtureExtra), r = createRoads(new City(d));
    expect(d.meta?.terrain).toBe('geo');
    expect(Array.from(d.terrain.heights)).toEqual(heights);
    expect(d.sources).toEqual(expect.arrayContaining(['dem', 'lta']));
    expect(r.laneGraph.busStops.map((b) => b.code)).toEqual(['08057']);
    expect(r.gantries().length).toBe(1);
    expect(r.features('lamp')[0].at?.edge).toBe(r.edgesByWay('w200')[0].id);
    expect(r.edgesByWay('w200')[0].width).toBe(13.1);
  });
});

describe('lanes and signals', () => {
  const g = R.laneGraph;
  it('has consistent, continuous links', () => {
    for (const l of g.lanes) for (const n of l.next) {
      expect(g.lane(n).prev).toContain(l.id);
      const a = g.sample(l.id, l.length), b = g.sample(n, 0);
      expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeLessThan(0.2);
    }
    expect(new Set(g.lanes.map((l) => l.key)).size).toBe(g.lanes.length);
    const l = g.lanes[3];
    expect(g.laneByKey(l.key)).toBe(l);
  });
  it('finds and looks up lanes', () => {
    const h = g.nearest(5, -200)!;
    const ref = g.byGeo('w200:0')[0];
    expect(ref.lanes).toContain(h.lane);
    expect(g.byWay(200)).toEqual([ref.edge]);
    expect(g.data).toBe(data); expect(g.laneCenter(ref.edge, 1, 0)).toBeGreaterThan(0); expect(g.stopLineS(ref.edge, true)).toBeLessThan(489);
    expect(g.arrowGroup(0, 0)).toBeGreaterThanOrEqual(-1); expect(g.signalState(0, 0, 0)).toBeTruthy();
    expect(Math.abs(Math.abs(h.heading) - Math.PI)).toBeLessThan(0.01);
    // southbound traffic: leftmost lane is to the east
    expect(g.sample(ref.lanes[0], 100).x).toBeGreaterThan(g.sample(ref.lanes[1], 100).x);
    const b = g.busStop('01012')!;
    expect(b.lane).toBe(ref.lanes[0]); expect(b.services).toEqual(['10', '57']); expect(b.kerb.x).toBeGreaterThan(b.stop.x);
  });
  it('routes across the city', () => {
    const r = g.routeBetween(-500, -3, 0, 500)!;
    expect(r).toBeTruthy();
    expect(g.routeEdges(r).some((q) => q.edge === g.byWay('w202')[0])).toBe(true);
    const path: number[] = [];
    for (const id of r.lanes) { const l = g.lane(id); for (let s = id === r.lanes[0] ? 50 : 0; s < l.length; s += 4) { const p = g.sample(id, s); path.push(p.x, p.y, p.z); } }
    const res = drive(R.collision, path, 12);
    expect(res.stuckAt).toBeNull();
    const along = g.routeAlong(['w100', 'w103']);
    expect(along?.lanes.length).toBeGreaterThan(1);
  });
  it('runs non-conflicting plans', () => {
    expect(data.signals.length).toBeGreaterThanOrEqual(2);
    for (const c of data.signals) for (let t = 0; t < c.cycle; t += 0.5) for (const a of c.groups) {
      const on = (i: number) => ['green', 'walk', 'flash', 'amber'].includes(signalState(c, i, t));
      if (on(a.id)) for (const b of a.conflicts!) expect(on(b)).toBe(false);
      const left = signalRemaining(c, a.id, t);
      if (t === 10) expect(signalState(c, a.id, t + left + 0.01)).not.toBe(signalState(c, a.id, t));
    }
    let now = 0;
    const r = mk({ clock: () => now });
    const lane = r.laneGraph.byGeo('w200:0')[0].lanes[0], L = r.laneGraph.lane(lane);
    const seen = new Set<string>();
    for (; now < 150; now += 2) seen.add(r.signals.forLane(lane)!.state);
    expect([...seen]).toEqual(expect.arrayContaining(['green', 'amber', 'red']));
    expect(L.stops[0].s).toBeLessThan(L.length);
    const c = r.laneGraph.crossings.find((q) => q.controller >= 0)!;
    expect(r.signals.forCrossing(c.id, 5)?.controller).toBe(c.controller);
  });
});

describe('collision', () => {
  const col = R.collision;
  it('handles stacked surfaces and terrain kinds', () => {
    const up = R.levelsAt(-150, 0)[0];
    expect(col.groundAt({ x: -150, y: up + 0.1, z: 0 })!.y).toBeCloseTo(up, 1);
    expect(col.groundAt({ x: -150, y: 4.1, z: 0 })!.y).toBeCloseTo(4, 1);
    expect(col.groundAt({ x: -550, y: 4, z: -400 })).toMatchObject({ surface: 'grass' });
    expect(R.surfaceKind(-550, -400)).toBe('grass');
    expect(R.isOnRoad(-550, 0)).toBe(true); expect(R.isOnRoad(-550, -100)).toBe(false);
  });
  it('honours maxStep strictly and yields to exclusive volumes', () => {
    const rand = (i: number) => ((i * 7919) % 1100) - 550;
    for (let i = 0; i < 400; i++) for (const ms of [0, 0.3, 3000]) {
      const p = { x: rand(i), y: 3.9 + (i % 5) * 0.1, z: (i % 40) - 20 }, g = col.groundAt(p, ms);
      if (g) expect(g.y).toBeLessThanOrEqual(p.y + ms);
    }
    expect(col.groundAt({ x: 5000, y: 4, z: 0 }, 3000)).toBeNull();
    expect(col.exclusiveAt({ x: 450, y: R.levelsAt(450, 0).at(-1)!, z: 0 })).toBe(true);
    const w = new WorldShared(); registerRoads(w, R);
    const mine = [...w.colliders][0];
    expect(mine.groundAt!({ x: 380, y: 4, z: 0 }, 1)).toBeTruthy();
    w.colliders.add({ id: 'stairs', exclusiveAt: (p: { x: number }) => p.x > 370 } as typeof mine);
    expect(mine.groundAt!({ x: 380, y: 4, z: 0 }, 1)).toBeNull();
    expect(R.deckHeightOn('w301:0', -150, 0)).toBeGreaterThan(10);
  });
  it('eases kerbs', () => {
    let prev = 4, max = 4;
    for (let z = 0; z < 20; z += 0.05) { const y = col.groundAt({ x: 380, y: prev, z })!.y; expect(Math.abs(y - prev)).toBeLessThan(0.03); prev = y; max = Math.max(max, y); }
    expect(max).toBeCloseTo(4.15, 2);
    expect(prev).toBeCloseTo(4, 2);
  });
  it('walls parapets, trenches and seawalls', () => {
    const e = R.edgesByWay('w301')[0], f = R.pointOnEdge(e.id, 60), hw = R.field.reach(e, 1);
    expect(col.wallAt({ x: f.x + hw - 0.2, y: f.y, z: f.z }, 0.9)?.kind).toBe('parapet');
    expect(col.wallAt({ x: f.x + hw, y: 4, z: f.z + 30 }, 0.9)).toBeNull();
    expect(col.wallAt({ x: f.x + hw + 0.3, y: f.y, z: f.z }, 0.3)).toBeTruthy();
    const tr = data.edges.find((q) => q.grade === 'trench')!, p = R.pointOnEdge(tr.id, tr.length - 5, R.field.reach(tr, 1));
    expect(col.wallAt(p, 0.9)?.kind).toBe('trench');
    const c2 = mk().collision, at = { x: -300, y: 4, z: 229.5 };
    expect(c2.wallAt(at, 0.9)?.kind).toBe('seawall');
    c2.setWaterAccess(true);
    expect(c2.wallAt(at, 0.9)).toBeNull();
    expect(c2.groundAt({ x: -300, y: 1.2, z: 270 })?.surface).toBe('water');
    expect(c2.waterAt({ x: -300, y: 1, z: 270 })?.y).toBe(1);
    expect(col.wallAt({ x: 0, y: R.deckHeight(0, 230)!, z: 230 }, 0.9)).toBeNull();
  });
  it('keeps a kart on a bridge and respawns on a lane', () => {
    const f = R.pointOnEdge(R.edgesByWay('w202')[0].id, 10);
    const sim = makeRoamSim(col, { pos: f, heading: f.heading + 0.4 });
    sim.forced.set(0, { throttle: 0.5 });
    sim.stepSeconds(2);
    expect(sim.karts[0].pos.y).toBeGreaterThan(4);
    const r = col.respawnNear({ x: -300, y: 1, z: 270 })!;
    expect(R.isOnRoad(r.pos.x, r.pos.z, r.pos.y)).toBe(true);
  });
  it('accepts extra colliders and wraps terrain', () => {
    const r = mk({ colliders: [{ pts: [-500, -200], r: 1, y0: 3, y1: 7, layer: 'furniture' }] });
    const w = new WorldShared();
    w.terrain = () => 4.1;
    registerRoads(w, r);
    const c = [...w.colliders][0];
    expect(c.wallAt!({ x: -499, y: 4, z: -200 }, 0.5)).toMatchObject({ kind: 'furniture' });
    expect(w.groundHeight(-500, -200)).toBeCloseTo(4, 5);
    expect(w.services.get('laneGraph').lanes.length).toBe(r.laneGraph.lanes.length);
    expect(w.services.get('laneGraph').lane(0).id).toBe(0);
    expect(w.services.get('signals')).toBe(r.signals);
    setRoads(r); expect(getRoads()).toBe(r); setRoads(undefined);
    expect(r.tiles().length).toBeGreaterThan(10);
    expect(r.strips({ minX: -600, minZ: -600, maxX: 600, maxZ: 600 }).length).toBeGreaterThan(0);
  });
  it('follows the generated footways lazily', () => {
    const r = mk();
    let seen = 0;
    for (let z = -20; z < 20; z += 0.37) {
      const h = footwayAt(r.city, 380, z);
      if (h) { seen++; expect(r.exactGroundHeight(380, z)).toBeCloseTo(h.y, 6); }
    }
    expect(seen).toBeGreaterThan(20);
    expect(r.footways!.built).toBe(0);
    r.collision.groundAt({ x: 380, y: 4.2, z: 0 });
    expect(r.footways!.built).toBeLessThan(10);
    expect(mk({ footways: false }).footways).toBeNull();
    const rect = { minX: -600, minZ: -600, maxX: 600, maxZ: 600 }, st = r.strips(rect);
    expect(st.length).toBe(plantingStrips(r.city, rect).length);
    const a = st[0], d = Math.hypot(a.inner[0] - a.outer[0], a.inner[2] - a.outer[2]);
    expect(d).toBeCloseTo(a.width, 3);
    expect(r.strips(rect, ['sidewalk']).length).toBeGreaterThan(0);
  });
  it('reads the precomputed footways, strips and colliders', () => {
    const live = mk(), built = buildFoot(live.city, [{ pts: [-500, -200], r: 1, y0: 3, y1: 7, layer: 'structures' }]);
    const foot = new FootData(ab(encodeFootData(data, built)));
    expect(foot.matches(data)).toBe(true);
    const r = mk({ baked: foot });
    let prev = 4, max = 4, n = 0, ok = 0;
    for (let z = 0; z < 20; z += 0.05) {
      const y = r.collision.groundAt({ x: 380, y: prev, z })!.y;
      expect(Math.abs(y - prev)).toBeLessThan(0.03); prev = y; max = Math.max(max, y);
      n++; if (Math.abs(r.groundHeight(380, z) - live.exactGroundHeight(380, z)) < 0.05) ok++;
      const g = r.collision.groundAt({ x: 380, y: 4.05, z }, 0);
      if (g) expect(g.y).toBeLessThanOrEqual(4.05);
    }
    expect(max).toBeCloseTo(4.15, 2); expect(ok / n).toBeGreaterThan(0.9);
    const rect = { minX: -600, minZ: -600, maxX: 600, maxZ: 600 };
    expect(r.strips(rect).length).toBeGreaterThanOrEqual(live.strips(rect).length);
    expect(r.strips(rect, ['sidewalk']).length).toBeGreaterThan(0);
    expect(r.collision.wallAt({ x: -499, y: 4, z: -200 }, 0.5)?.kind).toBe('structures');
    const arm = data.junctions.flatMap((j) => j.arms).find((a) => data.edges[a.edge][a.atA ? 'bwd' : 'fwd'].length)!;
    expect(r.laneGraph.stopLineS(arm.edge, !arm.atA)).toBeCloseTo(live.laneGraph.stopLineS(arm.edge, !arm.atA), 1);
    const bare = mk({ baked: null });
    expect(bare.footways).toBeNull(); expect(bare.strips(rect)).toEqual([]); expect(bare.laneGraph.lanes.length).toBe(r.laneGraph.lanes.length);
  });
  it('defers and sanitises extra colliders', () => {
    let calls = 0;
    const r = mk({ colliders: () => { calls++; return [{ pts: [-500, -400, -500, -100], y0: 3, y1: 7, layer: 'structures' }, { pts: [NaN, 0], y0: 0, y1: 9 }, { pts: [380, -0.5, 381, -0.5, 381, 0.5, 380, 0.5, 380, -0.5], y0: 3, y1: 7 }]; } });
    expect(r.collision.base).toBe(true);
    r.collision.groundAt({ x: 380, y: 4, z: 0 });
    expect(calls).toBe(0);
    expect(r.collision.wallAt({ x: -499.5, y: 4, z: -250 }, 0.6)?.kind).toBe('structures');
    expect(r.collision.wallAt({ x: 380, y: 4, z: -0.5 }, 0.5)).toBeNull();
    expect(calls).toBe(1);
  });
});

it('sim/ stays free of three.js, DOM and globs', () => {
  const dir = path.dirname(new URL(import.meta.url).pathname);
  for (const f of fs.readdirSync(dir)) {
    if (!f.endsWith('.ts') || f.endsWith('.test.ts')) continue;
    const s = fs.readFileSync(path.join(dir, f), 'utf8');
    expect(s).not.toMatch(/from 'three|import\.meta\.glob|document\.|window\./);
  }
});
