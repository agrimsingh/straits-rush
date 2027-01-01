import { describe, expect, it } from 'vitest';
import { createBot, createKart, createSession, placeKart, SIM_HZ, stepSession, tuning, wrapAngle } from '../../../sim/kart';
import { buildGreybox } from '../layout';
import { KartInterp } from './interp';
import { FixedStepper } from './loop';
import { gridFor, makeRival, RaceTracker } from './race';

describe('stage core', () => {
  it('steps exactly 120 ticks over 60 frames and caps long stalls', () => {
    const s = new FixedStepper();
    let n = 0;
    for (let i = 0; i < 60; i++) s.step(1 / 60, () => n++);
    expect(n).toBe(120);
    expect(s.step(30, () => {}, true)).toBeLessThanOrEqual(tuning.stage.maxTicksPerFrame);
  });

  it('interpolates heading the short way and snaps teleports', () => {
    const k = createKart(0, { x: 0, y: 0, z: 0, heading: 3.1 });
    const it = new KartInterp(k);
    it.capture();
    k.heading = -3.1;
    k.pos.x = 0.2;
    const v = it.blend(0.5);
    expect(Math.abs(wrapAngle(v.heading - Math.PI))).toBeLessThan(1e-9);
    expect(v.pos.x).toBeCloseTo(0.1);
    placeKart(k, { x: 50, y: 0, z: 0, heading: 0 });
    expect(it.blend(0.5).pos.x).toBe(50);
  });

  it('starts mid-pack and counts a lap', () => {
    const { layout, world } = buildGreybox();
    const g = gridFor(layout.spawns, 5);
    expect(g.slots[0]).toBe(3);
    const s = createSession(world, g.spawns);
    const bots = g.spawns.map((_, i) => (i ? makeRival(g.slots[i], i - 1) : createBot()));
    const race = new RaceTracker(s);
    expect(race.racers[0].rank).toBe(4);
    expect(race.racers[0].dist).toBeLessThan(0);
    for (let t = 0; t < 120 * SIM_HZ && race.racers[0].lapsDone === 0; t++) {
      stepSession(s, s.karts.map((k, i) => bots[i].drive(k, world)));
      race.step();
    }
    expect(race.racers[0].lapsDone).toBe(1);
    expect(race.racers[0].bestLap).toBeGreaterThan(layout.ribbons[0].length / 45);
  }, 20000);
});
