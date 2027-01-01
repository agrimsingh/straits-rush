import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { admit, installShadowProxy } from './budget';
import { MeshBuilder } from './builder';
import { extendUber } from './material';
import { measure } from './runtime';

const shadow = (o: THREE.Object3D, half: number) => {
  const cam = new THREE.OrthographicCamera(-half, half, half, -half);
  const args = [null, o, cam, cam, null, null, null] as unknown as Parameters<THREE.Object3D['onBeforeShadow']>;
  o.onBeforeShadow(...args);
  const n = (o as THREE.Mesh).geometry.drawRange.count;
  o.onAfterShadow(...args);
  return n;
};

describe('landmark budget', () => {
  it('admits the nearest, then what fits', () => {
    const c = (dist: number, tris0: number) => ({ dist, tris0, weight: 1, held: false });
    expect([...admit([c(300, 200), c(10, 500), c(100, 50), c(200, 20)], 560)]).toEqual([1, 2]);
    expect([...admit([c(10, 900)], 100)]).toEqual([0]);
  });

  it('swaps in a proxy with matching sidedness only in far cascades', () => {
    const uber = extendUber({ id: 'budget-test', pass: 'double', code: '' });
    const make = () => { const b = new MeshBuilder(0); b.block({ color: 0x888888 }, 0, 0, 0, 4, 4, 4); b.block({ color: 0x888888, uber }, 8, 0, 0, 4, 4, 4); return b.finish(); };
    const near = make(), before = measure(near);
    const off = installShadowProxy(near, make())!;
    const meshes = near.children as THREE.Mesh[], proxies = meshes.filter((m) => m.userData.lmProxy), own = meshes.find((m) => !m.userData.lmProxy)!;
    expect(proxies.map((m) => (m.material as THREE.Material).side).sort()).toEqual([THREE.FrontSide, THREE.DoubleSide]);
    expect(measure(near)).toEqual(before);
    expect(shadow(own, 16)).toBe(Infinity);
    expect(shadow(proxies[0], 16)).toBe(0);
    expect(shadow(own, 60)).toBe(0);
    expect(shadow(proxies[0], 60)).toBeGreaterThan(0);
    expect(proxies[0].geometry.drawRange.count).toBe(0);
    const view = new THREE.Frustum(), cascade = Object.assign(new THREE.Frustum(), { shadowCascade: true });
    expect(proxies[0].intersectsFrustum(view)).toBe(false);
    expect(proxies[0].intersectsFrustum(cascade)).toBe(true);
    off();
    expect(near.children).toHaveLength(2);
  });
});
