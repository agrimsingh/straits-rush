import * as THREE from 'three';
import { expect, it } from 'vitest';
import { landmarkUniforms } from '../_kit/material';
import { buildLod } from '../_kit/runtime';
import build from './build';
import { cmForce, cmShown, cmState } from './conservatories-mat';
import { installLayers } from './layers';
import meta from './meta';

it('draws only the triangles of the layer in use and restores the full range', async () => {
  cmForce.build = true;
  const { root } = await buildLod({ ...meta, ...build }, 1);
  expect(installLayers(root)).toBe(false);
  root.userData.lmSettled = true;
  expect(installLayers(root)).toBe(true);
  const cam = new THREE.PerspectiveCamera();
  cam.position.set(1374, 8, -205); cam.updateMatrixWorld();
  cmState.value.set(1, 0, 0, 0);
  expect(cmShown(1374, 8, -205, 1)).toBe(true);
  expect(cmShown(1374, 8, -205, 0)).toBe(false);
  const leaf = root.getObjectByName('lm-fdcf-leaf') as THREE.Mesh, g = leaf.geometry, info = g.attributes.lmInfo.array;
  const drawn = (night: number) => {
    landmarkUniforms.uLmNight.value = night;
    const a = [null, null, cam, g, leaf.material, null] as any;
    leaf.onBeforeRender(...(a as Parameters<THREE.Object3D['onBeforeRender']>));
    const { start, count } = g.drawRange, ix = g.index!.array;
    for (let i = start; i < start + count; i += 3) expect(info[ix[i] * 3 + 1] > 500).toBe(night > 0.5);
    leaf.onAfterRender(...(a as Parameters<THREE.Object3D['onAfterRender']>));
    expect(g.drawRange.count).toBe(Infinity);
    return count;
  };
  const day = drawn(0), night = drawn(1);
  expect(day).toBeGreaterThan(0); expect(night).toBeGreaterThan(0);
  expect(day + night).toBe(g.index!.count);
  landmarkUniforms.uLmNight.value = 0; cmState.value.x = 0; cmForce.build = false;
}, 60000);
