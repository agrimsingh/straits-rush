import * as THREE from 'three';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { contextLoss } from '../../../core/contextLoss';
import { isReleased } from '../../../core/releaseCopy';
import { FixedTextures } from './fixed';

beforeEach(() => { contextLoss.canRelease = true; });
afterEach(() => { contextLoss.canRelease = false; });

it('does not touch the source of road textures that are not on the GPU yet', () => {
  const t = new THREE.DataTexture(new Uint8Array(64 * 64 * 4), 64, 64);
  let ready = true, reads = 0;
  Object.defineProperty(t.source, 'dataReady', { configurable: true, get: () => { reads++; return ready; }, set: (v: boolean) => { ready = v; } });
  const m = new THREE.ShaderMaterial({ uniforms: { gDetail: { value: t } } }); m.name = 'roads-ground';
  const root = new THREE.Group(); root.add(new THREE.Mesh(new THREE.BufferGeometry(), m));
  const props = new Map<object, object>([[m, { uniforms: m.uniforms }]]);
  const fixed = new FixedTextures({ properties: props } as any, root);

  fixed.tick(0);
  props.set(t, {});
  fixed.tick(5000);
  expect(reads).toBe(0);

  props.set(t, { __webglTexture: {} });
  fixed.tick(10000);
  expect(isReleased((t.image as { data: unknown }).data)).toBe(true);
});
