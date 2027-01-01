import { describe, expect, it } from 'vitest';
import { buildLod } from '../_kit/kit';
import build from './build';
import { CONCERT, Shape } from './shape';
import meta from './meta';
import { zoneAt } from './zones';

describe('esplanade', () => {
  it('adds detail on high and ultra within budget', async () => {
    const def = { ...meta, ...build };
    const [mid, high, ultra] = [
      (await buildLod(def, 0, 'medium')).stats,
      (await buildLod(def, 0, 'high', 'high')).stats,
      (await buildLod(def, 0, 'high', 'ultra')).stats,
    ];
    expect(mid.tris).toBeLessThan(300_000);
    expect(high.tris).toBeGreaterThan(mid.tris * 1.15);
    expect(ultra.tris).toBeGreaterThan(high.tris * 1.1);
    expect(ultra.tris).toBeLessThan(600_000);
  }, 60_000);

  it('keeps the Concert Hall flank seen from Esplanade Drive free of seams', () => {
    const sh = new Shape(CONCERT);
    for (const h of [4, 8, 12]) {
      let prev: ReturnType<typeof zoneAt> | null = null;
      for (let u = 0; u < 0.9; u += 0.02) {
        const x = u * CONCERT.A, z = zoneAt(sh, [x, sh.base(x) + h, 18], [0.3, 0.4, 0.86]);
        if (prev) {
          expect(Math.abs(z.open - prev.open)).toBeLessThan(0.05);
          expect(Math.abs(z.dir - prev.dir)).toBeLessThan(5);
        }
        expect(z.yaw).toBeUndefined();
        prev = z;
      }
    }
  });
});
