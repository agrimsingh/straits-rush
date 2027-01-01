import { describe, expect, it } from 'vitest';
import { DROP, takes } from './index';

describe('junction trees', () => {
  it('lists separate trees around the junction', () => {
    expect(DROP.length).toBe(11);
    DROP.forEach(([x, z], i) => {
      expect(x > -30 && x < 50 && z > 370 && z < 450).toBe(true);
      expect(takes(x, z, DROP.filter((_, k) => k !== i))).toBe(false);
    });
  });

  it('takes only the tree at a listed spot', () => {
    const [x, z] = DROP[0];
    expect(takes(x + 0.5, z)).toBe(true);
    expect(takes(x + 1.5, z)).toBe(false);
  });
});
