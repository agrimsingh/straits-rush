import * as THREE from 'three';
import { expect, it } from 'vitest';
import { buildGreybox } from '../layout';
import { findCanals, findExits, findLaunches } from './features';
import { buildGreyboxVisual } from './index';
import { Track } from './track';

const { layout } = buildGreybox();
const tracks = layout.ribbons.map((r, i) => new Track(r, i));

it('tells gap, ledge and glide launches apart', () => {
  expect(findLaunches(tracks[0], layout).map((l) => l.kind).sort()).toEqual(['gap', 'glide', 'ledge']);
  expect(findCanals(tracks[0]).length).toBe(1);
  expect(findExits(tracks).length).toBe(layout.ribbons.length - 1);
});

it('marks every feature and only repacks nearby props', () => {
  const v = buildGreyboxVisual(layout);
  const over = v.root.getObjectByName('markings') as THREE.Mesh;
  const kinds = new Set<number>();
  const a = over.geometry.attributes.aA;
  for (let i = 0; i < a.count; i++) kinds.add(a.getW(i));
  for (const k of [0, 1, 2, 3, 4, 5, 6, 8]) expect(kinds.has(k)).toBe(true);
  expect(v.root.getObjectByName('water')).toBeTruthy();

  const posts = v.root.getObjectByName('posts') as THREE.InstancedMesh;
  const all = posts.count;
  const cam = new THREE.PerspectiveCamera();
  const p = layout.spawns[0];
  cam.position.set(p.x, p.y + 2, p.z);
  v.update(1 / 60, cam, new THREE.Vector3(p.x, p.y, p.z));
  expect(posts.count).toBeLessThan(all);
  v.dispose();
});
