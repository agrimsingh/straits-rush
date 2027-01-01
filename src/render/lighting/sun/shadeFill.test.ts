import { describe, expect, it } from 'vitest';
import { shadeFillBody } from './shadeFill';

describe('shade fill', () => {
  // src/vehicles/core/inShade.ts reads these terms back to stand down.
  it('keeps the coverage terms hosts read', () => {
    const g = shadeFillBody(17);
    expect(/vec4 isK = (srEnv\[\d+\]);/.exec(g)?.[1]).toBe('srEnv[17]');
    expect([...g.matchAll(/float isObj = ([^;]+);|isObj \*= ([^;]+);/g)]).toHaveLength(2);
  });
});
