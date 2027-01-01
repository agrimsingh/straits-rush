import { describe, expect, it } from 'vitest';
import { createFallbackController } from '../fallback/controller';
import { createRace } from '../registry';
import type { StepHooks } from '../sim';
import type { KartState } from '../types';
import { corePose, type SpecRuntime } from './adapter';
import { defineTrack, makeSurfaceHit } from './index';
import zones from './zones.hook';

const def = defineTrack({ id: 'gl', name: 'gl', closed: false, inCity: false, start: 60, boostPads: [],
  main: [[0, 34, 0], [0, 34, -250], [0, 4, -700], [0, 4, -1000]], glides: [{ from: 250, to: 680, halfWidth: 20 }] });

/** Stand-in for a controller with glide guidance: holds height and turns at a constant rate. */
function flight(turn: number) {
  let live = false, held = 0;
  const pilot: StepHooks = { id: 'pilot', slot: 'ai', order: 10,
    init(sim) { sim.services.handling = { tuning: { glideGuide: { enabled: 1 }, traversal: { enabled: true, glide: {} } }, state: () => undefined }; },
    input(sim) { sim.setInput(0, { throttle: 1, steer: 0 }); },
  };
  const ctl = createFallbackController(), step = ctl.step.bind(ctl);
  ctl.step = (k: KartState, f, dt, sim) => {
    step(k, f, dt, sim);
    if (live) { k.heading += turn * dt; k.vel.y = -2; k.pos.y = held; k.speed = 28; k.mode = 'glide'; }
  };
  const sim = createRace({ track: def, controller: ctl, hooks: [pilot, zones], config: { kartCount: 1, items: false, skipCountdown: true } });
  const rt = sim.track as SpecRuntime, g = rt.track.data.glides[0];
  const put = (s: number, y?: number) => {
    const p = corePose(rt.track.poseAt(0, s));
    p.pos.y = y ?? g.flightY + g.flightSlope * (s - g.s0);
    held = p.pos.y;
    sim.teleport(0, p);
  };
  return { sim, rt, g, k: sim.karts[0], put, fly: (on: boolean) => { live = on; } };
}

describe('guided glide safety net', () => {
  it('leaves gliders inside the corridor alone', () => {
    const r = flight(0);
    r.put(300); r.fly(true);
    r.sim.stepSeconds(2);
    expect(Math.abs(r.k.lateral)).toBeLessThan(0.1);
    expect(Math.abs(r.k.heading)).toBeLessThan(1e-6);
    expect(r.k.ext.track.fly).toBe(0);
  });
  it('turns an escaping glider back at the edge', () => {
    const r = flight(0.8);
    r.put(280); r.fly(true);
    let worst = 0;
    for (let i = 0; i < 100; i++) { r.sim.step(6); worst = Math.max(worst, Math.abs(r.k.lateral)); }
    expect(worst).toBeGreaterThan(15);
    expect(worst).toBeLessThan(r.g.halfWidth + 12);
  });
  it('lifts a kart off the carrier floor and hands it back', () => {
    const r = flight(0);
    const p = r.rt.track.pointAt(0, 350, 8), hit = makeSurfaceHit();
    r.rt.track.ground(p.x, p.y + 20, p.z, 1, hit, r.rt.carry);
    r.sim.teleport(0, { pos: { x: p.x, y: hit.y, z: p.z }, heading: 0 });
    r.sim.step(6);
    expect(r.k.ext.track.rescue).toBe(true);
    for (let i = 0; i < 60 && r.k.ext.track.fly; i++) r.sim.step(6);
    expect(r.k.ext.track.fly).toBe(0);
    expect(r.k.airborne).toBe(true);
    expect(r.k.s).toBeLessThan(r.g.s1 - 40);
    expect(Math.abs(r.k.pos.y - (r.g.flightY + r.g.flightSlope * (r.k.s - r.g.s0)))).toBeLessThan(4);
  });
});
