import * as THREE from 'three';
import { expect, it } from 'vitest';
import { defineMeta, ringRect } from './meta';
import { installMirrorLod } from './mirror';
import { LandmarkInstance } from './runtime';

it('swaps LOD1 in for the water reflection only', async () => {
  const meta = defineMeta({ id: 'mir-test', name: 'T', district: 'cbd', tier: 'standard', origin: [0, 0, 0], bounds: { center: [0, 5, 0], radius: 20 }, height: 10, replaces: [], sources: [{ title: 'none' }], exclusion: [{ ring: ringRect(0, 0, 10, 10) }], colliders: [] });
  const i = new LandmarkInstance({ ...meta, build: (b) => { b.block({ color: 0x888888 }, 0, 0, 0, 4, 4, 4); } });
  await i.ensure(0); await i.ensure(1); i.show(0);
  const s = new THREE.Scene(), off = installMirrorLod(s, () => [i]);
  const t = new THREE.WebGLRenderTarget(4, 4), vis = () => i.levels.slice(0, 2).map((l) => l!.root.visible);
  (s.onBeforeRender as any)(null, s, null, t);
  expect(vis()).toEqual([true, false]);
  t.texture.name = 'water-reflection';
  (s.onBeforeRender as any)(null, s, null, t);
  expect(vis()).toEqual([false, true]);
  (s.onAfterRender as any)(null, s, null);
  expect(vis()).toEqual([true, false]);
  off();
  expect(s.onBeforeRender).toBe(THREE.Object3D.prototype.onBeforeRender);
});
