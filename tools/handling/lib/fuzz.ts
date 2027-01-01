import { knockKart } from '../../../src/sim/kart/kart';
import { neutralInput, type KartInput } from '../../../src/sim/kart/types';
import type { Tuning } from '../../../src/sim/kart/tuning';
import { obstacleWorld } from './fixtures';
import { Rig, rng } from './rig';

/** Path of the first non-finite number inside `v`, or null. */
export function findNonFinite(v: unknown, path = ''): string | null {
  if (typeof v === 'number') return Number.isFinite(v) ? null : path || 'value';
  if (v && typeof v === 'object') {
    for (const k in v) {
      const x = (v as Record<string, unknown>)[k];
      if (typeof x === 'number' ? Number.isFinite(x) : !x || typeof x !== 'object') continue;
      const hit = findNonFinite(x, path ? `${path}.${k}` : k);
      if (hit) return hit;
    }
  }
  return null;
}

/** Several karts mashing random inputs in the obstacle world. */
export function fuzz(seed: number, seconds: number, o: { karts?: number; tuning?: Tuning; each?: (r: Rig) => void } = {}): Rig {
  const rand = rng(seed);
  const n = o.karts ?? 4;
  const rig = new Rig(obstacleWorld(), {
    tuning: o.tuning, countdown: 2.5,
    spawns: Array.from({ length: n }, (_, i) => ({ x: (i % 2) * 2.5 - 1, y: 0, z: Math.floor(i / 2) * 3, heading: (rand() - 0.5) * 0.5 })),
    stats: Array.from({ length: n }, () => ({ topSpeed: 0.95 + rand() * 0.1, accel: 0.8 + rand() * 0.4, handling: 0.85 + rand() * 0.3, mass: 0.6 + rand(), traction: 0.8 + rand() * 0.4, charge: 0.9 + rand() * 0.2 })),
  });
  const cur = rig.s.karts.map(() => neutralInput());
  const left = rig.s.karts.map(() => 0);
  rig.s.karts[n - 1].assist = true;
  rig.onStep = o.each;
  for (let t = 0; t < seconds * 120; t++) {
    for (let i = 0; i < n; i++) {
      if (left[i]-- > 0) continue;
      left[i] = 5 + Math.floor(rand() * 150);
      const c: KartInput = cur[i];
      c.throttle = rand() < 0.8 ? (rand() < 0.7 ? 1 : rand()) : 0;
      c.brake = rand() < 0.15 ? rand() : 0;
      c.steer = rand() < 0.3 ? Math.sign(rand() - 0.5) : rand() * 2 - 1;
      c.pitch = rand() * 2 - 1;
      c.drift = rand() < 0.55;
      c.useItem = rand() < 0.2;
      c.recover = rand() < 0.01;
    }
    const k = rig.s.karts[Math.floor(rand() * n)];
    if (rand() < 0.002) knockKart(k, 1, rig.s.events, rig.t);
    if (rand() < 0.001) k.invulnTime = 3;
    rig.step(...cur);
  }
  return rig;
}
