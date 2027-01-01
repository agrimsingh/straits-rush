import { describe, expect, it } from 'vitest';
import { createRace } from '../registry';
import type { StepHooks } from '../sim';
import { corePose } from './adapter';
import { defineTrack, trackOf } from './index';
import zones from './zones.hook';

const gas: StepHooks = { id: 'gas', slot: 'ai', order: 10, input(sim) { sim.setInput(0, { throttle: 1, brake: 0, steer: 0 }); } };
const def = defineTrack({ id: 'c', name: 'c', inCity: false, boostPads: [], defaults: { width: 16 }, main: [[0, 0], [0, -200], [-150, -350], [0, -500], [0, -900], [400, -900], [400, 100], [0, 100]],
  boostStrips: [{ from: 750, to: 950 }],
  branches: [{ id: 'cut', kind: 'boost', from: 150, to: 680, points: [[0, -250], [0, -450]], defaults: { width: 12 }, ranges: [{ from: 100, to: 260, surface: 'grass' }] }] });
const t = trackOf(def)!;
const race = (speedClass: string, classBalance = true) => createRace({ track: def, hooks: [gas, zones], config: { kartCount: 1, items: false, skipCountdown: true, speedClass, options: { classBalance } } });

describe('boost cuts across classes', () => {
  it('balances only boost branches', () => {
    expect(t.data.paths[1].branch!.classBalance).toBe(true);
  });
  it('makes braking and boost reach cover similar distances', () => {
    const measure = (cls: string, bal: boolean, boost: boolean) => {
      const sim = race(cls, bal), k = sim.karts[0];
      sim.teleport(0, corePose(t.poseAt(1, 110)));
      const top = sim.controller.topSpeed?.(k, sim) ?? 28;
      k.speed = top;
      if (boost) sim.controller.applyBoost(k, { duration: 1.5, source: 'item' }, sim);
      const p0 = { ...k.pos };
      let dist = 0;
      while (dist < 60 && (boost ? k.boost.time > 0 : k.speed > top * 0.7)) { sim.step(1); dist = Math.hypot(k.pos.x - p0.x, k.pos.z - p0.z); }
      return { dist, native: !!sim.services.handling };
    };
    const std = measure('standard', true, false);
    if (!std.native) return;
    for (const boost of [false, true]) {
      const ref = measure('standard', true, boost).dist;
      expect(measure('standard', false, boost).dist).toBe(ref);
      const off = measure('expert', false, boost).dist, on = measure('expert', true, boost).dist;
      expect(Math.abs(on - ref)).toBeLessThan(Math.abs(off - ref) * 0.5);
    }
  });
});

describe('strip direction', () => {
  it('ignores karts driving backwards', () => {
    for (const back of [false, true]) {
      const sim = race('standard'), k = sim.karts[0];
      const p = corePose(t.poseAt(0, 850));
      if (back) p.heading += Math.PI;
      sim.teleport(0, p); k.speed = 15;
      sim.stepSeconds(0.5);
      expect(k.boost.time > 0).toBe(!back);
    }
  });
});
