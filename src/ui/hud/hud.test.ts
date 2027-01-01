import { describe, expect, it } from 'vitest';
import { overpasses } from './minimap';

const figureEight = (rise: number) => Array.from({ length: 241 }, (_, i) => {
  const a = (i / 240) * Math.PI * 2 + 1;
  return { x: Math.sin(a) * 200, y: Math.cos(a) * rise, z: Math.sin(a * 2) * 100 };
});

describe('minimap overpasses', () => {
  it('finds the upper stretch of a crossing', () => {
    const o = overpasses(figureEight(10), true);
    expect(o.length).toBe(1);
    expect(o[0][0] > 180 && o[0][1] < 220).toBe(true);
  });
  it('ignores crossings at the same height', () => expect(overpasses(figureEight(0), true)).toEqual([]));
});
