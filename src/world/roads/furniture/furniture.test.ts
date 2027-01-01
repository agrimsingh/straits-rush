import { describe, expect, it } from 'vitest';
import { City } from '../kit/city';
import { Clearance, type ClearanceSpec } from '../kit/clearance';
import { cumulative, headingOf, inRect, laneCenter, tileRect } from '../kit/geom';
import type { LightEmitter, Lod, Planting, PropInstance, Quality, RoadObject } from '../kit/layer';
import { MeshBuilder, type MeshData } from '../kit/mesh';
import type { Crossing, Feature, Junction, LaneSpec, RoadData, RoadEdge, RoadNode } from '../kit/types';
import { asphaltAt } from '../kit/footway';
import { Roads } from '../sim/api';
import collide from './collide';
import { HERO_OWNED, inDensity } from './density';
import { LOOKS, modelFor, railFor, routeDist, type Style } from './districts';
import { assembleNear, chunkLevel, selectCasters, selectChunks, STRIDE, type KitTile } from './kit-chunks';
import { CITY_MODELS, cityMesh } from './kit-city';
import { glowPools, LampCrowd, litSet } from './lights';
import { budgetLights } from '../runtime/lights';
import { kitMesh } from './kit-models';
import { railMesh } from './kit-rails';
import gen from './gen';
import { joinPanels } from './lines';
import { footOnAsphalt, offAsphalt, onAsphalt, segmentOnRoad, spansOnAsphalt } from './asphalt';
import { packObstacles, unpackObstacles } from './obstacles';
import { outsideCorridor } from './outside';
import { buildPlan, planOf } from './plan';
import { isKit, isLamp, KIT_SIZES, LAMPS, SIZES, type ItemKind, type KitKind, type ShelterStyle } from './specs';
import { buildShelter } from './stops';

const slopeY = (x: number) => 10 + x * 0.04;
const lane = (turns: LaneSpec['turns'] = ['through'], bus: LaneSpec['bus'] = 'none'): LaneSpec => ({ turns, bus });

function road(id: number, a: RoadNode, b: RoadNode, o: Partial<RoadEdge> = {}): RoadEdge {
  const pts: number[] = [];
  for (let i = 0; i <= 20; i++) { const x = a.x + ((b.x - a.x) * i) / 20, z = a.z + ((b.z - a.z) * i) / 20; pts.push(x, slopeY(x), z); }
  const cum = cumulative(pts), fwd = o.fwd ?? [lane(['left', 'through'], 'full'), lane(), lane(['right'])], bwd = o.bwd ?? [];
  const width = (fwd.length + bwd.length) * 3.4 + 0.6;
  a.edges.push(id); b.edges.push(id);
  return {
    id, geo: [`w${id}:0`], ways: [`w${id}`], a: a.id, b: b.id, kind: 'primary', cls: 'primary', link: false, name: 'Test Road ' + id, ref: null,
    pts, cum, length: cum[20], width, laneWidth: 3.4, split: -width / 2 + 0.3 + bwd.length * 3.4, oneway: !bwd.length, fwd, bwd, speed: 50,
    grade: 'ground', layer: 0, trimA: 0, trimB: 0, walkL: 2, walkR: 2, twin: -1, median: 0, surface: 'asphalt', restricted: false,
    inBuilding: false, roundabout: false, district: 'cbd', structure: -1, ...o,
  };
}

function city(features: Feature[] = []): City {
  const N = (id: number, x: number, z: number): RoadNode => ({ id, geo: 'n' + id, x, y: slopeY(x), z, edges: [], junction: -1, boundary: false });
  const nodes = [N(0, 250, 128), N(1, 100, 128), N(2, 400, 128), N(3, 250, -20), N(4, 250, 280), N(5, 120, 400), N(6, 300, 400)];
  const edges = [road(0, nodes[1], nodes[0]), road(1, nodes[0], nodes[2]), road(2, nodes[3], nodes[0]), road(3, nodes[0], nodes[4]),
    road(4, nodes[5], nodes[6], { kind: 'service' })];
  nodes[0].junction = 0;
  const arms = edges.slice(0, 4).map((e) => {
    const atA = e.a === 0; if (atA) e.trimA = 9; else e.trimB = 9;
    const o = nodes[atA ? e.b : e.a], dx = (o.x - 250) / e.length, dz = (o.z - 128) / e.length, x = 250 + dx * 9;
    return { edge: e.id, atA, heading: headingOf(dx, dz), s: atA ? 9 : e.length - 9, x, y: slopeY(x), z: 128 + dz * 9, group: atA ? -1 : 0 };
  });
  const j: Junction = { id: 0, nodes: [0], arms, inner: [], x: 250, y: slopeY(250), z: 128, kind: 'cross', yellowBox: true, signal: 0 };
  const xc = (id: number, edge: number, s: number, kind: Crossing['kind']): Crossing => ({ id, geo: 'c' + id, at: { edge, s, dir: 0 }, kind, width: 4, signal: -1, group: -1, vehicleGroup: -1 });
  const data: RoadData = {
    version: 1, release: 'test', coverage: { minX: 0, minZ: -100, maxX: 800, maxZ: 500 }, waterY: 1, sources: [],
    terrain: { x0: 0, z0: -200, step: 1000, nx: 2, nz: 2, heights: [10, 50, 10, 50] }, land: [], shores: [], water: [], cover: [{ geo: 'w8', kind: 'construction', name: null, surface: null, ring: [300, 40, 380, 40, 380, 110, 300, 110], holes: [] }], buildings: [{ geo: 'w9', ring: [260, 160, 320, 160, 320, 260, 260, 260], holes: [], height: 20, minHeight: 0, name: null, type: 'yes', construction: false }],
    nodes, edges, junctions: [j], signals: [], crossings: [xc(0, 0, 136, 'signal'), xc(1, 1, 80, 'zebra')], banned: [], walks: [], structures: [],
    features: [{ geo: 'b', kind: 'busStop', name: 'Test Stop', x: 170, z: 124, at: { edge: 0, s: 70, dir: 1, lat: 4 }, props: { ref: '01234', shelter: true, services: ['10', '36'] } }, ...features], layers: {},
  };
  return new City(data);
}

const DEFS = new Map(gen.props!.map((p) => [p.id, p]));
const mesh = (f: (m: MeshBuilder) => unknown) => { const m = new MeshBuilder(); f(m); return m.build(); };
const tris = (m: MeshData) => m.index.length / 3;

function build(c: City, tx: number, tz: number, lod: Lod = 0, clear: Partial<ClearanceSpec> = {}, quality: Quality = 'medium') {
  const rect = tileRect(tx, tz), meshes = new Map<string, MeshBuilder>(), props: PropInstance[] = [], lights: LightEmitter[] = [], plants: Planting[] = [], emitted: unknown[] = [], objects: RoadObject[] = [];
  const cl = new Clearance(clear);
  gen.build({
    city: c, clear: cl, lod, quality, tx, tz, rect, note: (o) => objects.push(o),
    owns: (x, z) => inRect(rect, x, z), payload: () => undefined,
    prop: (p) => {
      const d = DEFS.get(p.prop);
      if (!d) throw new Error('unknown prop ' + p.prop);
      if (lod > (d.maxLod ?? 1) || cl.blocked('props', p.x, p.z, d.radius, p.y, p.y + d.height)) return false;
      props.push(p); return true;
    },
    light: (l) => lights.push(l), plant: (p) => plants.push(p), emit: (d) => emitted.push(d),
    mesh: (ch = 'solid') => { if (!meshes.has(ch)) meshes.set(ch, new MeshBuilder()); return meshes.get(ch)!; },
  });
  return { meshes: new Map([...meshes].map(([k, m]) => [k, m.build()])), props, lights, plants, emitted, objects };
}

function assertLines(lines: { k: string; pts: number[] }[], k: string) {
  const l = lines.filter((q) => q.k.startsWith(k));
  expect(l.length, k).toBeGreaterThan(0);
  for (const q of l) expect(q.pts.every(Number.isFinite)).toBe(true);
}

describe('furniture', () => {
  const c = city();
  const plan = planOf(c);

  it('places deterministically and clear of roads, crossings and buildings', () => {
    expect(buildPlan(city()).items).toEqual(plan.items);
    expect(plan.items.some((i) => i.k === 'shelter')).toBe(true);
    expect(plan.items.filter((i) => isLamp(i.k)).length).toBeGreaterThan(8);
    for (const i of plan.items) {
      expect(c.roadAt(i.x, i.z, 0.2)).toBeNull();
      expect(c.buildingAt(i.x, i.z)).toBeNull();
      if (!/bollard|busPole|chevron/.test(i.k)) expect(plan.space.keepOut.hits(i.x, i.z, 0, i.y), i.k).toBe(false);
    }
  });

  it('keeps bay promenade lamps back from every shore at a corner', () => {
    // The first station lies 2 m before the corner, so its inland offset lands beside the next edge.
    const bay = new City({ ...c.data, shores: [{ id: 0, pts: [600, 300, 612, 300, 612, 220], kind: 'promenade', water: 'reservoir' }] });
    const lamps = planOf(bay).items.filter((i) => i.k === 'promenade' && i.shore);
    expect(lamps.length).toBeGreaterThan(1);
    for (const l of lamps) expect(bay.shoreDist(l.x, l.z)).toBeGreaterThan(3.5);
  });

  it('keeps every model inside the triangle budget', () => {
    for (const d of DEFS.values()) {
      const a = mesh((m) => d.build(m, 0)), b = mesh((m) => (d.maxLod ?? 1) > 0 && d.build(m, 1));
      expect(tris(a), d.id).toBeGreaterThan(0);
      expect(tris(a), d.id).toBeLessThanOrEqual(1500);
      expect(tris(b), d.id).toBeLessThanOrEqual(300);
      expect(a.position.every(Number.isFinite) && a.normal.every(Number.isFinite), d.id).toBe(true);
    }
    for (const style of ['modern', 'tshape', 'pitched', 'timber'] as ShelterStyle[]) for (const len of [9, 21]) {
      const m = new MeshBuilder(), t = new MeshBuilder();
      buildShelter(m, m, t, { k: 'shelter', x: 0, y: 0, z: 0, h: 0, seed: 3, len, depth: 3, style, sign: 0 }, 0, false);
      expect(m.triCount + t.triCount, `${style} ${len}`).toBeLessThanOrEqual(1500);
      expect(tris(mesh((q) => buildShelter(q, q, null, { k: 'shelter', x: 0, y: 0, z: 0, h: 0, seed: 3, len, depth: 3, style }, 1, false)))).toBeLessThanOrEqual(300);
    }
  });

  it('lights lamps and clears vegetation at shelters', () => {
    const r = build(c, 0, 0);
    const lamps = plan.items.filter((p) => isLamp(p.k) && inRect(tileRect(0, 0), p.x, p.z)), lit = litSet(plan.items);
    expect(lamps.length).toBeGreaterThan(0);
    expect(r.lights.length).toBe(lamps.filter((l) => lit.has(l)).length + 1);
    expect(r.emitted.length).toBe(1);
    expect(r.plants[0].clearances!.filter((q) => q.affects === 'all').length).toBe(1);
    for (const p of lamps) expect(Math.abs(p.y - slopeY(p.x))).toBeLessThan(0.3);
    expect(build(c, 0, 0, 1).props.some((p) => isLamp(p.prop.slice(5)))).toBe(true);
    for (const [k, m] of r.meshes) { expect(['solid', 'solid:near', 'solid:flat', 'furniture']).toContain(k); expect(m.position.every(Number.isFinite)).toBe(true); }
  });

  it('honours clearance', () => {
    const r = build(c, 0, 0, 0, { zones: [{ id: 'all', source: 'track', kinds: ['props'], ring: [-10, -10, 600, -10, 600, 600, -10, 600] }] });
    expect(r.props.length + r.lights.length + r.emitted.length).toBe(0);
    for (const m of r.meshes.values()) expect(tris(m)).toBe(0);
  });

  it('stands lamps again outside a race corridor', () => {
    const cl = new Clearance({ zones: [{ id: 'r', source: 'track', kinds: ['props'], path: [260, 128, 390, 128], halfWidth: 12, maxY: 40 }] });
    const list = outsideCorridor(cl, plan).items;
    expect(list.length).toBeGreaterThan(0);
    for (const i of list) expect(cl.blocked('props', i.x, i.z, 0.6, i.y, i.y + 10)).toBe(false);
  });

  it('packs the obstacles pedestrians avoid', () => {
    const all = { minX: -1000, minZ: -1000, maxX: 2000, maxZ: 2000 };
    const got = unpackObstacles(structuredClone(packObstacles(plan))).query(all);
    const shelter = plan.items.find((i) => i.k === 'shelter')!, s = got.find((i) => i.k === 'shelter')!;
    expect(s).toEqual({ k: 'shelter', x: shelter.x, y: shelter.y, z: shelter.z, h: shelter.h, len: shelter.len, depth: shelter.depth, style: shelter.style, services: 2 });
    expect(got.filter((i) => isLamp(i.k)).length).toBe(plan.items.filter((i) => isLamp(i.k) && !i.fixed).length);
    expect(got.some((i) => i.k === 'bollard')).toBe(false);
  });

  it('moves shelters and small props outside a race corridor and drops pedestrian railings', () => {
    const spec: Partial<ClearanceSpec> = { zones: [
      { id: 'r', source: 'track', kinds: ['props'], path: [90, 128, 410, 128], halfWidth: 12, maxY: 40 },
      { id: 's', source: 'track', kinds: ['props'], path: [250, -30, 250, 290], halfWidth: 10, maxY: 40 },
    ] };
    const cl = new Clearance(spec), m = outsideCorridor(cl, plan);
    const shelter = m.items.find((i) => i.k === 'shelter');
    expect(shelter).toBeDefined();
    expect(m.items.some((i) => !isLamp(i.k) && i.k !== 'shelter')).toBe(true);
    expect(plan.lines.some((l) => l.k === 'rail' || l.k === 'railDark')).toBe(true);
    expect(m.lines.some((l) => l.k === 'rail' || l.k === 'railDark')).toBe(false);
    expect(m.beside!(150, 16, 143, 4)).toBe(true);
    expect(m.beside!(150, 16, 150, 4)).toBe(false);
    for (const i of m.items) {
      expect(cl.blocked('props', i.x, i.z, 0.3, i.y, i.y + 1), i.k).toBe(false);
      expect(c.roadAt(i.x, i.z, 0), i.k).toBeNull();
      expect(c.buildingAt(i.x, i.z), i.k).toBeNull();
    }
    for (const l of m.lines) for (let i = 0; i < l.pts.length; i += 3) expect(cl.blocked('props', l.pts[i], l.pts[i + 2], 0, l.pts[i + 1], l.pts[i + 1] + 1)).toBe(false);
    expect(outsideCorridor(new Clearance(spec), plan).items).toEqual(m.items);
    expect(build(c, 0, 0, 0, spec).plants[0].clearances!.filter((q) => q.affects === 'all').length).toBeGreaterThan(0);
  });

  it('steps furniture off the generated carriageway', () => {
    const stray = { k: 'ltaSingle' as const, x: 200, y: slopeY(200), z: 124, h: Math.PI, seed: 1 };
    expect(onAsphalt(c, stray.x, stray.z, stray.y)).toBe(true);
    const moved = offAsphalt(plan, stray)!;
    expect(moved.z).toBeLessThan(stray.z);
    expect(footOnAsphalt(c, moved)).toBe(false);
    const bad = spansOnAsphalt(plan, { k: 'rail', seed: 0, pts: [150, 16, 120, 160, 16.4, 120, 170, 16.8, 120, 175, 17, 128] });
    expect([0, 3, 6].map(bad)).toEqual([false, false, true]);
  });

  it('keeps every railing segment off the carriageway and away from lane centres', () => {
    const d = city([
      // recorded down the middle of a lane, then along the kerb
      { geo: 'rl-1', kind: 'guardRail', x: 300, z: 128, at: { edge: 1, s: 50, dir: 1, lat: 0 }, pts: [280, 128, 320, 128, 325, 121, 380, 121] },
      // continues onto a deck that starts at ground level
      { geo: 'rl-2', kind: 'guardRail', x: 420, z: 128, at: { edge: 1, s: 150, dir: 1, lat: 0 }, pts: [385, 122, 400, 127, 440, 127] },
    ]).data;
    const end = d.nodes[2], far: RoadNode = { id: 7, geo: 'n7', x: 500, y: slopeY(500), z: 128, edges: [], junction: -1, boundary: false };
    d.nodes.push(far);
    d.edges.push(road(5, end, far, { grade: 'elevated', layer: 1 }));
    const w = new City(d), p = planOf(w), R = new Roads(w);
    expect(p.lines.some((l) => l.geo === 'rl-1')).toBe(true);
    expect(p.space.onRoad(410, 128)).toBe(true);
    let kept = 0;
    for (const l of p.lines) {
      const bad = spansOnAsphalt(p, l), q = l.pts;
      for (let i = 0; i + 5 < q.length; i += 3) {
        if (bad(i)) continue;
        kept++;
        for (let t = 0; t <= 1; t += 0.1) {
          const x = q[i] + (q[i + 3] - q[i]) * t, y = q[i + 1] + (q[i + 4] - q[i + 1]) * t, z = q[i + 2] + (q[i + 5] - q[i + 2]) * t;
          expect(asphaltAt(w, x, z, y)).toBeNull();
          expect(['road', 'junction']).not.toContain(R.surfaceAt(x, z, y)?.kind);
          expect(w.roadAt(x, z, 0, y)).toBeNull();
        }
      }
    }
    expect(kept).toBeGreaterThan(0);
    // a segment laid along a lane centre is rejected, on the ground and on the low deck
    const e = w.edge(1), z = 128 - laneCenter(e, 1, 0);
    expect(segmentOnRoad(p.space, 300, slopeY(300), z, 310, slopeY(310), z, 0.1)).toBe(true);
    expect(segmentOnRoad(p.space, 410, slopeY(410), z, 420, slopeY(420), z, 0.1)).toBe(true);
    expect(p.space.nearLane(300, z + 0.8, slopeY(300), 1)).toBe(true);
    // nothing is drawn for a line that crosses the lanes
    const crossing = { k: 'rail' as const, seed: 0, pts: [300, slopeY(300), 110, 300, slopeY(300), 146] };
    expect(spansOnAsphalt(p, crossing)(0)).toBe(true);
  });

  it('keeps colliders clear of the carriageway', () => {
    const d = city().data;
    Object.assign(d.edges[1], { kind: 'motorway', speed: 80 });
    const w = new City(d), R = new Roads(w);
    const k = collide(w);
    expect(k.length).toBeGreaterThan(0);
    for (const q of k) for (let i = 0; i + 3 < q.pts.length; i += 2) for (let t = 0; t <= 1; t += 0.25) {
      const x = q.pts[i] + (q.pts[i + 2] - q.pts[i]) * t, z = q.pts[i + 1] + (q.pts[i + 3] - q.pts[i + 1]) * t;
      expect(R.isOnRoad(x, z, q.y0 + 1, 1)).toBe(false);
      expect(R.laneGraph.nearest(x, z, { maxDist: 1.5, connectors: true })).toBeNull();
    }
  });

  it('dresses only the Fullerton stretch with the kit and leaves hero objects out', () => {
    expect(plan.items.some((i) => isKit(i.k))).toBe(false);
    for (const k of Object.keys(KIT_SIZES) as KitKind[]) {
      const g = kitMesh(k);
      expect(tris(g), k).toBeGreaterThan(0);
      // a parking box and a recycling row hold several objects
      expect(tris(g), k).toBeLessThanOrEqual(k === 'kBikes' ? 5000 : 2500);
      const far = tris(kitMesh(k, true));
      expect(far, k).toBeGreaterThan(0);
      expect(far, k).toBeLessThanOrEqual(k === 'kBikes' || k === 'kRecycle' ? 1200 : 600);
      expect(g.position.every(Number.isFinite) && g.normal.every(Number.isFinite), k).toBe(true);
      expect(g.color.some((v, i) => i % 4 === 3 && v < 0.95), k + ' occlusion').toBe(true);
    }
    const d = city().data;
    const N = (id: number, x: number, z: number): RoadNode => ({ id, geo: 'n' + id, x, y: slopeY(x), z, edges: [], junction: -1, boundary: false });
    d.nodes = [N(0, 140, -380), N(1, 140, -170), N(2, 126, -170), N(3, 126, -380)];
    d.edges = [road(0, d.nodes[0], d.nodes[1], { name: 'Fullerton Road', twin: 1, median: 3.2 }), road(1, d.nodes[2], d.nodes[3], { name: 'Fullerton Road', twin: 0, median: 3.2 })];
    d.junctions = []; d.crossings = []; d.cover = []; d.buildings = [];
    d.features = [{ geo: 'b', kind: 'busStop', name: 'Stop', x: 144, z: -300, at: { edge: 0, s: 80, dir: 1, lat: 4 }, props: { ref: '03011', shelter: true } }];
    d.coverage = { minX: 0, minZ: -500, maxX: 400, maxZ: 0 };
    d.terrain = { x0: 0, z0: -600, step: 1000, nx: 2, nz: 2, heights: [10, 50, 10, 50] };
    const w = new City(d), p = planOf(w), kit = p.items.filter((i) => isKit(i.k));
    expect(kit.some((i) => i.k.startsWith('kLamp'))).toBe(true);
    expect(p.items.some((i) => HERO_OWNED.has(i.k))).toBe(false);
    assertLines(p.lines, 'kRail');
    for (const i of kit) { expect(inDensity(i.x, i.z)).toBe(true); expect(asphaltAt(w, i.x, i.z, i.y)).toBeNull(); }
    const r = build(w, 0, -1);
    const t = r.emitted[0] as KitTile, n = t.chunks.length / STRIDE, out = new Uint32Array(t.capacity);
    const pick = (x: number, z: number) => { const l = Array.from({ length: n }, (_, i) => chunkLevel(t, i, x, z)); return selectChunks(t, l, out) + (assembleNear(t, l)?.index.length ?? 0); };
    const cx = (t.chunks[0] + t.chunks[2]) / 2, cz = (t.chunks[1] + t.chunks[3]) / 2;
    expect(chunkLevel(t, 0, cx, cz)).toBe(0);
    expect(chunkLevel(t, 0, t.chunks[2] + 25, cz, 0)).toBe(0);
    expect(chunkLevel(t, 0, t.chunks[2] + 25, cz, 1)).toBe(1);
    expect(pick(cx, cz)).toBeGreaterThan(pick(t.chunks[2] + 60, cz));
    expect(pick(cx + 2000, cz)).toBe(0);
    const buf = new Uint32Array(t.shadow[1]);
    expect(selectCasters(t, new Array(n).fill(1), buf)).toBe(t.shadow[1]);
    expect(selectCasters(t, new Array(n).fill(2), buf)).toBe(0);
    const span = { L: 9.6, rise: 0, first: true, last: true, before: 0, after: 0, seed: 1, fine: true };
    for (const k of ['kRail', 'kGuard'] as const) {
      expect(tris(railMesh(k, span)) / 9.6).toBeLessThanOrEqual(400);
      expect(tris(railMesh(k, { ...span, coarse: true })) / 9.6).toBeLessThanOrEqual(100);
    }
    expect(r.lights.length).toBeGreaterThan(0);
  });

  it('gives every district a detailed model within budget', () => {
    const kinds = [...Object.keys(LAMPS), ...Object.keys(SIZES)] as ItemKind[];
    for (const st of Object.keys(LOOKS) as Style[]) for (const k of kinds) for (let i = 0; i < 6; i++) expect(CITY_MODELS, k).toContain(modelFor(k, st, i * 90, 0));
    for (const k of CITY_MODELS) {
      const a = cityMesh(k), b = cityMesh(k, 1);
      expect(tris(a), k).toBeLessThanOrEqual(k === 'bikeBox' ? 5000 : 2500);
      expect(tris(b), k).toBeGreaterThan(0);
      expect(tris(b), k).toBeLessThanOrEqual(k === 'bikeBox' || k === 'recycle' ? 1200 : 600);
      expect(a.position.every(Number.isFinite) && a.normal.every(Number.isFinite), k).toBe(true);
    }
    for (const k of Object.keys(LAMPS)) expect(tris(cityMesh(k, 2))).toBeLessThanOrEqual(100);
    const span = { L: 9.6, rise: 0.2, first: true, last: true, before: 0, after: 0, seed: 1, fine: false, lean: true };
    for (const st of Object.keys(LOOKS) as Style[]) for (const k of ['rail', 'railDark', 'beam'] as const) {
      const s = railFor(k, st)!;
      expect(tris(railMesh(s, span)) / 9.6, s).toBeLessThanOrEqual(400);
      expect(tris(railMesh(s, { ...span, coarse: true })) / 9.6, s).toBeLessThanOrEqual(100);
    }
    expect(routeDist(600, -750)).toBeLessThan(20);
    expect(routeDist(-2000, -1800)).toBe(80);
  });

  it('joins surveyed railing panels into one run', () => {
    const f = (i: number, pts: number[]): Feature => ({ geo: 'rl-' + i, kind: 'guardRail', x: pts[0], z: pts[1], pts });
    const row = [f(0, [0, 0, 3, 0]), f(1, [8, 0, 5, 0]), f(2, [10, 0, 13, 0]), f(3, [30, 0, 33, 0])];
    const j = joinPanels(row, () => 3.5);
    expect(j.length).toBe(2);
    expect(j[1].pts!.length).toBe(12);
    expect(joinPanels(row, () => 1.2).length).toBe(4);
  });

  it('gives every visible lamp an emitter', () => {
    const race: Partial<ClearanceSpec> = { zones: [{ id: 'r', source: 'track', kinds: ['props'], path: [90, 128, 410, 128], halfWidth: 12, maxY: 40 }] };
    for (const spec of [{}, race]) for (const q of ['medium', 'high'] as Quality[]) for (const lod of [0, 1] as Lod[]) {
      const r = build(c, 0, 0, lod, spec, q), heads: [number, number][] = [];
      if (lod) for (const p of r.props) { if (isLamp(p.prop.slice(5))) heads.push([p.x, p.z]); }
      else for (const o of r.objects) if (o.target === 'lamps') heads.push([o.x, o.z]);
      expect(heads.length).toBeGreaterThan(3);
      const sent = budgetLights(r.lights.filter((l) => l.lamp && !l.lamp.fixture), q, lod);
      expect(sent).toHaveLength(heads.length);
      for (const [x, z] of heads) expect(sent.some((l) => Math.hypot(l.position.x - x, l.position.z - z) < 4), `${q} lod${lod} ${x},${z}`).toBe(true);
    }
  });

  it('lights shelters near and in the middle distance', () => {
    for (const lod of [0, 1] as Lod[]) expect(build(c, 0, 0, lod).lights.filter((l) => l.lamp?.fixture).length).toBeGreaterThan(0);
  });

  it('shares output between crowded lamps and merges low posts', () => {
    const row = Array.from({ length: 10 }, (_, i) => ({ k: 'ltaSingle' as const, x: 1000 + i * 15, y: 4, z: 1000, h: 0, seed: i }));
    const alone = { k: 'ltaSingle' as const, x: 2000, y: 4, z: 1000, h: 0, seed: 1 }, next = { ...alone, x: 2030 };
    expect(litSet(row).size).toBe(10);
    const crowd = new LampCrowd([...row, alone, next]);
    expect(crowd.share(alone)).toBe(1);
    expect(crowd.share(row[5])).toBeLessThan(0.7);
    expect(crowd.share(row[0])).toBeGreaterThan(crowd.share(row[5]));
    const posts = Array.from({ length: 20 }, (_, i) => ({ k: 'glowPost' as const, x: 1000 + i * 5, y: 4, z: 1000, h: 0, seed: i }));
    const merged = [...glowPools(posts).values()];
    expect(merged.length).toBeLessThanOrEqual(3);
    expect(merged[0].radius).toBeGreaterThan(10);
    expect(merged[0].x).toBeGreaterThan(1010);
  });

  it('switches rule lamps off when surveyed lamps are dense', () => {
    const real: Feature[] = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((i) => ({ geo: 'lp-' + i, kind: 'lamp', x: 110 + i * 12, z: 121, at: { edge: 0, s: 10 + i * 12, dir: 1, lat: 7 }, props: { subtype: 'street' } }));
    const p = planOf(city(real));
    expect(p.dense.has('lamp')).toBe(true);
    const lamps = p.items.filter((i) => isLamp(i.k));
    expect(lamps.filter((i) => i.geo).length).toBeGreaterThan(3);
    // around the bay only gaps in the survey are filled
    expect(lamps.some((i) => !i.geo && i.x > 250)).toBe(true);
    expect(lamps.filter((i) => !i.geo && i.x > 110 && i.x < 180 && Math.abs(i.z - 128) < 20)).toEqual([]);
    // elsewhere surveyed coverage is left alone
    const d = city(real).data, D = 1500;
    for (const n of d.nodes) n.x += D;
    for (const e of d.edges) for (let i = 0; i < e.pts.length; i += 3) e.pts[i] += D;
    for (const f of d.features) f.x += D;
    for (const j of d.junctions) { j.x += D; for (const a of j.arms) a.x += D; }
    d.buildings = []; d.cover = [];
    const far = buildPlan(new City(d)).items.filter((i) => isLamp(i.k));
    expect(far.length).toBeGreaterThan(3);
    expect(far.every((i) => i.geo)).toBe(true);
  });

  it('fences construction sites and guards expressways', () => {
    assertLines(plan.lines, 'hoarding');
    const d = city();
    Object.assign(d.data.edges[1], { kind: 'motorway', speed: 80 });
    assertLines(buildPlan(d).lines, 'beam');
  });

  it.each(['Esplanade Bridge', 'Coleman Bridge', 'Elgin Bridge'])('leaves lamps on %s to structures', (name) => {
    const d = city().data, e = d.edges[1];
    const on = () => buildPlan(new City(d)).items.filter((i) => i.st === 0 && isLamp(i.k)).length;
    d.structures = [{ id: 0, kind: 'bridge', name: 'Other Bridge', form: null, edges: [1], walks: [], deck: null, geo: [], x: 320, z: 128, landmark: null }];
    e.structure = 0; e.grade = 'elevated';
    expect(on()).toBeGreaterThan(0);
    d.structures[0].name = name;
    expect(on()).toBe(0);
  });

  it('builds shelter and barrier colliders', () => {
    const k = collide(c);
    expect(k.length).toBeGreaterThan(0);
    for (const q of k) expect(q.y1).toBeGreaterThan(q.y0);
  });
});
