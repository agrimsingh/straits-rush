import { expect, it } from 'vitest';
import { decodeMesh, encodeMesh, pickLod } from './format';

it('round-trips a mesh', () => {
  const m = { count: 3, position: new Float32Array(9).fill(1), normal: new Int8Array(12).fill(-5), uv: new Float32Array(6).fill(0.5),
    joints: new Uint8Array(12).fill(4), weights: new Uint8Array(12).fill(255), info: new Uint8Array(12).fill(2), index: new Uint32Array([0, 1, 2]) };
  expect(decodeMesh(encodeMesh(m))).toEqual(m);
});

it('falls back between levels', () => {
  const near = { mesh: 'a', tex: 't', tris: 1 };
  expect(pickLod({ id: 'a', slot: 'full', lods: { near } }, 'hero')).toBe(near);
  expect(pickLod({ id: 'a', slot: 'full', lods: { near } }, 'far')).toBe(near);
});
