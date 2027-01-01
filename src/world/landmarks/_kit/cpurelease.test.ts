import * as THREE from 'three';
import { expect, it } from 'vitest';
import { collectJobs, noteJob, releaseArrays, releaseStats } from './cpurelease';
import { defineMeta, ringRect } from './meta';
import { buildLod, measure } from './runtime';

const meta = defineMeta({ id: 'cpu-test', name: 'T', district: 'cbd', tier: 'standard', origin: [0, 0, 0], bounds: { center: [0, 5, 0], radius: 20 }, height: 10, replaces: [], sources: [{ title: 'none' }], exclusion: [{ ring: ringRect(0, 0, 10, 10) }], colliders: [] });
const def = { ...meta, build: (b: any) => { b.block({ color: 0x888888 }, 0, 0, 0, 4, 4, 4); } };

it('frees CPU arrays but keeps counts and bounds', async () => {
  const { root } = await buildLod(def, 0), g = (root.children[0] as THREE.Mesh).geometry, before = measure(root), n = g.attributes.position.count;
  const freed = releaseArrays(root);
  expect(freed).toBeGreaterThan(0);
  expect(g.attributes.position.array.byteLength).toBe(0);
  expect(g.attributes.normal.array.byteLength).toBe(0);
  expect(g.attributes.position.count).toBe(n);
  expect(measure(root)).toEqual(before);
  expect(new THREE.Raycaster(new THREE.Vector3(0, 20, 0), new THREE.Vector3(0, -1, 0)).intersectObject(root)).toEqual([]);
  expect(releaseArrays(root)).toBe(0);
  g.dispose();
  expect(releaseStats.liveBytes).toBe(0);
});

it('can keep the shape for shadow proxies', async () => {
  const { root } = await buildLod(def, 1), g = (root.children[0] as THREE.Mesh).geometry;
  releaseArrays(root, true);
  expect(g.attributes.position.array.byteLength).toBeGreaterThan(0);
  expect(g.index!.array.byteLength).toBeGreaterThan(0);
  expect(g.attributes.lmInfo.array.byteLength).toBe(0);
});

it('collects jobs started inside a call', async () => {
  let done = false;
  const [, all] = collectJobs(() => noteJob(new Promise<void>((r) => setTimeout(() => { done = true; r(); }, 5))));
  await all;
  expect(done).toBe(true);
});
