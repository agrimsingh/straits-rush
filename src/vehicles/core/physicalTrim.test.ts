import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { CITY_DIRECT } from '../../render/lighting/city/glsl';
import { DUSK_LATE, DUSK_PARS } from '../../render/lighting/step/dusk-live/glsl';
import { shadeFillBody } from '../../render/lighting/sun/shadeFill';
import { LIGHT, relight } from './physical';
import { shareOpenSun, skipUnderDusk, trimPhysical } from './physicalTrim';

const r = relight(`{ // citylight\n${CITY_DIRECT}}`, DUSK_PARS, DUSK_LATE);
const src = [r.pars, r.begin, shadeFillBody(20), LIGHT, r.late].join('\n');

describe('physical vehicle light trims', () => {
  it('reads the open sun once per pixel', () => {
    const t = shareOpenSun(src);
    expect(t).toContain('rlSunGot ? rlOpen');
  });
  it('skips gathered light under full dusk and keeps the clearcoat', () => {
    const t = skipUnderDusk(src);
    expect(t).toContain('rlDuskAll = srBound');
    const coat = t.slice(t.indexOf('else if (material.clearcoat > 0.0) {'));
    expect(coat.slice(0, coat.indexOf('#endif\n', coat.indexOf('clearcoatSpecularDirect')))).toContain('clearcoatSpecularIndirect = rlKnee');
  });
  it('leaves unknown shaders alone', () => {
    expect(trimPhysical(THREE.ShaderLib.standard.fragmentShader)).toBe(THREE.ShaderLib.standard.fragmentShader);
  });
});
