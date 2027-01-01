import * as THREE from 'three';
import { expect, it } from 'vitest';
import { GLAZE_TEXELS } from './photoglaze-api';
import { cutSlots, depthGeometry, solidIndices } from './prepass-cut';

const slot = (t: Float32Array, s: number, v: Record<number, number>) => { for (const k in v) t[s * 24 + +k] = v[k]; };

it('flags modelled mullions, also those kept in a combined descriptor', () => {
  const t = new Float32Array(24 * 6);
  slot(t, 0, { 23: 1 + 8 * 40 });
  slot(t, 1, { 23: 2 });
  slot(t, 2, { 16: 6 }); slot(t, 5, { 3: 1 });
  slot(t, 3, { 3: 200, 23: 1 });
  slot(t, 4, { 15: 1, 23: 1 });
  expect([...cutSlots({ table: t, grid: true })]).toEqual([1, 0, 1, 0, 0, 0]);
  expect([...cutSlots({ table: t })]).toEqual([0, 0, 0, 0, 0, 0]);
});

it('flags glazing parts that slide back', () => {
  const t = new Float32Array(24 * 6);
  const styles = new Float32Array(2 * GLAZE_TEXELS * 4); styles[43] = -30; styles[GLAZE_TEXELS * 4 + 43] = 0.5;
  expect([...cutSlots({ table: t, glaze: { runs: [0, 2, 1, 1, 2, 1], styles } })]).toEqual([0, 0, 1, 0, 0, 0]);
});

it('drops triangles touching a flagged slot and shares the vertex buffers', () => {
  const misc = new Uint16Array([0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0]), idx = new Uint32Array([0, 1, 2, 1, 2, 3]);
  expect(solidIndices(idx, misc, new Uint8Array(2))).toBe(idx);
  const keep = solidIndices(idx, misc, new Uint8Array([0, 1]));
  expect([...keep]).toEqual([0, 1, 2]);
  const src = new THREE.BufferGeometry();
  for (const k of ['position', 'normal', 'hMisc']) src.setAttribute(k, new THREE.BufferAttribute(new Float32Array(16), 4));
  const G = depthGeometry(src, keep);
  expect(G.geo.attributes.position).toBe(src.attributes.position);
  G.dispose();
  expect(Object.keys(G.geo.attributes)).toHaveLength(0);
});
