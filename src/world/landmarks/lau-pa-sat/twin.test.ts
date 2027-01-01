import type * as THREE from 'three';
import { expect, it } from 'vitest';
import { surfaceInput, uberRecipe } from '../_kit/material';
import { look } from './look';

it('shares one program between the solid and cut-out materials', () => {
  const all = look();
  const L = Object.fromEntries(Object.entries(all).flatMap(([k, v]) => [v].flat().map((x, i) => [i ? `${k}${i}` : k, x as { index: number }])));
  const mat = (k: string) => surfaceInput(L[k].index).uber as THREE.Material;
  const solid = mat('iron'), cut = mat('ironCut');
  expect(cut).not.toBe(solid);
  expect(cut.customProgramCacheKey()).toBe(solid.customProgramCacheKey());
  const a = uberRecipe(solid)![2]!, b = uberRecipe(cut)![2]!;
  expect([b.pars, b.code, b.lit, b.pass]).toEqual([a.pars, a.code, a.lit, a.pass]);
  expect(Object.keys(b.uniforms!)).toEqual(Object.keys(a.uniforms!));
  // The shared source keeps cut-out branches only for these roles and kinds.
  for (const k of Object.keys(L)) {
    const s = surfaceInput(L[k].index);
    if (s?.uber !== cut) continue;
    expect([0, 1], k).toContain(s.shift ?? 0);
    expect([0, 1], k).toContain(s.params?.[3] ?? 0);
  }
});
