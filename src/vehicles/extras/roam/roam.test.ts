import { expect, it } from 'vitest';
import * as THREE from 'three';
import type { SimEntity } from '../../../sim/types';
import { ROAM_TYPES, RoamWorld } from './world';

const ent = (id: number, type: string, data = {}): SimEntity => ({ id, type, pos: { x: id * 20, y: 0, z: 0 }, vel: { x: 0, y: 0, z: 0 }, heading: 0.3, radius: type === 'errandArea' ? 80 : 7, owner: -1, alive: true, active: true, age: 0, data: { ref: `r${id}`, kind: 'gates', difficulty: 2, ...data } });

it('draws any number of markers in two draws and follows their state', () => {
  const w = new RoamWorld(), cam = new THREE.PerspectiveCamera();
  cam.position.set(0, 2, 60); cam.updateMatrixWorld();
  const ents = Array.from({ length: 28 }, (_, i) => ent(i, ROAM_TYPES[i % 7], { next: i % 2 === 0, last: i > 14, found: true, grade: i > 7 ? 'gold' : null }));
  w.update(ents, cam, 1);
  const a = w.stats();
  expect(a.draws).toBe(2);
  expect(a.triangles).toBeGreaterThan(1000);
  const pos = w.props.geometry.attributes.position;
  for (let i = 0; i < pos.count; i++) expect(Number.isFinite(pos.getX(i) + pos.getY(i) + pos.getZ(i))).toBe(true);
  for (const e of ents) e.active = false;
  w.update(ents, cam, 2);
  expect(w.stats().draws).toBe(0);
  w.dispose();
});

it('cues chase and shadow targets until the shadow is done', () => {
  const w = new RoamWorld(), cam = new THREE.PerspectiveCamera();
  const t = [ent(1, 'errandTarget', { shadow: true, inside: true }), ent(2, 'errandTarget', { burst: true, catches: 1 })];
  w.update([], cam, 1, t);
  expect(w.stats().marks).toBe(6);
  t[0].data.done = true;
  w.update([], cam, 2, t);
  expect(w.stats().marks).toBe(3);
  w.dispose();
});
