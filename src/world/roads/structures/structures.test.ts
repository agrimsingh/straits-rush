import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { setAssetReader } from '../../../core/assets-io';
import { City } from '../kit/city';
import { Clearance, type ClearanceSpec } from '../kit/clearance';
import { cumulative, inRect, project, tileRect } from '../kit/geom';
import type { LightEmitter, Lod, Quality } from '../kit/layer';
import { MeshBuilder } from '../kit/mesh';
import type { RoadData, RoadEdge, WalkEdge } from '../kit/types';
import { Composer } from '../runtime/compose';
import { budgetLights } from '../runtime/lights';
import { loadCity } from '../sim/data';
import collide from './collide';
import { newEdges } from './edges';
import layer from './gen';
import { modelOf } from './model';
import { overWater, seenBelow } from './sheares';
import { spansOf } from './spans';
import { BOUG } from './wash';

const line = (x0: number, z0: number, x1: number, z1: number, y: (t: number) => number) => {
  const p: number[] = [];
  for (let i = 0; i <= 20; i++) { const t = i / 20; p.push(x0 + (x1 - x0) * t, y(t), z0 + (z1 - z0) * t); }
  return p;
};
const ground = (x: number) => 4 + x / 100;

function world(name: string | null = null) {
  const heights: number[] = [];
  for (let j = 0; j < 17; j++) for (let i = 0; i < 17; i++) heights.push(ground(i * 32));
  const spec: Partial<RoadEdge>[] = [
    { pts: line(120, 20, 120, 240, () => ground(120)) },
    { pts: line(20, 100, 230, 100, (t) => ground(20 + 210 * t) + 8), grade: 'elevated', structure: 0 },
    { pts: line(20, 114, 230, 114, (t) => ground(20 + 210 * t) + 8), grade: 'elevated', structure: 0 },
    { pts: line(20, 200, 60, 200, (t) => ground(20 + 40 * t) + t * 4), grade: 'ramp' },
    { pts: line(160, 200, 220, 200, (t) => ground(160 + 60 * t) - t * 8), grade: 'trench' },
  ];
  const edges = spec.map((e, id) => {
    const cum = cumulative(e.pts!);
    return { id, geo: [], ways: [], a: id * 2, b: id * 2 + 1, kind: 'primary', cls: 'primary', link: false, name: 'Test', ref: null, width: 10, laneWidth: 3, split: 0, oneway: false,
      fwd: [], bwd: [], speed: 50, grade: 'ground', layer: 0, trimA: 0, trimB: 0, walkL: 2, walkR: 2, twin: -1, median: 0, surface: 'asphalt',
      restricted: false, inBuilding: false, roundabout: false, district: '', structure: -1, cum, length: cum[cum.length - 1], ...e } as RoadEdge;
  });
  const nodes = edges.flatMap((e) => [0, 1].map((k) => ({ id: e.id * 2 + k, geo: '', x: 0, y: 0, z: 0, edges: [e.id], junction: -1, boundary: false })));
  const walk = (id: number, pts: number[], w: Partial<WalkEdge>): WalkEdge => ({ id, geo: 'w' + id, kind: 'footway', name: null, pts, width: 2, grade: 'elevated', covered: true, layer: 1, surface: null, owner: 'structures', structure: -1, ...w });
  const walks = [walk(0, line(100, 150, 140, 150, (t) => ground(120) + (t === 0 || t === 1 ? 0 : 6)), {}), walk(1, line(40, 40, 90, 40, (t) => ground(40 + 50 * t)), { grade: 'ground', layer: 0 })];
  const structures = [{ id: 0, kind: 'bridge', name, form: null, edges: [1, 2], walks: [], deck: null, geo: ['b1'], x: 120, z: 107, landmark: 'lm' }];
  return new City({ version: 1, release: 't', coverage: { minX: 0, minZ: 0, maxX: 512, maxZ: 512 }, waterY: 1, sources: [], terrain: { x0: 0, z0: 0, step: 32, nx: 17, nz: 17, heights },
    land: [{ ring: [-100, 600, 600, 600, 600, -100, -100, -100], holes: [] }], shores: [], water: [], cover: [], buildings: [], nodes, edges, junctions: [], signals: [], crossings: [], banned: [], walks, structures, features: [], layers: {} } as unknown as RoadData);
}

function build(city: City, lod: Lod, spec: Partial<ClearanceSpec> = {}, quality: Quality = 'medium') {
  const clear = new Clearance(spec), rect = tileRect(0, 0), b = new MeshBuilder();
  layer.init?.(city, clear);
  layer.build({ city, clear, lod, quality, tx: 0, tz: 0, rect, payload: () => undefined, owns: (x, z) => inRect(rect, x, z), mesh: () => b, prop: () => false, light() {}, plant() {}, emit() {} });
  return b.build();
}

describe('structures', () => {
  it('builds every LOD with finite geometry on sloping ground', () => {
    const c = world();
    const n = ([0, 1, 2] as Lod[]).map((l) => { const m = build(c, l); expect(m.position.every(Number.isFinite)).toBe(true); return m.index.length; });
    expect(n[0]).toBeGreaterThan(n[1]);
    expect(n[1]).toBeGreaterThan(n[2]);
    expect(n[2]).toBeGreaterThan(0);
  });

  it.each(['Esplanade Bridge', 'Bayfront Bridge', 'Benjamin Sheares Bridge', 'Coleman Bridge', 'Elgin Bridge'])('builds %s', (name) => {
    for (const l of [0, 1, 2] as Lod[]) expect(build(world(name), l).position.every(Number.isFinite)).toBe(true);
  });

  it('joins twin decks and keeps piers off the road below', () => {
    const c = world(), M = modelOf(c), e = c.edge(1), under = c.edge(0);
    const mid = M.deck(e).sta[10];
    expect(mid.side[1].join).toBe(2);
    expect(mid.side[0].join).toBe(-1);
    const sup = M.supports(e);
    expect(sup.length).toBeGreaterThan(2);
    for (const u of sup) expect(project(under.pts, under.cum, u.x, u.z).dist).toBeGreaterThan(under.width / 2);
    expect(collide(c).length).toBeGreaterThan(2);
  });

  it('keeps overhead clearance and lands the ends', () => {
    const [x] = spansOf(world()).all();
    expect(Math.min(...x.spans[0].pts.filter((_, i) => i % 3 === 1)) - x.depth - ground(120)).toBeGreaterThanOrEqual(5.4);
    expect(x.access.length).toBeGreaterThan(1);
  });

  it('lights covered linkways and overhead bridges along their length', () => {
    const city = world();
    const lights = (quality: Quality, lod: Lod = 0) => {
      const out: LightEmitter[] = [], b = new MeshBuilder(), rect = tileRect(0, 0);
      layer.build({ city, clear: new Clearance(), lod, quality, tx: 0, tz: 0, rect, payload: () => undefined, owns: (x, z) => inRect(rect, x, z), mesh: () => b, prop: () => false, light: (l) => out.push(l), plant() {}, emit() {} });
      return out;
    };
    for (const lod of [0, 1] as Lod[]) {
      const L = lights('medium', lod).filter((l) => l.lamp?.fixture);
      const link = L.filter((l) => Math.abs(l.z - 40) < 1).map((l) => l.x).sort((a, b) => a - b);
      expect(link.length).toBeGreaterThanOrEqual(3);
      for (let i = 1; i < link.length; i++) expect(link[i] - link[i - 1]).toBeLessThan(18);
      expect(L.filter((l) => Math.abs(l.z - 150) < 1).length).toBeGreaterThanOrEqual(2);
      expect(budgetLights(L, 'medium', lod)).toHaveLength(L.length);
    }
    expect(lights('low').some((l) => l.lamp)).toBe(false);
  });

  it('skips replaced structures', () => {
    const c = world();
    expect(build(c, 0, { landmarks: ['lm'] }).index.length).toBeLessThan(build(c, 0).index.length);
  });

  it('adds detail on the high tier', () => {
    const c = world();
    expect(build(c, 0, {}, 'high').index.length).toBeGreaterThan(build(c, 0).index.length);
  });

  it.skipIf(!existsSync('public/__cursor/assets/roads/roads.bin'))('builds Read Bridge level on one central pier', async () => {
    setAssetReader(async (f) => { const b = readFileSync('public/__cursor/assets/' + f); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer; });
    const c = await loadCity(), read = spansOf(c).all().find((x) => x.look === 'read')!;
    expect(read.piers.length).toBe(1);
    const sp = read.spans[0], L = sp.cum[sp.cum.length - 1];
    const ys = sp.cum.map((d, i) => (d > 10 && d < L - 10 ? sp.pts[i * 3 + 1] : NaN)).filter(Number.isFinite);
    expect(Math.max(...ys) - Math.min(...ys)).toBeLessThan(0.3);
    const comp = new Composer(c, new Clearance(), [layer], 'high');
    comp.strict = true;
    for (const x of spansOf(c).all()) if (x.look && x.look !== 'boardwalk' && x.look !== 'overhead') {
      const t = comp.build(Math.floor(x.x / 256), Math.floor(x.z / 256), 0);
      expect(t.meshes.get('structures')!.position.every(Number.isFinite)).toBe(true);
    }
  }, 30000);

  it.skipIf(!existsSync('public/__cursor/assets/roads/roads.bin'))('lights the viaduct piers and the Shenton Way span', async () => {
    setAssetReader(async (f) => { const b = readFileSync('public/__cursor/assets/' + f); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer; });
    const c = await loadCity(), M = modelOf(c);
    const piers = c.data.edges.filter((e) => e.grade === 'elevated' && M.hasDeck(e) && M.deck(e).style === 'sheares').flatMap((e) => M.supports(e)).filter((u) => u.kind === 'pier' && seenBelow(u.x, u.z));
    expect(piers.length).toBeGreaterThan(5);
    const span = spansOf(c).all().flatMap((x) => x.spans).find((s) => s.framed)!;
    expect(span).toBeDefined();
    for (const q of ['medium', 'high'] as Quality[]) {
      const comp = new Composer(c, new Clearance(), [layer], q);
      comp.strict = true;
      for (const [x, z] of [[piers[0].x, piers[0].z], [span.pts[0], span.pts[2]]]) {
        const t = comp.build(Math.floor(x / 256), Math.floor(z / 256), 0);
        expect(t.meshes.get('structures')!.position.every(Number.isFinite)).toBe(true);
        expect(t.lights.length).toBeGreaterThan(0);
      }
    }
  }, 30000);

  it.skipIf(!existsSync('public/__cursor/assets/roads/roads.bin'))('rebuilds the bay bridge edges outside the owned stretch', async () => {
    setAssetReader(async (f) => { const b = readFileSync('public/__cursor/assets/' + f); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer; });
    const c = await loadCity(), M = modelOf(c);
    expect(newEdges({ x: 155, z: -630 })).toBe(false);
    expect(newEdges({ x: 135, z: -528 })).toBe(true);
    const comp = new Composer(c, new Clearance(), [layer], 'medium');
    comp.strict = true;
    const tile = (x: number, z: number) => comp.build(Math.floor(x / 256), Math.floor(z / 256), 0);
    const modes = (x: number, z: number) => new Set(Array.from(tile(x, z).meshes.get('structures')!.surf).filter((_, i) => i % 2 === 0).map((v) => Math.round(v) >> 11));
    const esp = modes(120, -500);
    expect(esp.has(BOUG)).toBe(true);
    const pier = c.data.edges.filter((e) => e.grade === 'elevated' && M.hasDeck(e) && M.deck(e).style === 'sheares').flatMap((e) => M.supports(e)).find((u) => u.kind === 'pier' && u.wet && overWater(u.x, u.z))!;
    expect(pier).toBeDefined();
    expect(tile(pier.x, pier.z).meshes.get('structures')!.position.every(Number.isFinite)).toBe(true);
  }, 30000);
});
