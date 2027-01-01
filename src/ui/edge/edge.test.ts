import { describe, expect, it } from 'vitest';
import { backAngle } from './edge.feature';

describe('edge UI', () => {
  it('points the arrow back inside relative to the view', () => {
    expect(backAngle({ inward: { x: 0, z: -1 } }, 0)).toBeCloseTo(0);
    expect(backAngle({ inward: { x: 1, z: 0 } }, 0)).toBeCloseTo(Math.PI / 2);
    expect(backAngle({ inward: { x: -1, z: 0 } }, Math.PI / 2)).toBeCloseTo(0);
  });
});
