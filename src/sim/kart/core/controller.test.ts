import { describe, expect, it } from 'vitest';
import { createController } from '../../registry';
import { RaceSim, type RaceConfig, type StepHooks } from '../../sim';
import { createFallbackTrack } from '../../fallback/track';
import { greybox } from '../../fallback/greybox';
import { fallbackAi, fallbackItems, fallbackRace } from '../../fallback/hooks';
import type { TrackDef } from '../../trackTypes';
import controller from '../controller';
import { setClass } from '../kart';
import { tuning } from '../tuning';
import { createHandlingController, type HandlingService } from './controller';
import { bumpShown, type BumpLog } from './event-filter';
import { registerSetupHook } from './hooks';
import { surfaceKind, type TrackWorld } from './track-adapter';

const straight = (o: Partial<TrackDef> = {}): TrackDef => ({
  id: 'straight', name: 'Straight', layout: 'sprint', laps: 1, killY: -40,
  main: { id: 'main', points: [0, 1, 2, 3, 4].map((i) => ({ x: 0, y: 0, z: -i * 200, width: 40, walls: 'none' as const })) },
  spawn: [{ pos: { x: 0, y: 0, z: 0 }, heading: 0 }],
  ...o,
});
function one(o: Partial<TrackDef> = {}, hooks: StepHooks[] = [], config: RaceConfig = {}) {
  const sim = new RaceSim(createFallbackTrack(straight(o)), controller(config), hooks, { kartCount: 1, skipCountdown: true, recordEvents: true, ...config });
  const svc = sim.services.handling as HandlingService;
  sim.setInput(0, { throttle: 1 });
  return { sim, k: sim.karts[0], svc, h: () => svc.state(0)!, ev: (type: string) => sim.eventLog.filter((e) => e.type === type) as any[] };
}
const zone = { sStart: 40, sEnd: 48 };

describe('handling controller', () => {
  it('is the discovered controller and mirrors state', () => {
    const a = new RaceSim(createFallbackTrack(straight()), createController(), [], { kartCount: 1 });
    expect(a.karts[0].ext.handling).toBeDefined();
    const { sim, k, h, ev } = one();
    sim.stepSeconds(2);
    expect(k.speed).toBeGreaterThan(20);
    expect(k.pos).toEqual(h().pos);
    sim.setInput(0, { steer: 1, drift: true });
    sim.stepSeconds(1.4);
    expect(k.drift.active).toBe(true);
    expect(k.drift.angle).toBeGreaterThan(0.1);
    expect(ev('hop')).toHaveLength(1);
    expect(ev('driftStart')[0].dir).toBe(1);
    expect(ev('driftLevel')[0].level).toBe(1);
    sim.setInput(0, { steer: 0, drift: false });
    sim.step(2);
    expect(ev('boost')[0]).toMatchObject({ source: 'drift', level: 1 });
    expect(k.boost.power).toBeCloseTo(1);
    expect(JSON.parse(JSON.stringify(h()))).toEqual(JSON.parse(JSON.stringify(k.ext.handling)));
  });

  it('exposes combo stats and class specs', () => {
    const { svc } = one();
    const [racer] = Object.keys(tuning.classes.racers);
    const [kart] = Object.keys(tuning.classes.karts);
    const stats = svc.statsFor(racer, kart);
    expect(Object.keys(stats)).toEqual(expect.arrayContaining(['topSpeed', 'accel', 'handling', 'grip', 'weight', 'drift', 'offroad', 'water', 'air']));
    expect(svc.classSpec('expert').speedScale).toBe(tuning.classes.speed.expert.speed);
    expect(svc.classSpec('nonsense').id).toBe('standard');
    const r = one({}, [], { speedClass: 'expert', racers: [{ stats }] });
    const s = r.h().stats;
    expect([s.topSpeed, s.mass, s.charge, s.boostDuration]).toEqual([stats.topSpeed, stats.weight, stats.drift, stats.boostDuration]);
    expect(r.h().cls).toEqual(svc.classSpec('expert').mods);
  });

  it('reports one slipstream episode across short gaps', () => {
    const r = one({}, [], { kartCount: 2 });
    const lead = r.sim.karts[1];
    const h = r.h(), l = r.svc.state(1)!;
    const run = (x: number, s: number) => {
      for (let i = 0; i < Math.round(s * 120); i++) {
        h.speed = l.speed = r.k.speed = lead.speed = 25;
        r.sim.setInput(1, { throttle: 1 });
        // Keep the leader 6 m ahead.
        lead.pos.x = l.pos.x = h.pos.x + x;
        lead.pos.z = h.pos.z - 6;
        l.pos.z = lead.pos.z;
        lead.heading = l.heading = 0;
        r.sim.step();
      }
    };
    run(0, 0.1);
    const states = () => r.ev('slipstream').filter((e) => e.kart === 0).map((e) => e.active);
    run(10, 0.6);
    expect(states()).toEqual([]);
    run(0, 0.5);
    run(10, 0.35);
    expect(h.drafting).toBe(false);
    run(0, 0.3);
    expect(states()).toEqual([true]);
    run(10, 1);
    expect(states()).toEqual([true, false]);
  });

  it('gives no pad boost driving against the course', () => {
    for (const [z, heading, n] of [[-30, 0, 1], [-58, Math.PI, 0]]) {
      const r = one({ boostPads: [{ id: 'p', shape: zone }] });
      r.sim.teleport(0, { pos: { x: 0, y: 0, z }, heading });
      r.k.speed = 20;
      r.sim.stepSeconds(1.2);
      expect(r.ev('boost').filter((e) => e.source === 'pad')).toHaveLength(n);
    }
  });

  it('holds back repeated light bumps only', () => {
    const log: BumpLog = {};
    expect(bumpShown(log, 1, 1.5, 0, tuning)).toBe(true);
    expect(bumpShown(log, 1, 1.5, 40, tuning)).toBe(false);
    expect(bumpShown(log, 2, 1.5, 40, tuning)).toBe(true);
    expect(bumpShown(log, 1, 8, 80, tuning)).toBe(true);
    expect(bumpShown(log, 1, 1.5, 400, tuning)).toBe(true);
  });

  it('pulls in external mutations', () => {
    const { sim, k, h } = one();
    k.pos.x = 3; k.heading = 0.2; k.speed = 20; k.coins = 15; k.assist = true;
    sim.step();
    expect(k.pos.x).toBeLessThan(3);
    expect(k.pos.x).toBeGreaterThan(2.9);
    expect(h().heading).toBeCloseTo(0.2);
    expect(k.speed).toBeGreaterThan(19);
    expect(k.coins).toBe(15);
    expect(h().assist).toBe(true);
  });

  it('maps stats and modifiers', () => {
    const { sim, k, h } = one({}, [{ id: 'm', preStep: (s) => { s.karts[0].mods.topSpeed = 0.5; } }], { racers: [{ stats: { weight: 1.3, drift: 1.1, grip: 1.2, offroad: 0.5 } }] });
    expect(h().stats).toMatchObject({ mass: 1.3, charge: 1.1 });
    expect(h().stats.traction).toBeCloseTo(0.6);
    sim.stepSeconds(5.5);
    expect(k.speed).toBeCloseTo(14, 0);
    expect(h().stats.topSpeed).toBe(1);
  });

  it('honours offroad, gravity and canDrive', () => {
    const top = (m: number) => {
      const r = one({}, [{ id: 'm', preStep: (s) => { s.karts[0].mods.offroad = m; } }]);
      r.sim.teleport(0, { pos: { x: 24, y: 0, z: 0 }, heading: 0 });
      r.sim.stepSeconds(5);
      expect(r.k.surface).toBe('grass');
      expect(r.k.offroad).toBe(1);
      return r.k.speed;
    };
    expect(top(0)).toBeGreaterThan(top(1) + 8);
    const fall = (g: number) => {
      const r = one({}, [{ id: 'm', preStep: (s) => { s.karts[0].mods.gravity = g; } }]);
      r.sim.teleport(0, { pos: { x: 0, y: 20, z: 0 }, heading: 0 });
      expect(r.k.airborne).toBe(true);
      r.sim.stepSeconds(0.5);
      return r.k.pos.y;
    };
    expect(fall(0.5)).toBeGreaterThan(fall(1) + 1);
    const r = one({}, [{ id: 'm', preStep: (s) => { s.karts[0].mods.canDrive = false; } }]);
    r.sim.stepSeconds(1);
    expect(r.k.speed).toBe(0);
  });

  it('runs registered setup hooks', () => {
    const off = registerSetupHook(({ state, config }) => setClass(state, config.speedClass === 'x' ? 0.8 : 1));
    const r = one({}, [], { speedClass: 'x' });
    off();
    expect(r.h().speedScale).toBe(0.8);
  });

  it('holds through the countdown and rewards a launch', () => {
    const { sim, k, ev } = one({}, [fallbackRace], { skipCountdown: false });
    sim.setInput(0, { throttle: 0 });
    sim.stepSeconds(1.35);
    sim.setInput(0, { throttle: 1 });
    sim.stepSeconds(1.5);
    expect(k.pos.z).toBe(0);
    sim.stepSeconds(0.5);
    expect(ev('rocketStart')).toEqual([expect.objectContaining({ quality: 'perfect' })]);
    expect(ev('boost')[0].source).toBe('start');
    expect(k.speed).toBeGreaterThan(5);
  });

  it('scales boost power and applies hits', () => {
    const { sim, k, h, ev } = one();
    const c = sim.controller;
    c.applyBoost(k, { duration: 1, power: 2, source: 'item' }, sim);
    expect(h().boostMult).toBeCloseTo(1 + 2 * (tuning.boost.itemMult - 1));
    expect(k.boost.power).toBeCloseTo(2);
    k.coins = 5;
    k.effects.push({ kind: 'shield', time: 1 });
    expect(c.applyHit(k, { kind: 'spinout', source: 't' }, sim)).toBe(false);
    expect(ev('hit')[0].blocked).toBe(true);
    k.effects = [{ kind: 'invincible', time: 1 }];
    expect(c.applyHit(k, { kind: 'spinout', source: 't' }, sim)).toBe(false);
    k.effects = [];
    expect(c.applyHit(k, { kind: 'spinout', source: 't', by: 3, duration: 0.8, coinsLost: 2 }, sim)).toBe(true);
    expect(h().mode).toBe('knocked');
    expect(k.effects[0]).toMatchObject({ kind: 'spinout', time: 0.8, byKart: 3 });
    expect(ev('hit')[2]).toMatchObject({ blocked: false, by: 3 });
    expect(ev('coin')).toEqual([expect.objectContaining({ total: 3, delta: -2 })]);
    sim.stepSeconds(1);
    expect(h().mode).toBe('ground');
    expect(k.effects).toHaveLength(0);
  });

  it('respects slow and noControl', () => {
    const { sim, k } = one();
    k.effects.push({ kind: 'noControl', time: 1 });
    sim.stepSeconds(0.5);
    expect(k.speed).toBe(0);
    k.effects = [{ kind: 'slow', time: 9, strength: 0.5 }];
    sim.stepSeconds(5);
    expect(k.speed).toBeLessThan(14.5);
    expect(k.speed).toBeGreaterThan(12);
  });

  it('respawns at once when asked, and carries on manual recovery', () => {
    const { sim, k, ev } = one();
    sim.stepSeconds(1);
    k.speed = 22;
    const p = { pos: { x: 2, y: 0, z: -100 }, heading: 0 };
    sim.controller.respawn(k, sim, p);
    expect(k.pos).toEqual(p.pos);
    expect(k.speed).toBe(0);
    expect(ev('respawn')).toHaveLength(1);
    sim.stepSeconds(2);
    sim.setInput(0, { respawn: true });
    sim.step(3);
    expect(k.mode).toBe('respawn');
    expect(k.respawnTime).toBeGreaterThan(1);
    sim.setInput(0, { respawn: false });
    sim.stepSeconds(tuning.recovery.duration + 0.1);
    expect(k.mode).toBe('ground');
    expect(ev('respawn')).toHaveLength(2);
  });

  it('uses pad and ramp zones on flat ground', () => {
    const { sim, k, h, ev } = one({ boostPads: [{ id: 'b', shape: zone, duration: 0.5, power: 0.5 }], ramps: [{ id: 'r', shape: { sStart: 100, sEnd: 105 }, launch: 9 }] });
    k.speed = 25;
    sim.stepSeconds(1.7);
    expect(ev('boost')).toHaveLength(1);
    expect(ev('boost')[0]).toMatchObject({ source: 'pad', duration: 0.5 });
    expect(ev('boost')[0].power).toBeCloseTo(0.5);
    while (!k.airborne) sim.step();
    expect(h().trickWindow).toBeGreaterThan(0);
    expect(-k.pos.z).toBeGreaterThan(104);
    sim.stepSeconds(1.5);
    expect(ev('takeoff')).toHaveLength(1);
    expect(ev('land')[0].airTime).toBeGreaterThan(0.5);
  });

  it('maps surfaces, water, falls and open layouts', () => {
    expect(surfaceKind('mud', 0)).toBe('road');
    expect(surfaceKind('mud', 1)).toBe('sand');
    expect(surfaceKind('boost', 0)).toBe('boostPad');
    const { sim, k, ev, svc } = one({ water: [{ id: 'w', shape: { sStart: 20, sEnd: 60 }, y: 0.1 }] });
    k.speed = 25;
    sim.stepSeconds(1.5);
    expect(k.mode).toBe('water');
    expect(ev('splash')).toHaveLength(1);
    expect(svc.world(0)!.probe!(0, 0, -30)!.s).toBeCloseTo(30, 0);
    expect(svc.world(0)!.waterAt(0, 0, -30)!.zoneId).toBe('w');
    const d = one({ water: [{ id: 'd', shape: { sStart: 20, sEnd: 60 }, y: 0.1, drivable: false }] });
    d.k.speed = 25;
    d.sim.stepSeconds(1.2);
    expect(d.ev('fall')).toHaveLength(1);
    expect(d.k.mode).toBe('respawn');
    expect(one({ layout: 'open' }).svc.world(0)!.probe).toBeUndefined();
  });

  it('exposes rails, glide zones and wall zones and runs custom moves', () => {
    const def = straight({
      rails: [{ id: 'r1', points: [{ x: 0, y: 1, z: -10 }, { x: 0, y: 1, z: -90 }] }],
      glideZones: [{ id: 'g', shape: zone }],
      wallRides: [{ id: 'wr', shape: { sStart: 0, sEnd: 100 }, side: 'left', height: 6 }],
    });
    def.main.points.forEach((p) => { p.walls = 'both'; p.width = 20; });
    let seen = 0;
    const c = createHandlingController({}, {
      fieldMoves: [{ name: 'f', step: (s) => { seen++; s.karts[0].drafting = true; s.karts[0].draftCharge = 0.5; } }],
      moves: [{ name: 'm', step(k, _i, ctx) {
        const w = ctx.world as TrackWorld;
        if (k.tick === 1) {
          expect(w.nearestRail!(0, 1, -20, 2)!.id).toBe(0);
          expect(w.railAt!(0, 30)!.s).toBeCloseTo(30);
          const out = [{ nx: 0, nz: 0, depth: 0, rideable: false }];
          expect(w.walls(-9.5, 0, -20, 0.9, out)).toBe(1);
          expect(out[0].rideable).toBe(true);
          w.walls(9.5, 0, -20, 0.9, out);
          expect(out[0].rideable).toBe(false);
          const g = w.ground(0, 0, -44, 0.8, { y: 0, normal: { x: 0, y: 1, z: 0 }, surface: 'road', ramp: false, launch: 0 });
          expect(g!.surface).toBe('glidePad');
        }
        return false;
      }, after(k, _i, ctx) {
        if (k.tick === 2) {
          ctx.world.railAt!(0, 5);
          k.mode = 'rail'; k.ext.railS = 5;
          ctx.events.push({ type: 'railStart', kart: k.id, tick: k.tick, value: 0, level: 0, source: 'none', pos: { ...k.pos } });
        }
      } }],
    });
    const sim = new RaceSim(createFallbackTrack(def), c, [], { kartCount: 1, recordEvents: true });
    sim.step(2);
    expect(seen).toBe(2);
    expect(sim.karts[0]).toMatchObject({ mode: 'rail', attachment: 'r1', railS: 5, slipstream: 0.5 });
    c.applyHit(sim.karts[0], { kind: 'tumble', source: 'x' }, sim);
    expect(sim.eventLog.map((e) => e.type)).toEqual(expect.arrayContaining(['slipstream', 'railStart', 'hit', 'railEnd']));
  });

  it('continues identically after a snapshot restore', () => {
    const mk = () => new RaceSim(createFallbackTrack(greybox), controller({}), [fallbackRace, fallbackAi, fallbackItems], { seed: 4, recordEvents: true });
    const a = mk();
    // Line karts up with the pad and ramp.
    a.stepSeconds(4);
    a.karts.forEach((k, i) => { a.teleport(i, { pos: a.track.pointAt(280 + i * 3, (i % 3) - 1), heading: a.track.sampleAt(280).heading }); k.speed = 26; });
    a.stepSeconds(0.5);
    const snap = a.snapshot();
    const n = a.eventLog.length;
    a.stepSeconds(3);
    const end = a.snapshot();
    a.restore(snap);
    a.stepSeconds(3);
    expect(a.snapshot()).toEqual(end);
    const b = mk();
    b.restore(snap);
    b.eventLog.length = 0;
    b.stepSeconds(3);
    expect(b.snapshot()).toEqual(end);
    expect(a.eventLog.slice(n, n + b.eventLog.length)).toEqual(b.eventLog);
  });
});
