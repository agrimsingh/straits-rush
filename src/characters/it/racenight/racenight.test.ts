import { describe, expect, it } from 'vitest';
import { trackOf } from '../../../sim/track';
import def from '../../../tracks/marina-night/track';
import { layout } from '../../../world/trackside/it/causeway-c/layout';
import { Caster, MIX, type Pose } from '../stands/layout';
import { benches, publishBenches } from './benches';
import { gather, seatAll, spotsOf } from './seat';

const poses: Pose[] = Array.from({ length: 60 }, (_, k) => {
  const g = Math.floor(k / 5), i = k % 5, sit = g < 9 ? 1 : 0;
  return { id: `g${g}-${i}`, who: `g${g}`, i, n: 5, u: i * 0.4, q: 0.4, sit, cls: g % 3, kind: 'grp', mo: 0, h: sit ? 1.3 : 1.75, hip: [0, 0.5, 0], neck: [0, 1, 0], piv: [[0, 0, 0], [0, 0, 0]], lods: [[0, 1], [0, 1], [0, 1]], old: 0 };
});
const t = trackOf(def)!;
const groups = layout(t, 'gallery', false).filter((g) => g.Y.tiers.length);

describe('full stands around the carousel', () => {
  it('records every run of seats the scattered spectators sit on', () => {
    const bowl = groups.find((g) => g.id === 'carousel')!;
    expect(bowl.Y.tiers.length).toBeGreaterThanOrEqual(10);
    for (const { Y } of groups) {
      const all = Y.tiers.flatMap((q) => q.benches);
      for (const f of Y.fans) {
        if (!f.seatHeight) continue;
        const near = all.some(({ a, b }) => {
          if (Math.abs(a[1] - f.pos.y) > 0.01) return false;
          const dx = b[0] - a[0], dz = b[2] - a[2], k = ((f.pos.x - a[0]) * dx + (f.pos.z - a[2]) * dz) / (dx * dx + dz * dz);
          return k > -0.2 && k < 1.2 && Math.hypot(a[0] + dx * k - f.pos.x, a[2] + dz * k - f.pos.z) < 0.05;
        });
        expect(near).toBe(true);
      }
    }
  });

  it('seats more people than before, facing the track', () => {
    const { id, Y, s0, s1 } = groups.find((g) => g.id === 'carousel')!;
    const B = { set: id, s0, s1, tiers: Y.tiers };
    const along = (x: number, y: number, z: number) => t.locateOn(0, x, y, z, (s0 + s1) / 2).s;
    const eye = (s: number): [number, number] => { const p = t.pointAt(0, s - 25, 0); return [p.x, p.z]; };
    const out = seatAll(B, new Caster(poses), MIX, along, eye);
    const people = out.flatMap((c) => c.people);
    expect(people.length).toBeGreaterThan(Y.fans.filter((f) => f.seatHeight).length * 1.8);
    expect(gather(Y.tiers).length).toBeLessThan(Y.tiers.length);
    for (const p of people.filter((_, i) => i % 50 === 0)) {
      const c = t.pointAt(0, along(p.x, p.y, p.z), 0);
      expect(-Math.sin(p.h) * (c.x - p.x) - Math.cos(p.h) * (c.z - p.z)).toBeGreaterThan(0);
      expect(Number.isFinite(p.gain) && p.gain > 0).toBe(true);
    }
    expect(spotsOf(Y.tiers[0]!, 5)).toEqual(spotsOf(Y.tiers[0]!, 5));
  });

  it('withdraws published seating', () => {
    const off = publishBenches({ set: 'x', s0: 0, s1: 1, tiers: [] });
    expect(benches.size).toBe(1);
    off();
    expect(benches.size).toBe(0);
  });
});
