import * as THREE from 'three';
import { expect, it } from 'vitest';
import { bakedVariant, extendUber } from '../material';
import { joinBaked, joinInstanced } from './twins';

it('draws a plain mesh as one instance beside instanced meshes of its material', () => {
  const mat = new THREE.MeshStandardMaterial({ name: 'twin-a' }), other = new THREE.MeshStandardMaterial({ name: 'twin-b' });
  const root = new THREE.Group(), grp = new THREE.Group(), g = new THREE.BoxGeometry(2, 2, 2);
  g.computeBoundingSphere(); g.boundingSphere!.radius = 9;
  const m = new THREE.Mesh(g, mat), alone = new THREE.Mesh(g, other);
  m.name = 'm'; m.renderOrder = -0.5; m.receiveShadow = true; m.userData.lmDetail = { light: 'none' }; m.position.x = 3;
  grp.add(m, new THREE.Object3D());
  root.add(grp, new THREE.InstancedMesh(g, mat, 4), alone);
  expect(joinInstanced(root, new Set(['twin-a', 'twin-b']))).toBe(1);
  const one = grp.children[0] as THREE.InstancedMesh;
  expect(one.isInstancedMesh).toBe(true);
  expect([one.name, one.count, one.renderOrder, one.receiveShadow, one.position.x, one.parent]).toEqual(['m', 1, -0.5, true, 3, grp]);
  expect(one.userData.lmDetail).toEqual({ light: 'none' });
  expect(one.boundingSphere!.radius).toBe(9);
  const at = new THREE.Matrix4().makeScale(2, 2, 2); one.getMatrixAt(0, at);
  expect(at.equals(new THREE.Matrix4())).toBe(true);
  expect(root.children[2]).toBe(alone);
});

it('gives a twin the program of the extension it names', () => {
  const a = extendUber({ id: 'twin-test', code: '', uniforms: { u: { value: 0 } } });
  const b = extendUber({ id: 'twin-test-2', twin: 'twin-test', code: '', uniforms: { u: { value: 1 } } });
  expect(b).not.toBe(a);
  expect(b.customProgramCacheKey()).toBe(a.customProgramCacheKey());
});

it('moves plain meshes of undecorated extensions onto a neutral baked variant', () => {
  const g = new THREE.BoxGeometry(), root = new THREE.Group();
  const pair = (id: string) => {
    const base = extendUber({ id, code: '' }), v = bakedVariant(base, {})!;
    const a = new THREE.Mesh(g, v), b = new THREE.Mesh(g, base);
    root.add(a, b);
    return { base, b };
  };
  const leaf = pair('supertrees-test'), wall = pair('twin-test-wall');
  expect(joinBaked(root, (m) => bakedVariant(m, {}, false))).toBe(1);
  expect((leaf.b.material as THREE.Material).customProgramCacheKey()).toContain(':baked');
  expect(wall.b.material).toBe(wall.base);
});
