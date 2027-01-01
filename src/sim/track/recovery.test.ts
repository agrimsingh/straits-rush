import { describe, expect, it } from 'vitest';
import { createFallbackController } from '../fallback/controller';
import { createRace } from '../registry';
import type { KartController, StepHooks } from '../sim';
import type { SpecRuntime } from './adapter';
import { driverHook } from './driver';
import { provingSpec } from './fixtures/proving';
import { compileTrack, coreMasks, createRuntime, defineTrack, keptIds, makeSurfaceHit, type Track, type TrackSpec } from './index';
import zones from './zones.hook';

const gas: StepHooks = { id: 'gas', slot: 'ai', order: 10, input(sim) { sim.setInput(0, { throttle: 1, brake: 0, steer: 0 }); } };
const def = (s: TrackSpec) => defineTrack({ inCity: false, ...s });
const solo = (s: TrackSpec, hook: StepHooks = gas, kind: 'ai' | 'player' = 'ai', controller?: KartController) =>
  createRace({ track: def(s), controller, hooks: [hook, zones], config: { kartCount: 1, items: false, skipCountdown: true, racers: [{ kind }] } });
const codes = (t: Track) => t.data.issues.map((i) => i.code);
const open = (main: TrackSpec['main'], more: Partial<TrackSpec> = {}): TrackSpec => ({ id: 'o', name: 'o', closed: false, start: 60, main, ...more });
// A 10 m hill centred 300 m down the straight.
const hill = (_x: number, z: number) => 4 + 10 * Math.exp(-(((z + 300) / 80) ** 2));

describe('terrain following in mixed specs', () => {
  const main = [{ x: 0, z: 0, lift: 0 }, { x: 0, z: -600, lift: 0 }, { x: 0, z: -900, y: 6 }, { x: 0, z: -1400, lift: 0 }];
  it('rides over a hill between lift keys despite an absolute key', () => {
    expect(compileTrack(open(main), { groundHeight: hill }).pointAt(0, 300).y).toBeGreaterThan(12.5);
  });
  it('rides over a hill on a path split by a glide', () => {
    const t = compileTrack(open([...main.slice(0, 2), { x: 0, z: -800, lift: 20 }, { x: 0, z: -1100, lift: 0 }, { x: 0, z: -1400, lift: 0 }], { glides: [{ from: 800, to: 1080 }] }), { groundHeight: hill });
    expect(t.pointAt(0, 300).y).toBeGreaterThan(12.5);
    const u = compileTrack(open([...main, { x: 0, z: -1800, y: 30 }, { x: 0, z: -2200, lift: 0 }], { glides: [{ from: 1800, to: 2150 }] }), { groundHeight: hill });
    expect(u.pointAt(0, 300).y).toBeGreaterThan(12.5);
  });
  it('warns when a road leaves the ground', () => {
    expect(codes(compileTrack(open([[0, 0], [0, -900]]), { groundHeight: () => 4 }))).not.toContain('off-ground');
    expect(codes(compileTrack(open([[0, 0], [0, -900]]), { groundHeight: (x) => 4 + x * 0.4 }))).toContain('off-ground');
  });
});

describe('spec checks', () => {
  const loop: TrackSpec = { id: 'l', name: 'l', main: [[0, 0], [0, -400], [400, -400], [400, 0]] };
  it('puts unkeyed water at water level', () => {
    const t = compileTrack(open([{ x: 0, z: 0, lift: 0 }, { x: 0, z: -800, lift: 0 }], { water: [{ from: 300, to: 500 }] }));
    expect(t.pointAt(0, 400).y).toBeCloseTo(1, 1);
  });
  it('reports unknown keys and values', () => {
    const t = compileTrack({ ...loop, lapz: 2, ranges: [{ from: 10, to: 50, kind: 'watre' }], boostPads: [{ at: 100, widht: 3 }] } as unknown as TrackSpec);
    const text = t.data.issues.map((i) => i.message).join('\n');
    for (const w of ['lapz', 'watre', 'widht']) expect(text).toContain(w);
    expect(codes(compileTrack(provingSpec))).toEqual([]);
  });
  it('un-reverses a backwards span', () => {
    const t = compileTrack({ ...loop, sections: [{ name: 'x', from: 300, to: 200 }] });
    expect(codes(t)).toContain('span-reversed');
    expect(t.data.sections).toHaveLength(1);
    expect(t.data.sections[0].s0).toBe(200);
  });
  it('reserves tier 3 for carousels', () => {
    const levels = (s: TrackSpec) => compileTrack(s).data.corners.map((c) => c.driftLevel);
    expect(Math.max(...levels({ ...loop, smooth: { radius: 60 } }))).toBeLessThan(3);
    expect(levels(open([[0, 0], { x: 0, z: -400, radius: 40 }, { x: 80, z: -400, radius: 40 }, [80, -100]]))).toContain(3);
  });
});

describe('respawns and falls', () => {
  it('fills long gaps chained by ramps', () => {
    const t = compileTrack(open([[0, 0], [0, -1200]], { ramps: [300, 370, 440, 510].map((at) => ({ at })) }));
    const s = t.data.respawns.map((r) => r.s);
    for (let i = 1; i < s.length; i++) expect(s[i] - s[i - 1]).toBeLessThan(130);
  });
  it('spreads racers and stays on branches', () => {
    const t = compileTrack({ ...provingSpec });
    const a = t.respawnFor(100, 0, 0), b = t.respawnFor(100, 0, 1);
    expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeGreaterThan(2);
    const f = compileTrack({ id: 'f', name: 'f', main: [[0, 0], [0, -600], [-300, -600], [-300, 100], [0, 100]], branches: [{ id: 'b', kind: 'split', from: 100, to: 500 }] }, {});
    const r = f.data.respawns.find((q) => q.path === 1)!;
    const p = f.respawnFor(r.mainS + 5, 1, 0);
    expect(f.locate(p.x, p.y, p.z).path).toBe(1);
  });
  it('gives verges runoff and drops none', () => {
    const t = compileTrack(open([[0, 0], [0, -600]], { defaults: { width: 16, shoulder: 2, edge: ['verge', 'drop'] } }), { geometryOnly: true });
    const g = makeSurfaceHit();
    const v = t.pointAt(0, 300, 13), d = t.pointAt(0, 300, -13);
    expect(t.ground(v.x, v.y, v.z, 1, g)).not.toBeNull();
    expect(t.ground(d.x, d.y, d.z, 1, g)).toBeNull();
    const edge = createRuntime(defineTrack(open([[0, 0], [0, -600]], { defaults: { width: 16, shoulder: 2, edge: ['verge', 'drop'] } }))).sampleAt(300).left!;
    expect(edge.kind).toBe('verge');
    expect(edge.runoff).toBeCloseTo(8);
  });
  it('gives raised roads, decks and isolated tracks no hidden runoff', () => {
    const verge = { width: 16, shoulder: 2, walls: false };
    const specs: Partial<TrackSpec>[] = [{ main: [[0, 12, 0], [0, 12, -600]] }, { defaults: { ...verge, kind: 'deck' } }, { inCity: false }];
    for (const more of specs) {
      const spec = open([[0, 0], [0, -600]], { defaults: verge, ...more });
      const t = compileTrack(spec, { geometryOnly: true }), v = t.pointAt(0, 300, 13);
      expect(t.ground(v.x, v.y, v.z, 1, makeSurfaceHit())).toBeNull();
      expect(createRuntime(defineTrack(spec)).sampleAt(300).left!.kind).toBe('drop');
    }
  });
  it('sends edge falls through kart recovery', () => {
    const sim = solo(open([[0, 4, 0], [0, 4, -800]], { defaults: { edge: 'drop' }, inCity: false }));
    const k = sim.karts[0];
    let falls = 0;
    sim.on((e) => { if (e.type === 'fall') falls++; });
    sim.stepSeconds(1);
    const native = !!sim.services.handling;
    k.coins = 5;
    sim.teleport(0, { pos: { x: 20, y: 4, z: -200 }, heading: 0 });
    let carried = false;
    for (let i = 0; i < 40; i++) { sim.stepSeconds(0.1); if (k.mode === 'respawn') carried = true; }
    expect(falls).toBe(1);
    expect(Math.abs(k.pos.x)).toBeLessThan(8);
    if (native) {
      expect(carried).toBe(true);
      expect(k.coins).toBeLessThan(5);
      sim.stepSeconds(4);
      expect(k.mode).toBe('ground');
    }
  });
  it('does not treat a pivoting player as stuck', () => {
    const pivot: StepHooks = { id: 'pivot', slot: 'ai', order: 10, input(sim) { sim.setInput(0, { throttle: 1, brake: 1, steer: 0 }); } };
    const sim = solo(provingSpec, pivot, 'player', createFallbackController());
    let stuck = 0;
    sim.on((e) => { if (e.type === 'stuck') stuck++; });
    sim.stepSeconds(7);
    expect(stuck).toBe(0);
  });
});

describe('handling contract', () => {
  it('publishes the flight line', () => {
    const d = defineTrack(provingSpec), t = (createRuntime(d) as SpecRuntime).track, g = t.data.glides[0];
    const z = d.glideZones![0], f = z.flight!;
    expect(f.y0 + f.slope * (g.s0 - z.shape.sStart!)).toBeCloseTo(g.flightY, 3);
    expect(f.landing).toBeCloseTo(g.landing1 - g.s1, 1);
    expect(f.updrafts).toHaveLength(1);
  });
  it('carries keep ids and flags wrapping branches', () => {
    expect(keptIds(coreMasks(compileTrack(provingSpec, { geometryOnly: true })), 'buildings').has('w123')).toBe(true);
    expect(keptIds(coreMasks(compileTrack(provingSpec, { geometryOnly: true })), 'props').size).toBe(0);
    const d = def({ id: 'w', name: 'w', main: [[0, 0], [0, -400], [-300, -400], [-300, 300], [0, 300]], branches: [{ id: 'b', kind: 'split', from: -150, to: 150 }] });
    expect(d.shortcuts![0].wraps).toBe(true);
  });
  it('scales pad power to the controller', () => {
    const rt = createRuntime(def(open([[0, 0], [0, -600]], { boostPads: [{ at: 200, mult: 1.6 }] }))) as SpecRuntime;
    rt.setPadMult!(1.3);
    expect(rt.boostPadAt!(rt.pointAt(200))!.power).toBeCloseTo(2);
  });
  it('does not extend a stronger boost along a weaker strip', () => {
    for (const c of [undefined, createFallbackController()]) {
      const sim = solo(open([[0, 0], [0, -900]], { boostStrips: [{ from: 90, to: 700, mult: 1.1 }], boostPads: [] }), gas, 'ai', c);
      const k = sim.karts[0];
      sim.stepSeconds(1);
      sim.controller.applyBoost(k, { duration: 2.5, source: 'item', power: 1.2 }, sim);
      sim.stepSeconds(4);
      expect(k.s).toBeGreaterThan(120);
      expect(k.boost.source).toBe('pad');
      expect(k.boost.power).toBeLessThan(1);
    }
  });
  it('keeps ring boosts through a hook-flown glide', () => {
    const spec = open([{ x: 0, z: 0, y: 30 }, { x: 0, z: -200, y: 30 }, { x: 0, z: -500, y: 4 }, { x: 0, z: -900, y: 4 }], { glides: [{ from: 200, to: 500, rings: [{ at: 480, duration: 4 }] }], boostPads: [] });
    const sim = createRace({ track: def(spec), controller: createFallbackController(), hooks: [driverHook(() => ({})), zones], config: { kartCount: 1, items: false, skipCountdown: true, options: { nativeGlide: false } } });
    const k = sim.karts[0];
    let flown = false;
    while (k.s < 560 && sim.time < 30) { sim.step(6); if (k.ext.track.fly) flown = true; if (flown && !k.ext.track.fly) break; }
    expect(flown).toBe(true);
    expect(k.boost.time).toBeGreaterThan(1);
  });
});
