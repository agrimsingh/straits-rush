import { afterEach, describe, expect, it } from 'vitest';
import { CLASS_SCALE, compileTrack, deckReader, defineTrack, setTerrainSource, trackOf, type TrackSpec } from './index';

const straight: TrackSpec = { id: 'st', name: 'st', closed: false, start: 80, defaults: { width: 16 }, main: [[0, 0], [0, -400], [0, -800]] };
const loop: TrackSpec = { id: 'lp', name: 'lp', defaults: { width: 16, walls: true }, main: [{ id: 'a', x: 0, z: 0 }, [0, -300], [300, -300], [300, 250], [0, 250]] };
const ys = (t: ReturnType<typeof compileTrack>) => t.data.paths[0].samples.map((m) => m.pos.y);
const codes = (t: ReturnType<typeof compileTrack>) => t.data.issues.map((i) => i.code);
const river = (_x: number, z: number) => (z < -300 && z > -500 ? -5 : 4);

afterEach(() => setTerrainSource(() => ({})));

describe('clearance defaults', () => {
  it('keeps city ground and buildings under flights', () => {
    const i = compileTrack(straight, { geometryOnly: true }).data.clearance.intents;
    expect(i.deck!.cutGround).toBe(false);
    for (const k of ['road', 'deck', 'bridge', 'gap', 'glide', 'rail', 'scripted'] as const) expect(i[k]!.suppressBuildings).toBe(false);
    const o = compileTrack({ ...straight, clearance: { intents: { deck: { cutGround: true } } } }, { geometryOnly: true });
    expect(o.data.clearance.intents.deck!.cutGround).toBe(true);
  });
});

describe('terrain following', () => {
  it('bridges riverbeds and marked water', () => {
    expect(Math.min(...ys(compileTrack(straight, { groundHeight: river, geometryOnly: true })))).toBeCloseTo(4, 1);
    const lifted: TrackSpec = { ...straight, main: [{ x: 0, z: 0, lift: 3 }, { x: 0, z: -400, lift: 3 }, { x: 0, z: -800, lift: 3 }] };
    expect(Math.min(...ys(compileTrack(lifted, { groundHeight: river, geometryOnly: true })))).toBeCloseTo(7, 1);
    const sunk = compileTrack(straight, { groundHeight: (_x, z) => 4 - Math.max(0, 1.5 - Math.abs(z + 400) / 100), overWater: (_x, z) => Math.abs(z + 400) < 140, geometryOnly: true });
    expect(Math.min(...ys(sunk))).toBeGreaterThan(3.8);
  });
  it('ignores kerb-sized bumps', () => {
    const h = ys(compileTrack(straight, { groundHeight: (_x, z) => (Math.floor(-z / 10) % 3 === 0 ? 4.2 : 4), geometryOnly: true }));
    expect(Math.max(...h) - Math.min(...h)).toBeLessThan(0.1);
  });
  it('follows a deck without stacking authored lift on it', () => {
    const deckHeight = (_x: number, z: number) => 4 + 5 * Math.max(0, 1 - Math.abs(z + 400) / 150);
    const h = ys(compileTrack(straight, { groundHeight: river, deckHeight, geometryOnly: true }));
    expect(Math.max(...h)).toBeGreaterThan(7.5);
    const lifted: TrackSpec = { ...straight, main: [{ x: 0, z: 0, lift: 8 }, { x: 0, z: -800, lift: 8 }] };
    expect(Math.max(...ys(compileTrack(lifted, { groundHeight: river, deckHeight, geometryOnly: true })))).toBeCloseTo(12, 1);
  });
  it('reads decks from a roads graph', () => {
    const city = {
      nearEdges: () => [{ edge: { id: 0, width: 10, grade: 'elevated' }, s: 0, dist: 1, y: 14 }, { edge: { id: 1, width: 10, grade: 'elevated' }, s: 0, dist: 2, y: 8 }, { edge: { id: 2, width: 10, grade: 'ground' }, s: 0, dist: 0.5, y: 8.5 }],
      at: (id: number) => (id === 2 ? { dx: 1, dz: 0 } : { dx: 0, dz: -1 }),
    };
    expect(deckReader(city)!(0, 0, 8.5, 0, -1)).toBe(8);
    expect(deckReader({ deckAt: () => ({ y: 6 }) })!(0, 0, 4, 0, 1)).toBe(6);
    expect(deckReader({})).toBeUndefined();
  });
  it('recompiles when a host deck source arrives', () => {
    const ground = () => 4;
    setTerrainSource(() => ({ ground }));
    const def = defineTrack(straight, { geometryOnly: true });
    expect(Math.max(...ys(trackOf(def)!))).toBeCloseTo(4);
    const deck = (_x: number, z: number) => 4 + 4 * Math.max(0, 1 - Math.abs(z + 400) / 150);
    setTerrainSource(() => ({ ground, deck }));
    expect(Math.max(...ys(trackOf(def)!))).toBeGreaterThan(6);
  });
});

describe('cards and handling', () => {
  it('exposes menu fields', () => {
    const def = defineTrack({ ...straight, tagline: 'Short', description: 'Longer', order: 7, cup: 'rain_tree', preview: 'a.png', hidden: true });
    expect(def.description).toBe('Longer');
    expect(def.cup).toBe('rain_tree');
    expect(def.params).toMatchObject({ tagline: 'Short', order: 7, preview: 'a.png', hidden: true, cup: 'rain_tree' });
  });
  it('takes the glide ratio from options', () => {
    expect(CLASS_SCALE.expert * 28).toBeCloseTo(37.8);
    const spec: TrackSpec = { ...straight, main: [{ x: 0, z: 0, y: 24 }, { x: 0, z: -200, y: 24 }, { x: 0, z: -500, y: 4 }, { x: 0, z: -800, y: 4 }], glides: [{ from: 200, to: 500 }] };
    const t = compileTrack(spec);
    expect(t.data.glides[0].natural).toBe(12);
    expect(codes(t)).not.toContain('glide-flat');
    expect(codes(compileTrack(spec, { glideRatio: 6 }))).toContain('glide-flat');
  });
});

describe('wrapping spans and sanity checks', () => {
  it('carries spans across the start line', () => {
    const span = { from: -60, to: 60 };
    const t = compileTrack({ ...loop, ranges: [{ ...span, style: 'home', width: 22 }], sections: [{ ...span, name: 'Home' }], rails: [span], wallRides: [{ ...span, side: 'left', starter: false }] });
    const d = t.data, len = d.paths[0].length;
    expect(codes(t)).not.toContain('span-wraps');
    expect(d.sections).toHaveLength(2);
    expect(d.wallRides).toHaveLength(2);
    expect(d.rails[0].s1).toBeGreaterThan(len);
    for (const s of [len - 3, 3]) expect(t.sampleAt(0, s).halfWidth).toBeCloseTo(11, 0);
    expect(t.find(d.sections, 0, 30)).not.toBeNull();
  });
  it('warns about walls at spawns and boosts into bends', () => {
    expect(codes(compileTrack({ ...loop, grid: { poses: [[9.5, 10]] }, wallRides: [{ from: -40, to: 20, side: 'right', starter: false }] }))).toContain('grid-wall');
    const tight = compileTrack({ ...loop, grid: { colGap: 30, columns: 2 } });
    expect(codes(tight)).toContain('grid-narrow');
    expect(codes(tight)).not.toContain('grid-wall');
    expect(codes(compileTrack({ ...loop, smooth: { radius: 20, minRadius: 10 }, boostStrips: [{ from: 200, to: 330 }] }))).toContain('boost-into-bend');
  });
});
