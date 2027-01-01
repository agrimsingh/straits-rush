import * as THREE from 'three';
import { afterAll, expect, it, vi } from 'vitest';
import type { CompileParams } from '../../../../render/lighting/shared/shader';
import { ATLAS_SRC, PLAIN_SRC, buildHero, editsPrint, extendHero, heroFamily, setHeroMerge } from '../../hero/share';
import { perTower } from './look';

// The switch is read when the module loads and defaults to off without a page.
vi.hoisted(() => { vi.stubGlobal('location', { search: '?bn-pertower=1' }); });
afterAll(() => { vi.unstubAllGlobals(); setHeroMerge(null); });

function compile(m: THREE.Material) {
  const s = { vertexShader: THREE.ShaderLib.standard.vertexShader, fragmentShader: THREE.ShaderLib.standard.fragmentShader, uniforms: {} } as unknown as CompileParams;
  m.onBeforeCompile(s, null as unknown as THREE.WebGLRenderer);
  return s;
}

it('bounds the tower search by one uniform that covers the fullest bucket', () => {
  const m = new THREE.MeshStandardMaterial();
  perTower(m);
  const s = compile(m), f = s.fragmentShader;
  const cells = [...f.match(/const ivec2 ptC\[\d+\] = ivec2\[\]\((.*)\);/)![1].matchAll(/ivec2\((\d+), (\d+)\)/g)].map((c) => +c[2] - +c[1]);
  expect(Math.max(...cells)).toBeGreaterThan(0);
  expect(s.uniforms.ptSpan.value).toBe(Math.max(...cells));
  expect(f).toContain('uniform int ptSpan;');
  expect(f.match(/for \(.*\)/g)).toEqual(['for (int j = 0; j < ptSpan; j++)']);
});

it('leaves hero shader sharing intact', () => {
  const family = heroFamily('fam', ATLAS_SRC, false, [{ id: 's', src: PLAIN_SRC, atlas: false, grid: false }, { id: 'a', src: ATLAS_SRC, atlas: true, grid: false }], editsPrint());
  setHeroMerge(true);
  const make = (atlas: boolean) => {
    const m = new THREE.MeshStandardMaterial();
    const limit = extendHero(m, { id: atlas ? 'a' : 's', family, uniforms: { hRelief: { value: new THREE.Texture() } }, idle: atlas ? [] : ['hRelief'], own: buildHero(atlas ? ATLAS_SRC : PLAIN_SRC) });
    perTower(m); limit();
    return m;
  };
  const a = make(true), s = make(false), A = compile(a), S = compile(s);
  expect(s.customProgramCacheKey()).toBe('sr:|fam|bn-pertower|hero-samplers');
  expect(a.customProgramCacheKey()).toBe(s.customProgramCacheKey());
  expect(A.fragmentShader).toContain('ptFind');
  expect(A.fragmentShader).toBe(S.fragmentShader);
  expect(A.uniforms.ptSpan).toBe(S.uniforms.ptSpan);
});
