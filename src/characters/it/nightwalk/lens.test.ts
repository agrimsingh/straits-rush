import { describe, expect, it } from 'vitest';
import type { City } from '../../../world/crowds/sim/city';
import { PAVED } from '../../../world/crowds/sim/raster';
import { AREAS } from './areas';
import { Extras, quayLane } from './extras';
import { Lens } from './lens';

describe('keeping walkers off the lens', () => {
  const lens = new Lens(); lens.set(0, 5.65, 0, 0, -1);
  it('guards the patch ahead of an eye-level camera only', () => {
    expect(lens.crowds(0, 4, -3)).toBe(true);
    expect(lens.crowds(4, 4, -2)).toBe(false);
    expect(lens.crowds(0, 4, 2)).toBe(false);
    expect(lens.crowds(0, 4, -12)).toBe(false);
    expect(lens.crowds(0, -20, -2)).toBe(false);
  });
  it('moves a walker out of the patch and keeps them in sight', () => {
    const o = { x: 0, z: 0 };
    expect(lens.aside(0.5, 4, -3, 0, () => true, o)).toBe(true);
    expect(lens.crowds(0.5 + o.x, 4, -3 + o.z)).toBe(false);
    expect(-3 + o.z).toBeLessThan(0);
    expect(lens.aside(0.5, 4, -3, 0, () => false, o)).toBe(false);
  });
  it('starts Boat Quay strollers clear of the camera', () => {
    const city = { tiles: new Map(), tileAt: () => ({}), cell: () => PAVED, floor: () => 4 } as unknown as City;
    const X = new Extras(), e = quayLane(() => 4), L = new Lens();
    X.follow(city, AREAS.find((a) => a.id === 'boat-quay')!, -405, -540, 1, () => false);
    expect(X.strolling).toBe(true);
    for (let s = 20; s < e.len - 20; s += 15) {
      const f = e.at(s); L.set(f.x, 5.65, f.z, f.tx, f.tz);
      X.clear(s, L); X.update(s);
      const b = X.buf;
      for (let i = 0; i < b.count; i++) if (b.speed[i]! > 0) expect(L.crowds(b.x[i]!, b.y[i]!, b.z[i]!)).toBe(false);
    }
  });
});
