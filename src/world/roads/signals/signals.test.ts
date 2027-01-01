import { describe, expect, it } from 'vitest';
import { City } from '../kit/city';
import { Clearance, type ClearZone } from '../kit/clearance';
import type { Lod, TileCtx } from '../kit/layer';
import type { MeshData } from '../kit/mesh';
import type { Feature } from '../kit/types';
import { bakeNetwork } from '../network/bake';
import { fixtureExtra, fixtureSource } from '../network/fixture';
import { RaceClearance } from '../race/spec';
import { Composer } from '../runtime/compose';
import { gantryDepth, resolveGantry } from './draw-signs';
import { gantries, MIN_CLEAR } from './gantries';
import gen from './gen';
import { part } from './hero/parts';
import { A_BEACON, A_GREEN, A_RED, A_WALK, G_RIGHT, litColour, slotOf, slots, STATE_CODE, unpackLamps, writeStates, type FaceOut, type Lamp, type TileFaces } from './lamps';
import { polesIn } from './layout';
import { abbreviate } from './legend';
import { hiddenFrom } from './obstacles';
import { contentIn, onItsSide } from './race-dress';
import { branchesAhead } from './route';
import { onRoad } from './site';

const data = bakeNetwork(fixtureSource(), fixtureExtra);
const erpEdge = data.edges.find((e) => e.ways.includes('w200'))!;
const erp: Feature = { geo: 'erp1', kind: 'erp', x: 0, z: -300, pts: [-9, -300, 9, -300], props: { subtype: 'erp', clearance: 4.5 }, at: { edge: erpEdge.id, s: 200, dir: 1, lat: 0 } };
data.features.push(erp);
const approach = data.junctions.find((j) => j.signal >= 0)!;
const arm = approach.arms.find((a) => a.group >= 0)!;
const ctl = data.signals[approach.signal];
arm.arrowGroup = ctl.groups.length;
ctl.groups.push({ id: ctl.groups.length, kind: 'arrow', start: ctl.groups[arm.group].end + 5, end: ctl.groups[arm.group].end + 12 });
const zebraEdge = data.edges.find((e) => e.name === 'East Road' && e.length > 150) ?? data.edges.find((e) => e.ways.includes('w204'))!;
data.crossings.push({ id: data.crossings.length, geo: 'z1', at: { edge: zebraEdge.id, s: 100, dir: 0 }, kind: 'zebra', width: 4, signal: -1, group: -1, vehicleGroup: -1 });
const city = new City(data);

const TILES: [number, number][] = [];
for (let i = -3; i < 3; i++) for (let j = -3; j < 3; j++) TILES.push([i, j]);

function build(zones: ClearZone[] = [], lod: Lod = 0) {
  const c = new Composer(city, new Clearance({ zones }), [gen], 'medium');
  c.strict = true;
  const lamps: Lamp[] = [], faces: FaceOut[] = [], meshes: MeshData[] = [];
  for (const [x, z] of TILES) {
    const b = c.build(x, z, lod);
    for (const m of b.meshes.values()) meshes.push(m);
    for (const e of b.emitted) { const d = e.data as TileFaces; lamps.push(...unpackLamps(d.lamps)); faces.push(...(d.faces ?? [])); }
  }
  return { lamps, faces, meshes };
}

describe('signals layer', () => {
  const base = build();

  it('drives every group from the shared timing', () => {
    const S = slots(city), out = new Uint8Array(S.count * 4), g = ctl.groups[arm.group];
    const at = (u: number) => { writeStates(S, u - ctl.offset, out); return out[slotOf(city, ctl.id, arm.group) * 4]; };
    expect(at(g.start + 1)).toBe(STATE_CODE.green);
    expect(at(g.end + 1)).toBe(STATE_CODE.amber);
    expect(at(g.end + ctl.amber + 0.5)).toBe(STATE_CODE.red);
    expect(litColour(A_GREEN, 'green')).toBe(2);
    expect(litColour(A_RED, 'green')).toBe(-1);
    expect([litColour(A_WALK, 'flash', 0.2), litColour(A_WALK, 'flash', 0.8)]).toEqual([4, -1]);
    for (const j of data.junctions) for (const a of j.arms) if (a.group >= 0) expect(base.lamps.some((l) => l.slot === slotOf(city, j.signal, a.group))).toBe(true);
  });

  it('shows arrow heads, walking figures and flashing beacons', () => {
    expect(base.lamps.some((l) => l.slot === slotOf(city, ctl.id, arm.arrowGroup!) && l.glyph === G_RIGHT)).toBe(true);
    expect(base.lamps.some((l) => l.aspect === A_WALK)).toBe(true);
    const b = base.lamps.filter((l) => l.aspect === A_BEACON);
    expect(b.length).toBeGreaterThan(0);
    const on = [0, 0.3, 0.6, 0.9].map((t) => litColour(A_BEACON, 'red', t, b[0].phase) >= 0);
    expect(on).toContain(true); expect(on).toContain(false);
    for (const m of base.meshes) for (const v of m.position) if (!Number.isFinite(v)) throw new Error('bad vertex');
  });

  it('keeps poles off the carriageway', () => {
    const poles = TILES.flatMap(([x, z]) => polesIn(city, x, z));
    expect(poles.length).toBeGreaterThan(4);
    for (const p of poles) expect(onRoad(city, p.x, p.z, p.roadY, 0)).toBe(false);
  });

  it('reads destinations downstream and abbreviates them', () => {
    expect(abbreviate('Central Boulevard')).toBe('Central Blvd');
    const e = data.edges.find((q) => q.ways.includes('w103'))!;
    const b = branchesAhead(city, { e, dir: 1 }, 100)!;
    expect(b.legs.flatMap((l) => l.names)).toContain('East Rd');
  });

  it('builds ERP gantries above minimum clearance and respects cleared corridors', () => {
    const g = gantries(city).find((q) => q.geo === 'erp1')!;
    expect(g).toBeDefined();
    expect(g.clear).toBeGreaterThanOrEqual(MIN_CLEAR);
    const erpFace = (r: ReturnType<typeof build>) => r.faces.find((f) => f.face.k === 'erp');
    expect(erpFace(base)!.y - 0.75).toBeGreaterThan(g.f.y + MIN_CLEAR);
    const zone = (half: number, maxY: number): ClearZone => ({ id: 't', source: 'track', kinds: ['props'], path: [0, -400, 0, -200], halfWidth: half, maxY });
    // legs step outside the corridor and the beam rises over a slightly higher ceiling
    const lifted = erpFace(build([zone(12, g.f.y + 7)]))!;
    expect(lifted.y - 0.75).toBeGreaterThan(g.f.y + 7);
    const ctx = { city, clear: new Clearance({ zones: [zone(12, g.f.y + 7)] }) } as unknown as TileCtx;
    const r = resolveGantry(ctx, g)!;
    expect(Math.abs(r.L!.x)).toBeGreaterThan(12);
    expect(r.y1 - r.y0).toBeCloseTo(gantryDepth(g));
    // no room for legs or beam: the whole structure goes
    expect(erpFace(build([zone(60, g.f.y + 7)]))).toBeUndefined();
    expect(erpFace(build([zone(12, g.f.y + 30)]))).toBeUndefined();
  });

  it('builds the detailed kit in cells within budget', () => {
    const c = new Composer(city, new Clearance({ zones: [] }), [gen], 'medium');
    c.strict = true;
    let n = 0;
    for (const [x, z] of TILES) {
      const k = (c.build(x, z, 0).emitted[0]?.data as TileFaces | undefined)?.kit;
      if (!k) continue;
      expect(k.cells[k.cells.length - 1].end).toBe(k.coarse.index.length);
      for (const v of k.coarse.position) if (!Number.isFinite(v)) throw new Error('bad vertex');
      for (const p of k.parts) { expect(part(p.k, true).index.length / 3).toBeLessThan(2500); n++; }
    }
    expect(n).toBeGreaterThan(4);
    expect(part('head', false).index.length / 3).toBeLessThan(150);
    for (const len of [6, 10]) {
      const arm = part(`arm:${len}`, true);
      expect(arm.index.length / 3).toBeLessThan(1500);
      expect(part(`arm:${len}`, false).index.length / 3).toBeLessThan(150);
      expect(arm.position.every(Number.isFinite)).toBe(true);
    }
  });

  it('keeps signals and signs beside a race and turns them toward racers', () => {
    const zones: ClearZone[] = [{ id: 'track:t#0', source: 'track', kinds: ['props', 'edges'], path: [-400, 0, 250, 0, 250, 190], halfWidth: 10, minY: 2, maxY: 11 }];
    const gather = (clear: Clearance, quality: 'medium' | 'high') => TILES.map(([tx, tz]) => contentIn({ city, clear, lod: 0, quality, tx, tz, owns: (x: number, z: number) => Math.floor(x / 256) === tx && Math.floor(z / 256) === tz } as TileCtx));
    const clear = new RaceClearance({ zones }), mid = gather(clear, 'medium'), high = gather(clear, 'high');
    const poles = mid.flatMap((t) => t.poles).filter((p) => p.at), signs = mid.flatMap((t) => t.signs).filter((s) => s.fit?.race);
    const masts = poles.filter((p) => p.mast);
    expect(masts.length).toBeGreaterThan(0);
    for (const p of [...poles, ...signs]) expect(clear.blocked('props', p.x, p.z, 0.3, p.y, p.y + 3)).toBe(false);
    // racing east, so faces look west
    expect(masts.some((p) => -Math.sin(p.mast!.heads[0].heading) < -0.5)).toBe(true);
    expect(high.flatMap((t) => t.signs).filter((s) => s.fit?.race).length).toBeGreaterThan(signs.length);
    // City streets get roadside boards and no invented gantries.
    expect(mid.flatMap((t) => t.gantries).filter((g) => g.race)).toEqual([]);
    expect(signs.some((s) => s.kind === 'twin' && s.plates[0]?.face.k === 'dir')).toBe(true);
    const c = new Composer(city, clear, [gen], 'high');
    c.strict = true;
    for (const [x, z] of [[-1, 0], [0, 0], [0, -1], [-1, -1]]) for (const m of c.build(x, z, 0).meshes.values()) if (!m.position.every(Number.isFinite)) throw new Error('bad vertex');
    expect(part('head', true, true).index.length).toBeGreaterThan(part('head', true).index.length);
    expect(part('cabinet', true, true).position.every(Number.isFinite)).toBe(true);
  });

  it('keeps side arrows truthful and boards in view', () => {
    const e = city.data.edges.find((q) => q.name && !q.link)!, x = e.pts[0], z = Math.max(...city.data.edges.filter((q) => q.name === e.name).flatMap((q) => Array.from(q.pts).filter((_, i) => i % 3 === 2)));
    // heading east, south of the street: it lies on the left
    const at = { x, z: z + 200, dx: 1, dz: 0 }, names = [abbreviate(e.name!)];
    expect(onItsSide(city, at, { arrow: 'L', names, source: 'graph' })).toBe(true);
    expect(onItsSide(city, at, { arrow: 'R', names, source: 'graph' })).toBe(false);
    const none = new Clearance(), eye = { x: 5000, z: 5000 };
    expect(hiddenFrom(city, none, eye, 5030, 5009, 5030, 5011, 4, [{ x: 5015, z: 5005 }])).toBe(true);
    expect(hiddenFrom(city, none, eye, 5030, 5009, 5030, 5011, 4, [{ x: 5040, z: 5013 }])).toBe(false);
  });

  it('places signs and thins lamps and signs at distance', () => {
    expect(base.faces.length).toBeGreaterThan(3);
    const far = build([], 1);
    expect(far.lamps.length).toBeLessThan(base.lamps.length);
    expect(far.faces.length).toBeLessThan(base.faces.length);
  });
});
