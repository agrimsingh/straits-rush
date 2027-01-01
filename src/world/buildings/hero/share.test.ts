import * as THREE from 'three';
import { afterEach, expect, it } from 'vitest';
import { extendMaterial } from '../../../render/lighting/shared/shader';
import type { CompileParams } from '../../../render/lighting/shared/shader';
import { finishGlsl } from './reflections-glsl';
import { ATLAS_SRC, PLAIN_SRC, buildHero, editsPrint, extendHero, heroFamily, setHeroMerge } from './share';
import type { HeroFamily } from './share';

// Built against today's edits, so later changes to them switch sharing off without failing here.
const members = [{ id: 's', src: PLAIN_SRC, atlas: false, grid: false }, { id: 'a', src: ATLAS_SRC, atlas: true, grid: false }];
const family = heroFamily('fam', ATLAS_SRC, false, members, editsPrint());

function make(atlas: boolean, fam: HeroFamily | null = family, id = atlas ? 'a' : 's') {
  const m = new THREE.MeshStandardMaterial();
  extendHero(m, { id, family: fam, uniforms: { hRelief: { value: new THREE.Texture() } }, idle: atlas ? [] : ['hRelief'], own: buildHero(atlas ? ATLAS_SRC : PLAIN_SRC) })();
  return m;
}
function compile(m: THREE.Material) {
  const s = { vertexShader: THREE.ShaderLib.standard.vertexShader, fragmentShader: THREE.ShaderLib.standard.fragmentShader, uniforms: {} } as unknown as CompileParams;
  m.onBeforeCompile(s, null as unknown as THREE.WebGLRenderer);
  return s;
}
afterEach(() => setHeroMerge(null));

it.skipIf(!family)('gives heroes with and without an atlas one program', () => {
  setHeroMerge(true);
  const a = make(true), s = make(false), A = compile(a), S = compile(s);
  expect(s.customProgramCacheKey()).toBe('sr:|fam|hero-samplers');
  expect(a.customProgramCacheKey()).toBe(s.customProgramCacheKey());
  expect(A.fragmentShader).toBe(S.fragmentShader);
  expect(A.vertexShader).toBe(S.vertexShader);
  expect([A.uniforms.hShare.value.x, S.uniforms.hShare.value.x]).toEqual([1, 0]);
  expect(S.uniforms.hAtA.value).toBeTruthy();
  setHeroMerge(false);
  expect(s.customProgramCacheKey()).toBe('sr:|s|hero-samplers-hRelief');
});

it.skipIf(!family)('keeps unknown features on their own program', () => {
  setHeroMerge(true);
  for (const order of [-20, -9, 2000]) {
    const m = make(false);
    expect(m.customProgramCacheKey()).toContain('fam');
    extendMaterial(m, { id: 'hero-new-1', order, apply: (s) => { if (s.fragmentShader.includes('hAtA')) throw new Error('expects the plain shader'); } });
    expect(m.customProgramCacheKey()).not.toContain('fam');
    expect(compile(m).fragmentShader).not.toContain('hShare');
  }
  expect(make(false, family, 'new-variant').customProgramCacheKey()).toBe('sr:|new-variant|hero-samplers-hRelief');
  const w = make(false), prev = w.onBeforeCompile;
  w.onBeforeCompile = (s, r) => prev.call(w, s, r);
  expect(w.customProgramCacheKey()).toBe('sr:|s|hero-samplers-hRelief');
});

it.skipIf(!family)('falls back when a known extension breaks a gate or the sampler budget', () => {
  setHeroMerge(true);
  const m = make(true);
  extendMaterial(m, { id: 'hero-traced-1', order: -9, apply: (s) => { s.fragmentShader += Array.from({ length: 8 }, (_, i) => `uniform sampler2D x${i}; float y${i} = texture(x${i}, vec2(0.0)).r;\n`).join(''); } });
  expect(m.customProgramCacheKey()).toBe('sr:|a|hero-traced-1|hero-samplers');
  const n = make(true);
  extendMaterial(n, { id: 'hero-sculpt-3', order: -9, apply: (s) => { s.fragmentShader = s.fragmentShader.replace(family!.gates[2], 'int am = 1;'); } });
  expect(n.customProgramCacheKey()).toBe('sr:|a|hero-sculpt-3|hero-samplers');
});

it('forms no family around differences it does not know', () => {
  expect(heroFamily('f', ATLAS_SRC, false, members, 'other')).toBeNull();
  expect(heroFamily('f', { ...ATLAS_SRC, ao: ATLAS_SRC.ao + '// new' }, false, members, editsPrint())).toBeNull();
  expect(heroFamily('f', ATLAS_SRC, false, [{ ...members[0], src: { ...PLAIN_SRC, main: '' } }], editsPrint())).toBeNull();
  expect(make(false, null).customProgramCacheKey()).toBe('sr:|s|hero-samplers-hRelief');
});

it('gates the mullion discard in the finish family', () => {
  const all = [[false, false], [true, false], [false, true], [true, true]].map(([atlas, grid]) => ({ id: `${atlas}${grid}`, src: finishGlsl(atlas, grid), atlas, grid }));
  const F = heroFamily('fin', finishGlsl(true, true), true, all, editsPrint());
  if (!F) return;
  expect(F.gates.some((g) => g.includes('hShare.y'))).toBe(true);
});
