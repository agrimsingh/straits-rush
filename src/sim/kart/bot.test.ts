import { describe, expect, it } from 'vitest';
import { createBot, type BotOptions } from './bot';
import { placeKart } from './kart';
import { createSession, stepSession } from './session';
import { flatWorld } from './test-world';
import { forwardOf, leftOf, SIM_HZ, type KartEvent, type Pose } from './types';

/** Stadium track: two straights joined by left-hand hairpins of radius r. */
function stadium(r: number, len: number, sign: 1 | -1) {
  const arc = Math.PI * r;
  const L = 2 * (arc + len);
  const centre = (s: number): Pose => {
    s = ((s % L) + L) % L;
    const half = arc + len;
    const back = s >= half;
    const u = back ? s - half : s;
    let x = 0, z = -u, h = 0;
    if (u > len) {
      h = (u - len) / r;
      x = -r + r * Math.cos(h);
      z = -len - r * Math.sin(h);
    }
    if (back) [x, z, h] = [-2 * r - x, -len - z, h + Math.PI];
    return { x: x * sign, y: 0, z, heading: h * sign };
  };
  const world = flatWorld();
  world.poseAt = (s, off) => {
    const c = centre(s), l = leftOf(c.heading);
    return { ...c, x: c.x + l.x * off, z: c.z + l.z * off };
  };
  world.probe = (x, _y, z) => {
    let best = 0, bd = Infinity;
    for (let step = 8, lo = 0, hi = L, pass = 0; pass < 3; pass++, step /= 16, lo = best - step * 16, hi = best + step * 16) {
      for (let s = lo; s < hi; s += step) {
        const c = centre(s), d = (c.x - x) ** 2 + (c.z - z) ** 2;
        if (d < bd) [bd, best] = [d, s];
      }
    }
    const c = centre(best), l = leftOf(c.heading), f = forwardOf(c.heading);
    const along = (x - c.x) * f.x + (z - c.z) * f.z;
    return { s: (((best + along) % L) + L) % L, length: L, offset: (x - c.x) * l.x + (z - c.z) * l.z, halfWidth: 10, heading: c.heading, centre: c };
  };
  return { world, L };
}

function run(o: BotOptions, sign: 1 | -1, seconds = 16) {
  const { world } = stadium(32, 150, sign);
  const s = createSession(world, [{ x: 0, y: 0, z: 0, heading: 0 }], { freeBoost: true });
  const k = s.karts[0];
  placeKart(k, { x: 0, y: 0, z: 0, heading: 0 }, 26);
  const bot = createBot(o);
  const events: KartEvent[] = [];
  for (let i = 0; i < seconds * SIM_HZ; i++) {
    stepSession(s, [bot.drive(k, world)]);
    events.push(...s.events);
  }
  return { events, k };
}

describe('test bot', () => {
  it.each([1, -1] as const)('drifts both ways for a boost (sign %i)', (sign) => {
    const ends = run({}, sign).events.filter((e) => e.type === 'driftEnd');
    expect(ends.length).toBeGreaterThan(0);
    for (const e of ends) expect(e.level).toBeGreaterThanOrEqual(2);
  });

  it('uses item boost only when asked and stays deterministic', () => {
    const items = (ev: KartEvent[]) => ev.filter((e) => e.type === 'boostStart' && e.source === 'item').length;
    const a = run({ itemBoost: 6, drift: false }, 1, 8);
    expect(items(a.events)).toBeGreaterThan(0);
    expect(run({ itemBoost: 6, drift: false }, 1, 8).k).toEqual(a.k);
    expect(items(run({ drift: false }, 1, 8).events)).toBe(0);
  });
});
