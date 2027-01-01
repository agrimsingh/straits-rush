import { describe, expect, it } from 'vitest';
import { fogSplit } from './compact';
import { LOW_TONE, treeTone } from './treeTone';

const unpack = (c: number) => [(c % 16) / 7 - 1, Math.floor(c / 16) / 3 - 1];

describe('tree tone', () => {
  it('varies around neutral and stays in range', () => {
    let h = 0, s = 0, n = 0;
    const seen = new Set<number>();
    for (let x = -600; x < 600; x += 9) for (let z = -600; z < 600; z += 11) {
      const c = treeTone(x, z), [a, b] = unpack(c);
      if (c < 0 || c > 127 || Math.abs(a) > 1 || Math.abs(b) > 1) throw new Error(`bad tone ${c}`);
      h += a; s += b; n++; seen.add(c);
    }
    expect(Math.abs(h / n)).toBeLessThan(0.1); expect(Math.abs(s / n)).toBeLessThan(0.1);
    expect(seen.size).toBeGreaterThan(80);
    expect(treeTone(12, 34, 0)).toBe(55);
    expect(unpack(LOW_TONE)[1]).toBe(0);
  });
});

describe('fog split', () => {
  it('falls back to two probes for unknown fog', () => {
    expect(fogSplit('vec3 srApplyFog(vec3 c, vec3 p) { return c; }')).toContain('srApplyFog(vec3(1.0), p)');
  });
});
