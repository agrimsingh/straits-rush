import { describe, expect, it } from 'vitest';
import { City } from '../kit/city';
import { Clearance, type ClearZone } from '../kit/clearance';
import { asphaltAt, stopLineS, surfaceY, verge } from '../kit/footway';
import { cumulative, tileRect } from '../kit/geom';
import type { Lod } from '../kit/layer';
import { MeshBuilder, type MeshData } from '../kit/mesh';
import type { RoadData, RoadEdge, RoadNode } from '../kit/types';
import { area, decompose, subtract, widen } from './clip';
import { footwayAt, model, strips } from './footway';
import layer from './gen';

type Spec = { a: number; b: number; via?: [number, number][] } & Partial<RoadEdge>;

function synth(nodes: [number, number][], specs: Spec[], H: (x: number, z: number) => number = () => 4, extra: Partial<RoadData> = {}) {
  const step = 8, n = 81, heights: number[] = [];
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) heights.push(H(-64 + i * step, -64 + j * step));
  const N: RoadNode[] = nodes.map(([x, z], id) => ({ id, geo: 'n' + id, x, y: H(x, z), z, edges: [], junction: -1, boundary: false }));
  const E = specs.map(({ via, ...s }, id) => {
    const line: [number, number][] = [nodes[s.a], ...(via ?? []), nodes[s.b]], pts: number[] = [];
    line.forEach((p, k) => {
      if (k) { const q = line[k - 1], m = Math.ceil(Math.hypot(p[0] - q[0], p[1] - q[1]) / 8); for (let i = 1; i < m; i++) { const x = q[0] + ((p[0] - q[0]) * i) / m, z = q[1] + ((p[1] - q[1]) * i) / m; pts.push(x, H(x, z), z); } }
      pts.push(p[0], H(p[0], p[1]), p[1]);
    });
    const cum = cumulative(pts);
    N[s.a].edges.push(id); N[s.b].edges.push(id);
    const lane = { turns: ['through' as const], bus: 'none' as const };
    return { id, geo: ['w' + id + ':0'], ways: ['w' + id], kind: 'primary', cls: 'primary', link: false, name: 'Test Road', ref: null, pts, cum, length: cum.at(-1)!, width: 12, laneWidth: 3, split: 0, oneway: false,
      fwd: [lane, lane], bwd: [lane, lane], speed: 50, grade: 'ground', layer: 0, trimA: 0, trimB: 0, walkL: 2.5, walkR: 2.5, twin: -1, median: 0, surface: 'asphalt',
      restricted: false, inBuilding: false, roundabout: false, district: 'cbd', structure: -1, ...s } as RoadEdge;
  });
  const data = { version: 1, release: 't', coverage: { minX: 0, minZ: 0, maxX: 512, maxZ: 512 }, waterY: 1, sources: [], terrain: { x0: -64, z0: -64, step, nx: n, nz: n, heights },
    land: [{ ring: [-64, -64, -64, 576, 576, 576, 576, -64], holes: [] }], shores: [], water: [], cover: [], buildings: [], nodes: N, edges: E, junctions: [], signals: [], crossings: [], banned: [],
    walks: [], structures: [], features: [], layers: {}, ...extra } as RoadData;
  return new City(data);
}

const cross = (H?: (x: number, z: number) => number, extra: Partial<RoadData> = {}) => synth([[100, 100], [20, 100], [300, 100], [100, 20], [100, 200]],
  [{ a: 1, b: 0, trimB: 8 }, { a: 0, b: 2, trimA: 8 }, { a: 3, b: 0, trimB: 8, name: 'Cross Road' }, { a: 0, b: 4, trimA: 8, name: 'Cross Road' }], H, extra);

function build(city: City, tx: number, tz: number, lod: Lod = 0, zones: ClearZone[] = []): MeshData {
  const rect = tileRect(tx, tz), m = new MeshBuilder();
  layer.build({ city, clear: new Clearance({ zones }), lod, quality: 'medium', tx, tz, rect, payload: () => undefined, owns: (x, z) => x >= rect.minX && x < rect.maxX && z >= rect.minZ && z < rect.maxZ,
    mesh: () => m, prop: () => false, light: () => {}, plant: () => {}, emit: () => {} });
  return m.build();
}

/** Heights of all up-facing triangles over (x, z). */
function cover(ms: MeshData[], x: number, z: number): number[] {
  const out: number[] = [];
  for (const m of ms) for (let t = 0; t < m.index.length; t += 3) {
    const [a, b, c] = [m.index[t] * 3, m.index[t + 1] * 3, m.index[t + 2] * 3], P = m.position;
    if (m.normal[a + 1] < 0.9) continue;
    const d = (P[b] - P[a]) * (P[c + 2] - P[a + 2]) - (P[c] - P[a]) * (P[b + 2] - P[a + 2]);
    if (Math.abs(d) < 1e-8) continue;
    const u = ((x - P[a]) * (P[c + 2] - P[a + 2]) - (P[c] - P[a]) * (z - P[a + 2])) / d, v = ((P[b] - P[a]) * (z - P[a + 2]) - (x - P[a]) * (P[b + 2] - P[a + 2])) / d;
    if (u >= 0 && v >= 0 && u + v <= 1) out.push(P[a + 1] + (P[b + 1] - P[a + 1]) * u + (P[c + 1] - P[a + 1]) * v);
  }
  return out;
}

describe('surface clipping', () => {
  it('subtracts and decomposes exactly', () => {
    const o: number[][] = [];
    subtract(widen([0, 0, 10, 0, 10, 10, 0, 10]), widen([3, 3, 6, 3, 6, 6, 3, 6]), o);
    expect(o.reduce((s, r) => s + area(r), 0)).toBeCloseTo(91);
    const parts = decompose([0, 0, 10, 0, 10, 4, 4, 4, 4, 10, 0, 10]);
    expect(parts.reduce((s, r) => s + area(r, 2), 0)).toBeCloseTo(64);
  });
});

describe('road surface', () => {
  it('fills a crossroads once, with rounded returns and raised footways', () => {
    const c = cross(), m = [build(c, 0, 0), build(c, 1, 0)];
    for (let x = 30.13; x < 290; x += 3.7) for (const z of [96.31, 100.77, 104.9]) {
      const h = cover(m, x, z);
      expect(h.length).toBeGreaterThanOrEqual(1);
      expect(h.filter((y) => Math.abs(y - 4) < 1e-4).length).toBe(1);
    }
    // inside the kerb return
    expect(footwayAt(c, 107, 107)?.kind).toBe('road');
    expect(surfaceY(c, 160, 100)).toBeCloseTo(4);
    const v = verge(c, c.edge(1), 80, 1);
    expect(v.kerb).toBeCloseTo(6);
    expect(v.outer).toBeGreaterThan(9);
    expect(v.top).toBeCloseTo(4.15);
    expect(surfaceY(c, 160, 60)).toBe(4);
    expect(build(c, 0, 0, 1).index.length).toBeLessThan(m[0].index.length);
    expect(build(c, 0, 0, 2).index.length).toBeGreaterThan(0);
  });

  it('drops kerbs at crossings and places the stop line before them', () => {
    const c = cross(undefined, { crossings: [{ id: 0, geo: 'x', at: { edge: 1, s: 20, dir: 0 }, kind: 'signal', width: 4, signal: -1, group: -1, vehicleGroup: -1 }] });
    expect(surfaceY(c, 120, 106.05)).toBeLessThan(4.03);
    expect(surfaceY(c, 130, 106.5)).toBeCloseTo(4.15);
    expect(stopLineS(c, c.edge(1), false)).toBeCloseTo(23.5);
  });

  it('follows a slope without gaps', () => {
    const H = (x: number, z: number) => 4 + x * 0.04 + z * 0.02, c = cross(H), m = [build(c, 0, 0)];
    for (let x = 40.3; x < 240; x += 2.9) expect(cover(m, x, 101.3).length).toBeGreaterThan(0);
    for (const x of [40.3, 100.3, 150.2]) {
      expect(cover(m, x, 101.3)[0]).toBeCloseTo(H(x, 100), 1);
      expect(surfaceY(c, x, 101.3)).toBeCloseTo(H(x, 100), 1);
    }
    expect(Math.abs(surfaceY(c, 150, 92.5) - (H(150, 94) + 0.15))).toBeLessThan(0.25);
  });

  it('honours edges and cut clearance', () => {
    const c = cross();
    const cut: ClearZone = { id: 'a', source: 'transit', kinds: ['cut'], ring: [150, 92, 153, 92, 153, 97, 150, 97] };
    const flat: ClearZone = { id: 'b', source: 'track', kinds: ['edges', 'props'], path: [170, 100, 220, 100], halfWidth: 14, maxY: 10 };
    const m = [build(c, 0, 0, 0, [cut, flat])];
    expect(cover(m, 151.4, 93.1)).toHaveLength(0);
    expect(cover(m, 151.4, 96.1)).toHaveLength(0);
    expect(cover(m, 195.3, 92.6)).toEqual([4]);
  });

  it('builds medians between twins and stops at buildings', () => {
    const c = synth([[20, 100], [230, 100], [230, 116], [20, 116]], [{ a: 0, b: 1, oneway: true, twin: 1, median: 4, walkR: 0 }, { a: 2, b: 3, oneway: true, twin: 0, median: 4, walkR: 0 }], undefined,
      { buildings: [{ geo: 'b', ring: [60, 60, 60, 89, 180, 89, 180, 60], holes: [], height: 30, minHeight: 0, name: null, type: 'office', construction: false }] });
    expect(footwayAt(c, 120, 108)?.kind).toBe('median');
    const med = strips(c, tileRect(0, 0)).filter((s) => s.kind === 'median');
    expect(med).toHaveLength(1);
    const v = verge(c, c.edge(0), 100, 1);
    expect(v.outer).toBeGreaterThan(10.7);
    expect(v.outer).toBeLessThan(11.3);
  });

  it('tapers width changes', () => {
    const c = synth([[20, 100], [120, 100], [220, 100]], [{ a: 0, b: 1, width: 8 }, { a: 1, b: 2, width: 12 }]);
    const mod = model(c);
    expect(mod.net.halfWidth(c.edge(0), 100)).toBeCloseTo(mod.net.halfWidth(c.edge(1), 0));
    expect(mod.net.halfWidth(c.edge(0), 80)).toBeGreaterThan(4);
  });
  it('subtracts a clip that shares an edge with the subject', () => {
    const r = widen([75.74989535786041, -339.8127084230939, 66.405, -330.155, 67.45, -333.24, 74.59574248426281, -340.1227551162826]);
    const c = widen([67.61502453231998, -333.7271776863226, 68.57751226615999, -336.5685888431613, 76.69625268616893, -333.8184806619914, 75.71778201457171, -330.9824834986555]);
    const out: number[][] = [];
    subtract(r, c, out);
    expect(out.reduce((a, q) => a + area(q), 0)).toBeLessThan(area(r) - 3);
  });
  it('finds asphalt on a deck and on the road beneath it separately', () => {
    const c = synth([[20, 100], [300, 100], [150, 20], [150, 200]], [{ a: 0, b: 1 }, { a: 2, b: 3, grade: 'elevated', layer: 1 }]);
    const d = c.edge(1);
    for (let i = 1; i < d.pts.length; i += 3) d.pts[i] = 12;
    expect(asphaltAt(c, 150, 100, 12)).toBeCloseTo(12);
    expect(asphaltAt(c, 150, 100, 4)).toBeCloseTo(4);
    expect(asphaltAt(c, 150, 60, 12)).toBeCloseTo(12);
    expect(asphaltAt(c, 150, 60, 4)).toBeNull();
  });
});
