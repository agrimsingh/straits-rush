import { describe, expect, it } from 'vitest';
import { COMPOSITE } from '../../post/shaders';
import { foldCamera } from '../../lighting/step/camera/shaders';
import { foldAerial, skyAerialWeight } from './index';

const fair = { overcast: 0, rain: 0, haze: 0.9 };

describe('sky-aerial', () => {
  it('applies in fair daylight only', () => {
    expect(skyAerialWeight(fair, 0.6)).toBe(1);
    expect(skyAerialWeight({ overcast: 0.05, rain: 0, haze: 1 }, 0.8)).toBe(1);
    expect(skyAerialWeight(fair, 0.05)).toBe(0);
    expect(skyAerialWeight(fair, -0.3)).toBe(0);
    expect(skyAerialWeight({ overcast: 0.75, rain: 0, haze: 1.5 }, 0.8)).toBe(0);
    expect(skyAerialWeight({ overcast: 0.88, rain: 0.7, haze: 1.9 }, 0.8)).toBe(0);
    expect(skyAerialWeight({ overcast: 0.25, rain: 0, haze: 3.5 }, 0.8)).toBe(0);
  });

  it('folds into the composite after the camera response', () => {
    expect(foldAerial(COMPOSITE)).toContain('o = aerApply( o );');
    const both = foldAerial(foldCamera(COMPOSITE)!)!;
    expect(both.indexOf('o = aerApply( o );')).toBeGreaterThan(both.indexOf('o = camApply( o );'));
    expect(foldAerial('void main() {}')).toBeNull();
  });
});
