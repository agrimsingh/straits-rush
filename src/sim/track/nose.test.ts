import { describe, expect, it } from 'vitest';
import { createRace } from '../registry';
import type { StepHooks } from '../sim';
import { probeNoses } from './driver';
import { provingSpec } from './fixtures/proving';
import { compileTrack, coreMasks, createRuntime, defineTrack, trackOf, type TrackSpec } from './index';
import zones from './zones.hook';

const race = (def: ReturnType<typeof defineTrack>, hook: StepHooks, options: Record<string, unknown> = {}) =>
  createRace({ track: def, hooks: [hook, zones], config: { kartCount: 1, items: false, skipCountdown: true, options, racers: [{ kind: 'ai' }] } });
const gas: StepHooks = { id: 'gas', slot: 'ai', order: 10, input(sim) { sim.setInput(0, { throttle: 1, brake: 0, steer: 0 }); } };

const fork = (id: string, dx: number, len: number): TrackSpec => ({
  id, name: id, inCity: false, defaults: { width: 18, walls: true },
  main: [[0, 0], [0, -500], [-300, -500], [-300, 100], [0, 100]],
  branches: [{ id: 'b', kind: 'skill', from: 120, to: 120 + len, points: [[dx, -120 - len / 2]], defaults: { width: 8 } }],
});

describe('branch noses', () => {
  for (const spec of [provingSpec, fork('shallow', 22, 300), fork('steep', 50, 160)]) {
    it(`deflects karts driven into every nose on ${spec.id}`, () => {
      const def = defineTrack(spec), t = trackOf(def)!;
      const res = probeNoses(t, (h) => race(def, h, { stuckWatchdog: 0 }));
      expect(res.length).toBeGreaterThan(0);
      for (const r of res) expect(r.cleared).toBe(r.trials);
      const buf = Array.from({ length: 4 }, () => ({ nx: 0, nz: 0, depth: 0, rideable: false }));
      for (const N of t.noses) for (const d of [-1, 0, 0.5, 2]) for (const o of [-0.4, 0, 0.4]) {
        const st = N.stations[0];
        const n = t.walls(N.tip.x + N.dx * d + st.sx * o, N.tip.y, N.tip.z + N.dz * d + st.sz * o, 1, buf);
        expect(n).toBe(1);
        expect(Math.abs(buf[0].nx * N.dx + buf[0].nz * N.dz)).toBeLessThan(0.5);
      }
    });
  }

  it('holds the current route near the shared edge', () => {
    const t = compileTrack(fork('hyst', 30, 240), { geometryOnly: true }), m = t.strips[0];
    const i = m.near(t.noses[0].s[0] - 8), edge = m.hw[i] + m.shR[i];
    for (const o of [-0.2, 0.1, -0.1]) {
      const p = t.pointAt(0, t.noses[0].s[0] - 8, -(edge + o));
      expect(t.locate(p.x, p.y, p.z, { path: 0, s: t.noses[0].s[0] - 8 }).path).toBe(0);
    }
  });

  it('respawns a kart that makes no progress', () => {
    let pin: { x: number; z: number } | null = null, stuck = -1;
    const hold: StepHooks = { id: 'hold', slot: 'track', order: 20, postStep(sim) {
      const k = sim.karts[0];
      if (stuck >= 0) return;
      pin ??= { x: k.pos.x, z: k.pos.z };
      k.pos.x = pin.x; k.pos.z = pin.z;
      const hs = sim.services.handling?.state?.(k.id);
      if (hs?.pos) { hs.pos.x = pin.x; hs.pos.z = pin.z; }
    } };
    const sim = createRace({ track: defineTrack(provingSpec), hooks: [gas, hold, zones], config: { kartCount: 1, items: false, skipCountdown: true, racers: [{ kind: 'ai' }] } });
    sim.on((e) => { if (e.type === 'stuck' && stuck < 0) stuck = sim.time; });
    sim.stepSeconds(6);
    expect(stuck).toBeGreaterThan(1);
    expect(stuck).toBeLessThan(4.5);
  });
});

const straight: TrackSpec = { id: 'st', name: 'st', inCity: false, defaults: { width: 16 }, main: [[0, 0], [0, -600], [300, -600], [300, 100], [0, 100]] };

describe('contract edges', () => {
  it('fires one boost event per strip entry', () => {
    const def = defineTrack({ ...straight, boostStrips: [{ from: 20, to: 400 }], boostPads: [] });
    const sim = race(def, gas);
    let boosts = 0;
    sim.on((e) => { if (e.type === 'boost') boosts++; });
    sim.stepSeconds(5);
    expect(sim.karts[0].s).toBeGreaterThan(80);
    expect(sim.karts[0].s).toBeLessThan(400);
    expect(boosts).toBe(1);
    expect(sim.karts[0].boost.time).toBeGreaterThan(0.5);
  });

  it('emits building masks only on request', () => {
    const t = compileTrack(straight, { buildingAt: (x, _y, z) => (Math.abs(x - 7) < 2 && Math.abs(z + 200) < 10 ? 'w42' : null) });
    expect(coreMasks(t).some((m) => m.appliesTo?.includes('buildings'))).toBe(false);
    expect(t.data.issues.filter((i) => i.code === 'building-intrusion')).toHaveLength(1);
    const o = compileTrack({ ...straight, clearance: { intents: { road: { suppressBuildings: true } } } }, { geometryOnly: true });
    const b = coreMasks(o).filter((m) => m.appliesTo?.includes('buildings'));
    expect(b.length).toBeGreaterThan(0);
    expect(b.every((m) => m.appliesTo!.length === 1 && m.flags?.includes('hide') && m.maxY === undefined)).toBe(true);
  });

  it('defers to an exclusive collision volume', () => {
    const def = defineTrack(straight);
    const g = { y: -5, normal: { x: 0, y: 1, z: 0 }, surface: 'concrete' as const, offroad: 0, route: 'main' };
    const col = { id: 'under', inRaces: true, exclusiveAt: (p: { z: number }) => p.z < -100, groundAt: () => g };
    const rt = createRuntime(def, [col]);
    expect(rt.groundAt({ x: 0, y: 4, z: -150 })).toBe(g);
    expect(rt.groundAt({ x: 0, y: 4, z: -50 })!.y).toBeCloseTo(4, 0);
    expect(rt.wallsAt!({ x: 9.5, y: 4, z: -150 }, 1.5)).toEqual([]);
    expect(rt.wallsAt!({ x: 9.5, y: 4, z: -50 }, 1.5).length).toBeGreaterThan(0);
  });
});
