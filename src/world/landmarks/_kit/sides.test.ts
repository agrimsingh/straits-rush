import * as THREE from 'three';
import { expect, it } from 'vitest';
import { extendUber } from './material';
import { installSides, sideChunks } from './sides';

it('draws every side of kit glass with one program and three\'s own culling', () => {
  expect(sideChunks()).not.toBeNull();
  const m = extendUber({ id: 'pane-test', pass: 'glass', code: '' });
  const seen: unknown[] = [], props = { currentProgram: { getUniforms: () => ({ setValue: (_g: unknown, _n: string, v: THREE.Vector2) => seen.push([v.x, v.y]) }) } };
  const r: any = {
    isWebGLRenderer: true, getContext: () => ({}), properties: { get: () => props },
    state: { setMaterial: (x: THREE.Material) => seen.push(x.side) },
    renderBufferDirect: (_c: unknown, _s: unknown, _g: unknown, x: THREE.Material) => { seen.push(x.side); r.state.setMaterial(x, false); },
    compile: (o: THREE.Object3D) => { o.traverse((c: any) => c.material && seen.push([c.material.side, c.material.forceSinglePass])); return new Set(); },
  };
  const off = installSides(r);
  expect(m.customProgramCacheKey()).toContain(':sides');
  const sh = { uniforms: {}, vertexShader: THREE.ShaderLib.standard.vertexShader, fragmentShader: THREE.ShaderLib.standard.fragmentShader };
  m.onBeforeCompile(sh as any, r);
  expect(sh.vertexShader).toContain('transformedNormal *= uLmSide.x;');
  expect(sh.fragmentShader).toContain('if (uLmSide.y > 0.5)');
  m.side = THREE.BackSide;
  r.renderBufferDirect(null, null, null, m, null, null);
  expect(m.side).toBe(THREE.BackSide);
  m.side = THREE.DoubleSide;
  r.compile(new THREE.Mesh(undefined, m));
  expect(m.forceSinglePass).toBe(false);
  expect(seen).toEqual([2, 1, [-1, 0], [2, true]]);
  off();
  expect(m.customProgramCacheKey()).not.toContain(':sides');
});
