import { describe, expect, it } from 'vitest';
import { ORIGIN, makeWorld, type WallSpec } from '../../../tools/handling/lib/fixtures';
import { findNonFinite, fuzz } from '../../../tools/handling/lib/fuzz';
import { cornerWorld } from '../../../tools/handling/lib/known-issues';
import { GAS, Rig, rng } from '../../../tools/handling/lib/rig';
import { DEG, applyBoost } from './kart';
import { defaultTuning } from './tuning';
import { defaultStats } from './types';

const t = defaultTuning();
/** Fastest plausible travel: a 1.5x speed class at full boost. */
const MAX = t.speed.topSpeed * 1.5 * Math.max(t.boost.itemMult, t.boost.padMult, t.boost.trickMult);

function launched(world: ReturnType<typeof makeWorld>, heading: number, speed: number, off = 0): Rig {
  const scale = Math.max(1, speed / t.speed.topSpeed);
  const r = new Rig(world, { speed, spawns: [{ ...ORIGIN, z: off, heading }] });
  r.k.speedScale = scale;
  applyBoost(r.k, 5, 'item', [], 0, r.t, 1);
  return r;
}

describe('robustness', () => {
  it.each([1, 2, 3])('stays finite and sane under seeded fuzz %i', (seed) => {
    let bad: string | null = null;
    let escaped = false;
    const modes = new Set<string>();
    const r = fuzz(seed, 40, {
      each: (q) => {
        for (const k of q.s.karts) {
          modes.add(k.mode);
          if (Math.abs(k.pos.x) > 61 || Math.abs(k.pos.z) > 61) escaped = true;
        }
        if (!bad && q.s.tick % 20 === 0) bad = findNonFinite(q.s.karts) ?? findNonFinite(q.s.events);
      },
    });
    expect(bad).toBeNull();
    expect(findNonFinite(r.s.karts)).toBeNull();
    expect(escaped).toBe(false);
    expect(modes.size).toBeGreaterThanOrEqual(3);
  });

  it('survives odd inputs', () => {
    for (const inp of [{ throttle: 1, brake: 1 }, { throttle: -1, brake: -1 }, { throttle: 0.5, brake: 1, steer: -3, drift: true }]) {
      expect(findNonFinite(new Rig(undefined, { speed: 20 }).run(3, inp).k)).toBeNull();
    }
  });

  it('two karts spawned on the same spot separate', () => {
    const r = new Rig(undefined, { spawns: [ORIGIN, ORIGIN] }).run(1, [GAS, GAS]);
    const [a, b] = r.s.karts;
    expect(findNonFinite(r.s.karts)).toBeNull();
    expect(Math.hypot(a.pos.x - b.pos.x, a.pos.z - b.pos.z)).toBeGreaterThan(t.bump.radius);
  });
});

describe('walls hold', () => {
  const speeds = [20, t.speed.topSpeed, MAX];

  it.each(speeds)('thin two-sided walls stop a kart at %f m/s', (v) => {
    const rand = rng(11);
    for (let i = 0; i < 40; i++) {
      const a = rand() * Math.PI;
      const ux = Math.cos(a);
      const uz = Math.sin(a);
      const c = 15 + rand();
      // Wall segment centred `c` metres ahead of the origin, the kart fired toward it.
      const cx = -uz * c;
      const cz = ux * c;
      const w = makeWorld({ segments: [{ x0: cx - ux * 400, z0: cz - uz * 400, x1: cx + ux * 400, z1: cz + uz * 400 }] });
      const heading = Math.atan2(-cx, -cz) + (rand() - 0.5) * 2.4;
      const r = launched(w, heading, v, rand() * 0.5);
      expect(r.until((q) => q.k.wallTime > 0, GAS, 2 + c / v / 0.36)).not.toBeNull();
      r.run(0.5);
      expect((r.k.pos.x - cx) * -uz + (r.k.pos.z - cz) * ux).toBeLessThan(0);
    }
  });

  it('a boxed arena contains karts fired in every direction', () => {
    const b = 20;
    const walls: WallSpec[] = [{ x: b, z: 0, nx: -1, nz: 0 }, { x: -b, z: 0, nx: 1, nz: 0 }, { x: 0, z: b, nx: 0, nz: -1 }, { x: 0, z: -b, nx: 0, nz: 1 }];
    for (let deg = 0; deg < 360; deg += 22.5) {
      const r = launched(makeWorld({ walls }), deg * DEG, MAX).run(4, { throttle: 1, steer: deg % 45 ? 0.7 : -0.3 });
      expect(Math.max(Math.abs(r.k.pos.x), Math.abs(r.k.pos.z))).toBeLessThan(b);
    }
  });

  it('reversing does not pass through', () => {
    const r = new Rig(makeWorld({ segments: [{ x0: -50, z0: 4, x1: 50, z1: 4 }] }), { speed: -t.speed.reverseSpeed }).run(3, { brake: 1 });
    expect(r.k.pos.z).toBeLessThan(4);
  });

  it('corners hold', () => {
    const r = launched(cornerWorld(), -Math.PI / 4 + 0.1, MAX).run(3);
    expect(r.k.pos.x).toBeLessThan(12);
    expect(r.k.pos.z).toBeGreaterThan(-12);
  });

  it('a pack shoving a kart against a thin wall does not push it through', () => {
    const w = makeWorld({ segments: [{ x0: 1.2, z0: -400, x1: 1.2, z1: 400 }] });
    const spawns = [0, 1, 2, 3].map((i) => ({ ...ORIGIN, x: -i * 2.2, z: i * 0.3, heading: i ? -0.9 : 0 }));
    const r = new Rig(w, { spawns, speed: spawns.map((s, i) => (i ? MAX : 5)), stats: spawns.map((_, i) => ({ ...defaultStats(), mass: i ? 3 : 0.5, topSpeed: i ? 1.9 : 1 })) });
    r.run(3, spawns.map(() => GAS));
    for (const k of r.s.karts) expect(k.pos.x).toBeLessThan(1.2);
  });
});
