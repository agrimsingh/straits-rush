import { describe, expect, it } from 'vitest';
import { leftToUs } from './inShade';

describe('leftToUs', () => {
  it('yields by the coverage of the shared response', () => {
    const g = leftToUs('vec4 isK = srEnv[12];\nfloat isFar = 1.0;\nfloat isObj = max(a, isK.w);\nisObj *= (1.0 - isFar);');
    expect(g).toContain('vec4 isK = srEnv[12];');
    expect(g).toContain('(max(a, isK.w)) * ((1.0 - isFar))');
  });
  it('yields on every receiving mesh when the coverage is unknown', () => {
    expect(leftToUs('')).toContain('if (receiveShadow) {  vsLeft = 1.0 - 1.0; }');
  });
});
