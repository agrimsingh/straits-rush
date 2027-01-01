import { describe, expect, it } from 'vitest';
import { RaceSim } from '../../sim';
import { world } from '../../world';
import { createFallbackTrack } from '../../fallback/track';
import { greybox } from '../../fallback/greybox';
import type { TrackDef } from '../../trackTypes';
import { setClass } from '../kart';
import { terrainState } from '../terrain';
import { createHandlingController, type HandlingService } from './controller';
import { terrainOptions } from './freeroam';
import { makeProvider, makeWorld, type FieldSpec, type Solid } from './terrain-fixture';

function drive(f: FieldSpec, o: { def?: Partial<TrackDef>; at?: [number, number, number]; heading?: number; speed?: number } = {}) {
  const prov = makeProvider(f);
  const [x, y, z] = o.at ?? [0, 0, 0];
  const tr = makeWorld([prov], { spawn: [{ pos: { x, y, z }, heading: o.heading ?? 0 }], ...o.def });
  const sim = new RaceSim(tr, createHandlingController(), [], { kartCount: 1, mode: 'freeroam', skipCountdown: true, recordEvents: true });
  const k = sim.karts[0];
  const h = (sim.services.handling as HandlingService).state(0)!;
  sim.setInput(0, { throttle: 1 });
  if (o.speed) k.speed = o.speed;
  const count = (t: string) => sim.eventLog.filter((e) => e.type === t).length;
  const run = (sec: number, each?: () => void) => { for (let i = 0; i < Math.round(sec * 120); i++) { sim.step(); each?.(); } };
  return { sim, k, h, prov, tr, count, run, fwd: () => -k.pos.z };
}
const F = (fn: (f: number, x: number) => number | null) => (x: number, z: number) => fn(-z, x);

describe('free-roam terrain', () => {
  it('stays off on authored tracks and plain arenas', () => {
    const sim = new RaceSim(createFallbackTrack(greybox), createHandlingController(), [], { kartCount: 1 });
    expect((sim.karts[0].ext.handling as any).terrain).toBeUndefined();
    const r = drive({}, { def: { params: { terrain: false } } });
    expect((r.h as any).terrain).toBeUndefined();
    const c = drive({}, { def: { inCity: true, params: { terrain: undefined } }, at: [0, 0, 0] });
    expect((c.h as any).terrain).toBeDefined();
  });

  it('follows an uneven heightfield without hopping', () => {
    const height = F((f, x) => 1.5 * Math.sin(f / 25) + 0.4 * Math.sin(x / 9) + 0.03 * Math.sin(f * 1.7 + x));
    for (const flatNormals of [false, true]) {
      const r = drive({ height, flatNormals });
      let err = 0;
      r.sim.setInput(0, { steer: 0.15 });
      r.run(8, () => { err = Math.max(err, Math.abs(r.k.pos.y - height(r.k.pos.x, r.k.pos.z)!)); });
      expect(err).toBeLessThan(0.1);
      expect(r.count('takeoff')).toBe(0);
      expect(r.count('wallHit')).toBe(0);
      expect(r.k.speed).toBeGreaterThan(25);
    }
  });

  it('does not take off over small bumps', () => {
    const r = drive({ height: (x, z) => 0.08 * Math.sin(z * 1.3) + 0.06 * Math.sin(x * 2.1 + z * 0.7), flatNormals: true }, { speed: 28 });
    r.sim.setInput(0, { steer: 0.2 });
    r.run(8);
    expect(r.count('takeoff')).toBe(0);
  });

  it('crosses tile seams with steps and cracks', () => {
    const height = F((f) => {
      const u = f + 5, i = Math.floor(u / 16), m = u - i * 16;
      return m < 0.1 && i > 0 ? null : (i % 2) * 0.12;
    });
    for (const speed of [6, 28]) {
      const r = drive({ height }, { speed });
      r.run(3, () => { r.k.speed = speed; });
      expect(r.count('takeoff')).toBe(0);
      expect(r.fwd()).toBeGreaterThan(speed * 2.8);
    }
  });

  it('climbs a 0.3 m kerb smoothly', () => {
    for (const speed of [4, 12, 28]) {
      const r = drive({ height: F((f) => (f > 10 ? 0.3 : 0)) }, { speed });
      let last = 0, jump = 0;
      r.run(14 / speed + 0.6, () => { r.k.speed = speed; jump = Math.max(jump, Math.abs(r.k.pos.y - last)); last = r.k.pos.y; });
      expect(r.k.pos.y).toBeCloseTo(0.3, 2);
      expect(jump).toBeLessThan(0.08);
      expect(r.count('wallHit')).toBe(0);
    }
  });

  it('climbs drivable ramps', () => {
    const r = drive({ height: F((f) => Math.max(0, Math.min(40, f - 10)) * 0.5) }, { speed: 20 });
    r.run(2);
    expect(r.k.pos.y).toBeGreaterThan(8);
    expect(r.count('wallHit')).toBe(0);
  });

  it('treats tall ledges without walls as walls', () => {
    const cases: FieldSpec[] = [
      { height: F((f) => (f > 20 ? 0.8 : 0)) },
      { height: F((f) => (f > 20 ? 12 : 0)) },
      { decks: [{ rect: [-50, -60, 50, -20], y: 1 }] },
    ];
    for (const c of cases) {
      const r = drive(c, { speed: 28 });
      r.run(2);
      expect(r.fwd()).toBeLessThan(20);
      expect(r.fwd()).toBeGreaterThan(18);
      expect(r.k.pos.y).toBeCloseTo(0);
      expect(r.count('wallHit')).toBe(1);
      expect((r.sim.eventLog.find((e) => e.type === 'wallHit') as any).normal.z).toBeCloseTo(1, 1);
    }
    // Also while falling past it.
    const a = drive({ height: F((f) => (f < 15 ? 0 : f < 28 ? -10 : 5)) }, { speed: 25 });
    a.run(3);
    expect(a.k.pos.y).toBe(-10);
    // Glancing contact slides along.
    const g = drive({ decks: [{ rect: [4, -300, 40, 50], y: 1 }] }, { speed: 25, heading: -0.3 });
    g.run(2.5);
    expect(g.k.pos.x).toBeLessThan(4);
    expect(g.fwd()).toBeGreaterThan(45);
  });

  it('refuses slopes too steep to climb', () => {
    const r = drive({ height: F((f) => Math.max(0, f - 20) * 1.6), flatNormals: true }, { speed: 28 });
    r.run(3);
    expect(r.k.pos.y).toBeLessThan(1);
    expect(r.fwd()).toBeLessThan(21);
    const o = drive({ height: F((f) => Math.max(0, f - 20) * 1.6) }, { speed: 28, heading: 1 });
    o.run(4);
    expect(o.k.pos.y).toBeLessThan(1);
  });

  it('catches air over a crest at speed only', () => {
    const height = F((f) => (f < 30 ? Math.max(0, f) * 0.15 : Math.max(-20, 4.5 - (f - 30) * 0.35)));
    const fast = drive({ height }, { speed: 28, at: [0, 0, 0] });
    let gap = 0;
    fast.run(2, () => { gap = Math.max(gap, fast.k.pos.y - height(0, fast.k.pos.z)!); });
    expect(fast.count('takeoff')).toBe(1);
    expect(gap).toBeGreaterThan(0.5);
    fast.run(2);
    expect(fast.k.airborne).toBe(false);
    const slow = drive({ height }, { speed: 8, at: [0, 3.75, -25] });
    slow.run(2, () => { slow.k.speed = 8; });
    expect(slow.fwd()).toBeGreaterThan(35);
    expect(slow.count('takeoff')).toBe(0);
  });

  it('does not skip thin poles, thin walls or corners at expert speed', () => {
    const go = (solids: Solid[], heading = 0) => {
      const r = drive({ solids }, { heading });
      setClass(r.h, 1.5);
      r.k.speed = 60;
      r.run(1);
      return r;
    };
    const pole = go([{ pole: [0.05, -25, 0.05] }]);
    expect(pole.count('wallHit')).toBe(1);
    const wall = go([{ box: [-50, -25.02, 50, -25] }], 0.1);
    expect(wall.fwd()).toBeLessThan(25);
    const corner = go([{ box: [0.2, -60, 30, -25] }]);
    expect(corner.count('wallHit')).toBe(1);
    const inside = go([{ box: [-60, -25.1, 20, -25] }, { box: [10, -25, 10.1, 60] }], -0.35);
    expect(inside.k.pos.x).toBeLessThan(10);
    expect(inside.fwd()).toBeLessThan(25);
  });

  it('handles speed spikes by sub-stepping', () => {
    const r = drive({ solids: [{ box: [-50, -10.05, 50, -10] }] });
    r.k.speed = 300;
    r.sim.step(1);
    r.k.pos.z = -9; r.k.speed = 300;
    r.run(0.05);
    expect(r.fwd()).toBeLessThan(10);
  });

  it('keeps to its layer on bridges and in tunnels', () => {
    const spec: FieldSpec = { height: F((f) => (f > 40 && f < 60 ? -3 : 0)), decks: [{ rect: [-6, -100, 6, -10], y: (_x, z) => Math.min(6, (-z - 10) * 0.3, (100 + z) * 0.3) }] };
    const over = drive(spec, { speed: 20 });
    over.run(2.4);
    expect(over.k.pos.y).toBeCloseTo(6, 1);
    const under = drive({ decks: [{ rect: [-40, -60, 40, -20], y: 3 }], solids: [{ box: [-8, -60, -7, -20], y1: 3 }, { box: [7, -60, 8, -20], y1: 3 }] }, { speed: 25 });
    under.run(3, () => expect(under.k.pos.y).toBe(0));
    expect(under.fwd()).toBeGreaterThan(65);
    const lower: FieldSpec = { decks: [{ rect: [-500, -500, 500, 500], y: 5 }, { rect: [-8, -200, 8, 20], y: -6 }] };
    lower.height = () => null;
    const tunnel = drive(lower, { speed: 25, at: [0, -6, 0] });
    tunnel.run(3, () => expect(tunnel.k.pos.y).toBe(-6));
  });

  it('survives a steep drop', () => {
    const r = drive({ height: F((f) => (f > 20 ? -40 : 0)) }, { speed: 25 });
    r.run(4);
    expect(r.k.pos.y).toBe(-40);
    expect(r.count('land')).toBe(1);
    expect(r.count('fall')).toBe(0);
  });

  it('frees karts spawned inside geometry', () => {
    const sunk = drive({ height: () => 2 }, { at: [0, 1.4, 0] });
    expect(sunk.k.pos.y).toBe(2);
    expect(sunk.k.mode).toBe('ground');
    const buried = drive({ height: () => 20 }, { at: [0, 0, 0] });
    expect(buried.k.pos.y).toBe(20);
    const wall = drive({ solids: [{ box: [0, -10, 20, 10] }] }, { at: [0.4, 0, 0] });
    expect(wall.k.pos.x).toBeLessThan(-0.85);
    wall.sim.teleport(0, { pos: { x: 0.3, y: 0, z: 5 }, heading: 0 });
    expect(wall.k.pos.x).toBeLessThan(-0.85);
  });

  it('respawns nearby when driving into an unloaded tile', () => {
    const loaded = new Set([0, 1]);
    const r = drive({ height: F((f) => (loaded.has(Math.floor((f + 20) / 64)) ? 0 : null)) }, { speed: 25 });
    r.run(5.4);
    expect(r.k.mode).toBe('respawn');
    expect(r.count('fall')).toBe(1);
    r.sim.setInput(0, { throttle: 0 });
    r.run(3, () => r.sim.setInput(0, { brake: r.k.mode === 'ground' && r.k.speed > 1 ? 1 : 0 }));
    expect(r.k.mode).toBe('ground');
    expect(Math.abs(r.k.pos.x)).toBeLessThan(3);
    expect(r.fwd()).toBeGreaterThan(70);
    expect(r.fwd()).toBeLessThan(108 - 5);
    // If the remembered tile is gone too, find other ground.
    loaded.clear(); loaded.add(0);
    terrainState(r.h).safe.push({ x: 0, y: 0, z: -50, heading: 0 });
    r.sim.controller.respawn(r.k, r.sim);
    expect(r.fwd()).toBeLessThan(44);
  });

  it('prefers a nearby respawn offered by the runtime', () => {
    const r = drive({});
    (r.tr as any).respawnNear = () => ({ pos: { x: 10, y: 0, z: -10 }, heading: 1 });
    const sim = new RaceSim(r.tr, createHandlingController(), [], { kartCount: 1 });
    sim.controller.respawn(sim.karts[0], sim);
    expect(sim.karts[0].pos.x).toBe(10);
    expect(sim.karts[0].heading).toBe(1);
  });

  it('does not auto-recover while pushing a wall', () => {
    const r = drive({ solids: [{ box: [-20, -10, 20, -3] }] });
    r.run(8);
    expect(r.k.mode).toBe('ground');
    expect(r.count('stuck') + r.count('respawn')).toBe(0);
  });

  it('defaults in-city bounds to the area the world covers', () => {
    const kept = world.bounds;
    try {
      world.extendBounds({ minX: kept.minX - 500, maxX: kept.maxX, minZ: kept.minZ, maxZ: kept.maxZ });
      const r = drive({}, { def: { inCity: true, params: { terrain: true } } });
      expect(terrainOptions(r.sim)?.bounds).toEqual(world.bounds);
    } finally {
      world.bounds = kept;
    }
  });

  it('holds karts inside world bounds', () => {
    const bounds = { minX: -100, maxX: 100, minZ: -60, maxZ: 100 };
    const r = drive({}, { def: { params: { bounds } }, speed: 28 });
    r.run(4);
    expect(r.fwd()).toBeLessThan(60);
    expect(r.count('wallHit')).toBe(1);
    r.sim.teleport(0, { pos: { x: 500, y: 0, z: 0 }, heading: 0 });
    expect(r.k.pos.x).toBeLessThan(100);
  });

  it('recovers control after a knock', () => {
    const r = drive({}, { speed: 20 });
    r.sim.controller.applyHit(r.k, { kind: 'tumble', source: 'x', duration: 0.5 }, r.sim);
    r.run(1);
    expect(r.k.mode).toBe('ground');
    expect(Number.isFinite(r.k.pos.y)).toBe(true);
  });

  it('restores deterministically', () => {
    const r = drive({ height: F((f, x) => Math.floor(f / 7) % 2 * 0.25 + Math.sin(x / 10)) }, { speed: 25 });
    r.sim.setInput(0, { steer: 0.1 });
    r.run(1.01);
    const snap = r.sim.snapshot();
    r.run(2);
    const end = r.sim.snapshot();
    r.sim.restore(snap);
    r.run(2);
    expect(r.sim.snapshot()).toEqual(end);
  });

  it('keeps per-tick queries low', () => {
    const r = drive({ height: F((f) => Math.sin(f / 20)), flatNormals: true }, { speed: 28 });
    r.prov.calls.ground = r.prov.calls.wall = 0;
    r.run(5);
    expect(r.prov.calls.ground / 600).toBeLessThan(3.5);
    expect(r.prov.calls.wall / 600).toBeLessThan(1.5);
  });
});
