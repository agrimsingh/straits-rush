import { describe, expect, it } from 'vitest';
import { City } from '../kit/city';
import { Clearance, type ClearZone } from '../kit/clearance';
import { cumulative, inRect, tileRect } from '../kit/geom';
import type { Lod } from '../kit/layer';
import { setOccupied } from '../kit/occupied';
import { MeshBuilder, type MeshData } from '../kit/mesh';
import type { RoadData, RoadEdge, Shore } from '../kit/types';
import { addRing, decompose, trapArea, type Edge } from './clip';
import layer from './gen';
import { recessAt } from './height';
import { layoutOf } from './layout';
import { hasBay, precinct, precinctAt } from './precincts';
import { M } from './surf';
import { bed, garden, sections } from './beds';
import { poolCode, poolPieces, type Pool } from './pools';
import { DROP } from './terrain';

/** Land west of a wavy coast near x = 380, with a lake. */
function synth(height: (x: number, z: number) => number, edges: Partial<RoadEdge>[] = []) {
  const cov = { minX: 0, minZ: 0, maxX: 512, maxZ: 512 };
  const coast: number[] = [];
  for (let z = 512; z >= 0; z -= 32) coast.push(380 + Math.sin(z / 50) * 20, z);
  const lake = [100, 100, 200, 100, 200, 180, 100, 180];
  const ring = [0, 512, ...coast, 0, 0];
  const step = 16, nx = 33, heights: number[] = [];
  for (let j = 0; j < nx; j++) for (let i = 0; i < nx; i++) heights.push(height(i * step, j * step));
  const es = edges.map((e, id) => ({
    id, geo: [], ways: [], a: 0, b: 1, kind: 'primary', cls: 'primary', link: false, name: null, ref: null, width: 10, laneWidth: 3, split: 0, oneway: false,
    fwd: [], bwd: [], speed: 50, grade: 'ground', layer: 0, trimA: 0, trimB: 0, walkL: 0, walkR: 0, twin: -1, median: 0, surface: 'asphalt',
    restricted: false, inBuilding: false, roundabout: false, district: '', structure: -1, cum: cumulative(e.pts!), length: cumulative(e.pts!).at(-1), ...e,
  })) as RoadEdge[];
  const shores: Shore[] = [{ id: 0, pts: coast, kind: 'promenade', water: 'reservoir' }, { id: 1, pts: [...lake, 100, 100], kind: 'bank', water: 'lake' }];
  const data = {
    version: 1, release: 't', coverage: cov, waterY: 1, sources: [], terrain: { x0: 0, z0: 0, step, nx, nz: nx, heights },
    land: [{ ring, holes: [lake] }], shores, water: [], cover: [], buildings: [],
    nodes: [{ id: 0, geo: '', x: 0, y: 0, z: 0, edges: es.map((e) => e.id), junction: -1, boundary: false }, { id: 1, geo: '', x: 0, y: 0, z: 0, edges: es.map((e) => e.id), junction: -1, boundary: false }],
    edges: es, junctions: [], signals: [], crossings: [], banned: [], walks: [], structures: [], features: [], layers: {},
  } as unknown as RoadData;
  return new City(data);
}

function build(city: City, tx: number, tz: number, lod: Lod, zones: ClearZone[] = []) {
  const clear = new Clearance({ zones }), rect = tileRect(tx, tz), bs = new Map<string, MeshBuilder>();
  layer.init?.(city, clear);
  layer.build({
    city, clear, lod, quality: 'medium', tx, tz, rect, payload: () => undefined, owns: (x, z) => inRect(rect, x, z),
    mesh: (c = 'solid') => { let b = bs.get(c); if (!b) bs.set(c, (b = new MeshBuilder())); return b; },
    prop: () => false, light() {}, plant() {}, emit() {},
  });
  return bs.get('ground:flat')!.build();
}

function terrainTris(m: MeshData) {
  const out: number[][][] = [];
  for (let t = 0; t < m.index.length; t += 3) {
    if (m.surf[m.index[t] * 2] !== M.terrain) continue;
    out.push([0, 1, 2].map((k) => { const i = m.index[t + k] * 3; return [m.position[i], m.position[i + 1], m.position[i + 2]]; }));
  }
  return out;
}
const up = ([a, b, c]: number[][]) => (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]);
const area = (m: MeshData) => terrainTris(m).reduce((s, t) => s + up(t) / 2, 0);

/** Height of the mesh outline at x = X, z. */
function borderY(m: MeshData, X: number, z: number) {
  for (const t of terrainTris(m)) for (let k = 0; k < 3; k++) {
    const a = t[k], b = t[(k + 1) % 3];
    if (a[0] === X && b[0] === X && a[2] !== b[2] && z >= Math.min(a[2], b[2]) && z <= Math.max(a[2], b[2])) return a[1] + ((b[1] - a[1]) * (z - a[2])) / (b[2] - a[2]);
  }
  return NaN;
}

describe('ground', () => {
  it('decomposes overlapping shapes exactly', () => {
    const e: Edge[] = [];
    addRing(e, [0, 0, 100, 0, 100, 100, 0, 100]);
    addRing(e, [10, 10, 30, 10, 30, 30, 10, 30], 1, 1);
    addRing(e, [20, 20, 40, 20, 40, 40, 20, 40], 1, 1);
    const a = decompose(e, { minX: 0, minZ: 0, maxX: 100, maxZ: 100 }).reduce((s, t) => s + trapArea(t), 0);
    expect(a).toBeCloseTo(10000 - 700, 3);
  });

  it('keeps level land cheap and cuts small openings precisely', () => {
    const c = synth(() => 4);
    expect(area(build(c, 0, 1, 0))).toBeCloseTo(65536, 0);
    expect(terrainTris(build(c, 0, 1, 0)).length).toBeLessThanOrEqual(4);
    const cut: ClearZone = { id: 'stairs', source: 'transit', kinds: ['cut'], ring: [50, 300, 56, 302, 55, 305, 49, 303] };
    const m = build(c, 0, 1, 0, [cut]);
    expect(65536 - area(m)).toBeCloseTo(20, 0);
    for (const t of terrainTris(m)) expect(up(t)).toBeGreaterThanOrEqual(-1e-3);
    expect(area(build(c, 0, 0, 0))).toBeCloseTo(65536 - 8000, 0);
  });

  it('matches tile borders across LODs on slopes', () => {
    const c = synth((x, z) => 6 + 3 * Math.sin(x / 40) + 2 * Math.cos(z / 23));
    for (const [la, lb] of [[0, 1], [0, 2], [1, 2]] as [Lod, Lod][]) {
      const a = build(c, 0, 1, la), b = build(c, 1, 1, lb);
      for (let z = 259; z < 510; z += 7.3) expect(Math.abs(borderY(a, 256, z) - borderY(b, 256, z))).toBeLessThan(1e-3);
      for (const t of terrainTris(b)) expect(up(t)).toBeGreaterThan(-1e-2);
    }
  });

  it('stays under sunken roads and opens trenches', () => {
    const h = (x: number) => 6 + x / 50;
    const road: number[] = [], trench: number[] = [];
    for (let x = 0; x <= 256; x += 8) { road.push(x, h(x) - 0.4, 330); trench.push(x, h(x) - 5, 430); }
    const c = synth(h, [{ pts: road }, { pts: trench, grade: 'trench' }]);
    const m = build(c, 0, 1, 0);
    for (const t of terrainTris(m)) for (const [x, y, z] of t) if (Math.abs(z - 330) <= 5) expect(y).toBeLessThan(h(x) - 0.4);
    expect(65536 - area(m)).toBeCloseTo(256 * 10.8, -1);
    expect(layoutOf(c).groundY(100, 480)).toBeCloseTo(h(100) - DROP, 3);
  });

  it('squares off lowered reaches and reports their depth', () => {
    const c = synth(() => 4);
    // move the coast onto the Boat Quay reach
    const d = c.data, cov = { minX: -768, minZ: -768, maxX: -256, maxZ: -256 };
    const coast = [-396, -256, -396, -768];
    const moved = new City({ ...d, coverage: cov, terrain: { ...d.terrain, x0: -768, z0: -768 }, land: [{ ring: [-768, -256, ...coast, -768, -768], holes: [] }], shores: [{ id: 0, pts: coast, kind: 'quay', water: 'river' }] } as RoadData);
    const st = layoutOf(moved).runs[0].st.filter((o) => o.kind === 'lowwalk');
    expect(st.length).toBeGreaterThan(5);
    expect(new Set(st.map((o) => o.d)).size).toBe(1);
    const o = st[st.length >> 1];
    expect(recessAt(moved, o.x - 1, o.z + 0.5)).toBeCloseTo(1.5, 2);
    expect(recessAt(moved, o.x - o.d - 0.5, o.z)).toBe(0);
    expect(recessAt(c, 100, 300)).toBe(0);
    expect(build(moved, -2, -2, 0).index.length).toBeGreaterThan(0);
  });

  it('builds bayside dressing and keeps it off furniture and cleared ground', () => {
    const cov = { minX: -512, minZ: -1280, maxX: 1280, maxZ: 768 };
    const coast = [300, 768, 300, -1280];
    const make = () => new City({ ...synth(() => 4).data, coverage: cov, land: [{ ring: [-512, 768, ...coast, -512, -1280], holes: [] }], shores: [{ id: 0, pts: coast, kind: 'promenade', water: 'reservoir' }],
      cover: [{ geo: 'w1', kind: 'park', name: null, surface: null, ring: [-400, 0, -300, 0, -300, 100, -400, 100], holes: [] }] } as unknown as RoadData);
    const raised = (m: MeshData) => { let n = 0; for (let i = 0; i < m.position.length / 3; i++) if (m.surf[i * 2] % 32 === M.foliage) n++; return n; };
    const c = make();
    expect(hasBay(c)).toBe(true);
    expect(precinct(precinctAt(280, 280)).name).toBe('olympic-sw');
    const m = build(c, 1, 0, 0);
    expect(m.position.every(Number.isFinite)).toBe(true);
    let total = 0;
    for (let i = 0; i < m.index.length; i += 3) if (m.surf[m.index[i] * 2] % 32 === M.terrain) total += up([0, 1, 2].map((k) => Array.from(m.position.subarray(m.index[i + k] * 3, m.index[i + k] * 3 + 3)))) / 2;
    expect(total).toBeCloseTo(44 * 256, 0);
    expect(raised(m)).toBeGreaterThan(0);
    expect(raised(build(c, 1, 0, 0, [{ id: 't', source: 'track', kinds: ['props', 'edges'], path: [290, -40, 290, 300], halfWidth: 40 }]))).toBe(0);
    const busy = make();
    setOccupied(busy, { hits: () => true, posts: [] });
    expect(raised(build(busy, 1, 0, 0))).toBe(0);
  });

  it('splits lit paving between neighbouring pools', () => {
    const l: Pool[] = [2, 7].map((s) => ({ s, own: false, x: 0, y: 0, z: 0 }));
    const got: (number | null)[][] = [];
    poolPieces(l, 0, 10, (a, b, p) => got.push([a, b, p?.s ?? null]));
    expect(got).toEqual([[0, 0.45, 2], [0.45, 1, 7]]);
    poolPieces(l, 20, 30, (_a, _b, p) => expect(poolCode(p, 3)).toBe(0));
  });

  it('winds beds outward and plants inside them', () => {
    const b = new MeshBuilder(), g = garden();
    bed(b, g, sections([0, 0, 12, 0], 2, () => 0), { kerb: 0.4, fill: 'mixed' });
    const m = b.build();
    for (let i = 0; i < m.index.length; i += 3) {
      const [p, q, r] = [0, 1, 2].map((k) => Array.from(m.position.subarray(m.index[i + k] * 3, m.index[i + k] * 3 + 3)));
      const u = q.map((v, k) => v - p[k]), v = r.map((w, k) => w - p[k]);
      const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
      const o = [(p[0] + q[0] + r[0]) / 3 - 6, (p[1] + q[1] + r[1]) / 3 - 0.1, (p[2] + q[2] + r[2]) / 3];
      expect(n[0] * o[0] + n[1] * o[1] + n[2] * o[2]).toBeGreaterThan(0);
    }
    expect(g.lines.length).toBe(1);
    expect(g.plants.length).toBeGreaterThan(5);
    for (const p of g.plants) expect(Math.abs(p.position[2])).toBeLessThan(2);
  });
});
