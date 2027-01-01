import { describe, expect, it } from 'vitest';
import { CITY_DIRECT } from '../../render/lighting/city/glsl';
import { DUSK_LATE, DUSK_PARS } from '../../render/lighting/step/dusk-live/glsl';
import { relight } from './physical';

describe('physical vehicle light', () => {
  it('routes city and dusk lamps through the vehicle occlusion in one pass', () => {
    const r = relight(`{ // citylight\n${CITY_DIRECT}}`, DUSK_PARS, DUSK_LATE);
    expect(r.begin).toContain('rlVis(L)');
    expect(r.pars).toContain('rlVis(L)');
    expect(r.pars).toContain('oSum += oe');
    expect(r.pars).toContain('open = oTop');
    expect(r.late.split('rlDuskLamps(dP')).toHaveLength(2);
  });
});
