import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { City } from '../kit/city';
import { Clearance, type ClearanceSpec } from '../kit/clearance';
import { cumulative, headingOf, inRect, tileRect } from '../kit/geom';
import type { LayerHost, Lod } from '../kit/layer';
import { MeshBuilder, type MeshData } from '../kit/mesh';
import type { Crossing, Feature, Junction, LaneSpec, RoadData, RoadEdge, RoadNode } from '../kit/types';
import { createMaterials } from '../materials';
import { RaceClearance } from '../race/spec';
import gen from './gen';
import view from './index';
import { CHANNEL, K } from './kinds';
import { wearNoise } from './noise';
import { racingLine } from './race';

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

function city(features: Feature[] = [], dz = 0): City {
  const N = (id: number, x: number, z: number): RoadNode => ({ id, geo: 'n' + id, x, y: slopeY(x), z: z + dz, edges: [], junction: -1, boundary: false });
  const nodes = [N(0, 250, 128), N(1, 100, 128), N(2, 400, 128), N(3, 250, -20), N(4, 250, 280), N(5, 120, 400), N(6, 300, 400)];
  const edges = [road(0, nodes[1], nodes[0]), road(1, nodes[0], nodes[2]), road(2, nodes[3], nodes[0]), road(3, nodes[0], nodes[4]),
    road(4, nodes[5], nodes[6], { kind: 'service' })];
  nodes[0].junction = 0;
  const arms = edges.slice(0, 4).map((e) => {
    const atA = e.a === 0; if (atA) e.trimA = 9; else e.trimB = 9;
    const o = nodes[atA ? e.b : e.a], dx = (o.x - 250) / e.length, dz = (o.z - 128) / e.length, x = 250 + dx * 9;
    return { edge: e.id, atA, heading: headingOf(dx, dz), s: atA ? 9 : e.length - 9, x, y: slopeY(x), z: 128 + dz * 9, group: atA ? -1 : 0 };
  });
  const j: Junction = { id: 0, nodes: [0], arms, inner: [], x: 250, y: slopeY(250), z: 128 + dz, kind: 'cross', yellowBox: true, signal: 0 };
  const xc = (id: number, edge: number, s: number, kind: Crossing['kind']): Crossing => ({ id, geo: 'c' + id, at: { edge, s, dir: 0 }, kind, width: 4, signal: -1, group: -1, vehicleGroup: -1 });
  const data: RoadData = {
    version: 1, release: 'test', coverage: { minX: 0, minZ: -100, maxX: 800, maxZ: 500 }, waterY: 1, sources: [],
    terrain: { x0: 0, z0: -200, step: 1000, nx: 2, nz: 2, heights: [10, 50, 10, 50] }, land: [], shores: [], water: [], cover: [], buildings: [],
    nodes, edges, junctions: [j], signals: [], crossings: [xc(0, 0, 136, 'signal'), xc(1, 1, 80, 'zebra')], banned: [], walks: [], structures: [],
    features: [{ geo: 'b', kind: 'busStop', x: 180, z: 120, at: { edge: 0, s: 80, dir: 1, lat: 7 } }, ...features], layers: {},
  };
  return new City(data);
}

function build(c: City, tx: number, tz: number, lod: Lod = 0, clear: Partial<ClearanceSpec> = {}): MeshData {
  const rect = tileRect(tx, tz), m = new MeshBuilder();
  gen.build({
    city: c, clear: new RaceClearance(clear), lod, quality: 'medium', tx, tz, rect,
    owns: (x, z) => inRect(rect, x, z), payload: () => undefined, prop: () => false, light() {}, plant() {},
    emit() {}, mesh: (ch) => { expect(ch).toBe(CHANNEL); return m; },
  });
  return m.build();
}
const verts = (m: MeshData) => Array.from({ length: m.position.length / 3 }, (_, i) => ({ x: m.position[i * 3], y: m.position[i * 3 + 1], z: m.position[i * 3 + 2], k: m.surf[i * 2], q: m.color[i * 4 + 1] }));

describe('road wear', () => {
  const c = city();
  it('lays lane wear facing up, inside lanes and on the slope', () => {
    const m = build(c, 0, 0), vs = verts(m);
    for (const k of [K.lane, K.gutter, K.decal]) expect(vs.some((v) => v.k === k)).toBe(true);
    for (const v of vs) if (v.x < 220 && v.k !== K.scuff) {
      // decals may also lie on the footway
      const off = v.k >= K.decal && Math.abs(v.z - 128) > 5.3;
      expect(Math.abs(v.z - 128)).toBeLessThanOrEqual(off ? 12 : 5.3);
      expect(Math.abs(v.y - slopeY(v.x))).toBeLessThan(off ? 0.6 : 0.3);
    }
    const P = (i: number) => [m.position[i * 3], m.position[i * 3 + 2]];
    for (let t = 0; t < m.index.length; t += 3) {
      const [a, b, d] = [P(m.index[t]), P(m.index[t + 1]), P(m.index[t + 2])];
      expect((b[1] - a[1]) * (d[0] - a[0]) - (b[0] - a[0]) * (d[1] - a[1])).toBeGreaterThan(0);
    }
  });
  it('gathers grime before stop lines and at bus stops', () => {
    const vs = verts(build(c, 0, 0)).filter((v) => v.k === K.lane && v.x < 235);
    expect(Math.max(...vs.filter((v) => v.x > 215).map((v) => v.q))).toBeGreaterThan(0.5);
    expect(Math.max(...vs.filter((v) => Math.abs(v.x - 180) < 8 && v.z < 125).map((v) => v.q))).toBeGreaterThan(0.5);
    expect(Math.max(...vs.filter((v) => v.x < 150).map((v) => v.q))).toBe(0);
  });
  it('is deterministic, lighter at LOD1 and respects clearance', () => {
    const a = build(c, 0, 0);
    expect(build(city(), 0, 0).position).toEqual(a.position);
    expect(build(c, 0, 0, 1).index.length).toBeLessThan(a.index.length);
    expect(verts(build(c, 0, 0, 0, { zones: [{ id: 'z', source: 'track', kinds: ['cut'], ring: [140, 100, 200, 100, 200, 150, 140, 150] }] })).some((v) => v.x > 165 && v.x < 175)).toBe(false);
    expect(verts(build(c, 0, 0, 0, { replaced: ['w0'] })).some((v) => v.x < 220)).toBe(false);
  });
  it('lays scanned decals across the city, race corridors included', () => {
    const race: Partial<ClearanceSpec> = { zones: [{ id: 'r', source: 'track', kinds: ['edges'], path: [90, 128, 260, 128], halfWidth: 8 }] };
    const vs = verts(build(c, 0, 0, 0, race));
    expect(vs.some((v) => v.k === K.decal && v.x < 220)).toBe(true);
    expect(vs.some((v) => v.k === K.lane && v.x < 220)).toBe(true);
    const covered: Partial<ClearanceSpec> = { zones: [{ id: 'track:t:surface#0', source: 'track', kinds: ['edges', 'walks'], ring: [90, 110, 230, 110, 230, 146, 90, 146] }] };
    expect(verts(build(c, 0, 0, 0, covered)).some((v) => v.x < 220 && Math.abs(v.z - 128) < 6)).toBe(false);
    expect(verts(build(c, 0, 0, 1)).some((v) => v.k >= K.decal)).toBe(false);
  });
  it('lays a racing line on race tarmac and leaves covered tarmac alone', () => {
    const rows: number[] = [];
    for (let x = 110; x <= 230; x += 2) rows.push(x, slopeY(x), 128, 0, -1, 0, 8, 8, 7, x - 110);
    const on = (cover: boolean) => verts(build(c, 0, 0, 0, { race: [{ rows, cover }] } as Partial<ClearanceSpec>)).filter((v) => v.x > 120 && v.x < 220 && Math.abs(v.z - 128) < 6);
    const vs = on(false);
    expect(vs.some((v) => v.k === K.line)).toBe(true);
    expect(vs.some((v) => v.k >= K.decal && v.k !== K.line)).toBe(true);
    expect(vs.some((v) => v.k === K.lane)).toBe(false);
    expect(on(true)).toHaveLength(0);
    // a left-hand bend pulls the line to the inside
    const bend: number[] = [];
    for (let i = 0; i <= 150; i++) {
      const a = Math.max(0, Math.min(1, (i - 50) / 50)) * 1.57, s = i * 2;
      bend.push(s, 0, 0, -Math.sin(a), -Math.cos(a), 0, 8, 8, 7, s);
    }
    expect(racingLine({ rows: bend }).line[75]).toBeGreaterThan(1);
  });
  it('wears older districts harder than the new bay', () => {
    const count = (district: string) => {
      const t = city();
      for (const e of t.data.edges) e.district = district;
      return verts(build(t, 0, 0)).filter((v) => v.k >= K.decal).length;
    };
    expect(count('chinatown')).toBeGreaterThan(count('marina-bay'));
  });
  it('draws beneath the markings', () => {
    expect(wearNoise(64).length).toBe(64 * 64 * 4);
    const cm = view.material!(CHANNEL, { quality: 'low', materials: null, renderer: null, shared: createMaterials() } as unknown as LayerHost);
    expect(cm.renderOrder).toBeLessThan(1);
    expect((cm.material as THREE.ShaderMaterial).depthWrite).toBe(false);
  });
});
