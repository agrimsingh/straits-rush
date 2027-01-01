import * as THREE from 'three';
import { afterEach, expect, it } from 'vitest';
import { adaptedEv } from '../../../render/lighting/shared/hooks';
import { extendUber, setUberShares, uberAfter, type UberExtension } from './material';

afterEach(() => { setUberShares(null); adaptedEv.ev = 0; adaptedEv.wanted = false; });

const compile = (e: UberExtension) => {
  const sh = { uniforms: {} as Record<string, THREE.IUniform>, vertexShader: THREE.ShaderLib.standard.vertexShader, fragmentShader: THREE.ShaderLib.standard.fragmentShader };
  extendUber(e).onBeforeCompile(sh as any, null as any);
  return sh;
};
const a: UberExtension = { id: 'ev-a', pars: 'uniform float uLmEv;', code: 'lmAO *= uLmEv;' };
const b: UberExtension = { id: 'ev-b', code: 'lmAO *= 0.5;' };

it('follows the auto exposure in its own program', () => {
  setUberShares(null);
  const sh = compile(a);
  expect(adaptedEv.wanted).toBe(true);
  adaptedEv.ev = 0.7;
  expect(sh.uniforms.uLmEv!.value).toBe(0.7);
});

it('follows the auto exposure in a shared program', () => {
  setUberShares({ ev: [b, a].map((e) => ({ ...e, uniforms: [], after: uberAfter(e) })) });
  const sh = compile(b);
  expect(sh.fragmentShader).toContain('uniform float lmS1_uLmEv;');
  adaptedEv.ev = -0.9;
  expect(sh.uniforms.lmS1_uLmEv!.value).toBe(-0.9);
});
