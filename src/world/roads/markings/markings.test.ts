import { describe, expect, it } from 'vitest';
import { City } from '../kit/city';
import { Clearance, type ClearanceSpec } from '../kit/clearance';
import { asphaltAt } from '../kit/footway';
import { cumulative, headingOf, inRect, laneCenter, tileRect } from '../kit/geom';
import type { Lod } from '../kit/layer';
import { MeshBuilder, type MeshData } from '../kit/mesh';
import type { Crossing, Feature, Junction, LaneSpec, RoadData, RoadEdge, RoadNode } from '../kit/types';
import { buildAtlas } from './atlas';
import gen from './gen';
import { boxOf, reserveBoxes } from './junction-paint';
import { arrowFor, featureArrow, Plan } from './plan';
import { ATLAS, cellOf, CHARS, STYLE, SYMBOLS } from './styles';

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
    terrain: { x0: 0, z0: -200, step: 1000, nx: 2, nz: 2, heights: [0, 0, 0, 0] }, land: [], shores: [], water: [], cover: [], buildings: [],
    nodes, edges, junctions: [j], signals: [], crossings: [xc(0, 0, 136, 'signal'), xc(1, 1, 80, 'zebra')], banned: [], walks: [], structures: [],
    features: [{ geo: 'b', kind: 'busStop', x: 180, z: 120, at: { edge: 0, s: 80, dir: 1, lat: 7 } }, ...features], layers: {},
  };
  return new City(data);
}

function build(c: City, tx: number, tz: number, lod: Lod = 0, clear: Partial<ClearanceSpec> = {}) {
  const rect = tileRect(tx, tz), meshes = new Map<string, MeshBuilder>();
  gen.build({
    city: c, clear: new Clearance(clear), lod, quality: 'medium', tx, tz, rect,
    owns: (x, z) => inRect(rect, x, z), payload: () => undefined, prop: () => false, light() {}, plant() {}, emit() {},
    mesh: (ch = 'solid') => { if (!meshes.has(ch)) meshes.set(ch, new MeshBuilder()); return meshes.get(ch)!; },
  });
  const [ch, m] = [...meshes][0];
  return { ch, n: meshes.size, m: m.build() };
}
const verts = (m: MeshData) => Array.from({ length: m.position.length / 3 }, (_, i) => ({ x: m.position[i * 3], y: m.position[i * 3 + 1], z: m.position[i * 3 + 2], s: m.surf[i * 2] }));
const has = (m: MeshData, s: string) => verts(m).some((v) => v.s === STYLE[s]);

describe('road markings', () => {
  const c = city();
  it('paints the core set in one channel, facing up and following the slope', () => {
    const { ch, n, m } = build(c, 0, 0);
    expect(ch).toBe('markings:flat'); expect(n).toBe(1);
    for (const s of ['q', 'q6', 'b', 'c', 'stop', 'a4', 'i', 'boxSide', 'boxDiag', 'decalW', 'decalY']) expect(has(m, s), s).toBe(true);
    for (const v of verts(m)) if (v.x < 230 && Math.abs(v.z - 128) < 5) expect(Math.abs(v.y - slopeY(v.x))).toBeLessThan(0.1);
    const P = (i: number) => [m.position[i * 3], m.position[i * 3 + 2]];
    for (let t = 0; t < m.index.length; t += 3) {
      const [a, b, d] = [P(m.index[t]), P(m.index[t + 1]), P(m.index[t + 2])];
      expect((b[1] - a[1]) * (d[0] - a[0]) - (b[0] - a[0]) * (d[1] - a[1])).toBeGreaterThan(0);
    }
  });
  it('splits across tiles without duplicates and skips service roads', () => {
    const a = verts(build(c, 0, 0).m), b = verts(build(c, 1, 0).m);
    expect(a.every((v) => v.x < 256 + 8)).toBe(true);
    expect(b.every((v) => v.x > 256 - 8)).toBe(true);
    expect(build(c, 0, 1).m.index.length + build(c, 1, 1).m.index.length).toBeGreaterThan(0);
    expect([...verts(build(c, 0, 1).m), ...verts(build(c, 1, 1).m)].some((v) => v.z > 350)).toBe(false);
    expect(has(build(c, 1, 0).m, 'zebra')).toBe(true);
    expect(has(build(c, 1, 0).m, 'zzW')).toBe(true);
  });
  it('reduces detail with LOD', () => {
    const [l0, l1, l2] = ([0, 1, 2] as Lod[]).map((l) => build(c, 0, 0, l).m.index.length);
    expect(l1).toBeLessThan(l0); expect(l2).toBeLessThan(l1);
  });
  it('honours cut zones and replaced roads', () => {
    const m = build(c, 0, 0, 0, { zones: [{ id: 'z', source: 'track', kinds: ['cut'], ring: [140, 100, 200, 100, 200, 150, 140, 150] }] }).m;
    expect(verts(m).some((v) => v.x > 145 && v.x < 195 && Math.abs(v.z - 128) < 6)).toBe(false);
    expect(verts(build(c, 0, 0, 0, { replaced: ['w0'] }).m).some((v) => v.x < 220)).toBe(false);
  });
  it('refits surveyed features onto the carriageway', () => {
    const d = city([
      { geo: 'l', kind: 'laneMark', x: 170, z: 128, pts: [100, 128, 240, 128], at: { edge: 0, s: 70, dir: 1, lat: 0 }, props: { code: 'B2' } },
      { geo: 'a', kind: 'arrow', x: 150, z: 126.8, heading: -Math.PI / 2, at: { edge: 0, s: 50, dir: 1, lat: 1.2 }, props: { subtype: 'merge_left' } },
      { geo: 'off', kind: 'laneMark', x: 170, z: 90, pts: [100, 90, 240, 90], props: { code: 'F' } },
      { geo: 'off2', kind: 'arrow', x: 170, z: 90, heading: -Math.PI / 2, props: { subtype: 'left' } },
      { geo: 'y', kind: 'yellowBox', x: 250, z: 128, ring: [245, 123, 255, 123, 255, 133, 245, 133] },
    ]);
    const m = build(d, 0, 0).m;
    expect(has(m, 'b2') && has(m, 'decalW') && has(m, 'boxSide') && has(m, 'q')).toBe(true);
    // the surveyed arrow, recorded beside a lane divider, is centred in its lane
    const zs = verts(m).filter((v) => v.s === 0 && v.x > 140 && v.x < 165 && Math.abs(v.z - 128) < 6).map((v) => v.z);
    expect(zs).toHaveLength(4);
    expect((Math.min(...zs) + Math.max(...zs)) / 2).toBeCloseTo(128 - laneCenter(d.edge(0), 1, 1), 2);
    expect(verts(m).every((v) => asphaltAt(d, v.x, v.z, v.y) !== null || [[0.4, 0], [-0.4, 0], [0, 0.4], [0, -0.4]].some(([a, b]) => asphaltAt(d, v.x + a, v.z + b, v.y) !== null))).toBe(true);
  });
  it('slides a small surveyed box off the kerb without folding it', () => {
    // a 6 x 4 m box whose outer corners lie beyond the kerb
    let edge = 128; while (asphaltAt(c, 262, edge + 0.1, slopeY(262)) !== null) edge += 0.1;
    const ring = [259, edge - 2.5, 265, edge - 2.5, 265, edge + 1.5, 259, edge + 1.5];
    const d = city([{ geo: 'y', kind: 'yellowBox', x: 262, z: edge - 0.5, ring }]);
    const j = d.data.junctions[0];
    j.signal = -1;
    const pl = new Plan(d);
    reserveBoxes(pl, { minX: 250, maxX: 250, minZ: 128, maxZ: 128 });
    const q = boxOf(pl, j)!;
    expect(q).toHaveLength(4);
    const side = (i: number) => Math.hypot(q[(i + 1) % 4].x - q[i].x, q[(i + 1) % 4].z - q[i].z);
    expect(side(0)).toBeCloseTo(side(2), 3); expect(side(1)).toBeCloseTo(side(3), 3);
    expect(side(0) / side(1)).toBeCloseTo(1.5, 3);
    expect(side(0)).toBeGreaterThan(5);
    for (const p of q) expect(asphaltAt(d, p.x, p.z, p.y)).not.toBeNull();
    expect(has(build(d, 1, 0).m, 'boxSmall')).toBe(true);
  });
  it('holds a give-way line behind a small box across the side street', () => {
    const at = (features: Feature[]) => {
      const d = city(features), j = d.data.junctions[0];
      j.signal = -1; d.edge(2).kind = 'minor';
      const pl = new Plan(d);
      reserveBoxes(pl, { minX: 250, maxX: 250, minZ: 128, maxZ: 128 });
      return { g: pl.edge(2)!, q: boxOf(pl, j) };
    };
    const bare = at([]).g, z = bare.t.pt(bare.app[0].stop!, 0).z;
    const { g, q } = at([{ geo: 'y', kind: 'yellowBox', x: 250, z: z - 2, ring: [247, z - 5, 253, z - 5, 253, z + 1, 247, z + 1] }]);
    expect(g.app[0].control).toBe('giveway');
    expect(g.t.pt(g.app[0].stop!, 0).z).toBeLessThan(z - 5.9);
    expect(q!.map((p) => [p.x, p.z])).toEqual([[247, z - 5], [253, z - 5], [253, z + 1], [247, z + 1]]);
  });
  it('maps turns to arrows and fills every atlas cell', () => {
    expect(arrowFor(['right', 'through'])).toBe('through+right');
    expect(arrowFor(['uturn'])).toBe('uturn');
    expect(featureArrow({ geo: '', kind: 'arrow', x: 0, z: 0, props: { code: 'B' } })).toBe('left+through');
    const px = buildAtlas();
    for (const g of [...SYMBOLS, ...CHARS]) {
      const q = cellOf(g)!; let sum = 0;
      for (let y = q.y; y < q.y + q.h; y++) for (let x = q.x; x < q.x + q.w; x++) sum += px[y * ATLAS + x];
      expect(sum, g).toBeGreaterThan(1000);
    }
  });
});
