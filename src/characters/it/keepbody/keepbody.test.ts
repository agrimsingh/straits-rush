import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { initKeep, keep, lasts, REACH } from './keep';
import { Slots, STRIDE } from './slots';

const make = (cap = 4) => {
  const data = new Float32Array(STRIDE * (2 + cap));
  return new Slots<string>(data, new THREE.DataTexture(data, STRIDE / 4, 2 + cap, THREE.RGBAFormat, THREE.FloatType), new THREE.MeshBasicMaterial(), 2, cap, 100);
};
const tri = { index: Uint32Array.from([0, 1, 2]) };

describe('kept bodies', () => {
  it('is on unless switched off', () => {
    initKeep(new URLSearchParams(''), () => ({}));
    expect(keep.on).toBe(true);
    initKeep(new URLSearchParams('keepbody=0'), () => ({}));
    expect(keep.on).toBe(false);
    initKeep(undefined, () => ({}));
    expect(REACH).toBeGreaterThan(1);
    expect(lasts(60, 55, true)).toBeLessThan(lasts(120, 55, true));
  });

  it('keeps each figure in its own row and frees it when gone', () => {
    const S = make();
    S.begin();
    const a = S.open(7, 0, 'a')!; S.add(tri); S.close(); a.oy = 0.5;
    const b = S.open(8, 1, 'b')!; S.add(tri); S.close();
    expect(S.end()).toBe(1);
    expect(S.tris).toBe(2);
    expect(S.mesh.geometry.index!.array[0]).toBe(2 << 18);
    S.begin();
    const again = S.find(7, 3)!;
    expect(again).toBe(a);
    S.move(again, 1, 2, 3, 0, 1);
    expect(Array.from(S.data.subarray(a.at, a.at + 3))).toEqual([1, 2.5, 3]);
    S.end();
    expect(S.tris).toBe(1);
    expect(S.find(8, 1)).toBeUndefined();
    expect(b.live).toBe(false);
    S.begin();
    expect(S.end()).toBe(0);
  });

  it('refuses figures beyond its room', () => {
    const S = make(1);
    S.begin();
    expect(S.open(1, 0, 'a')).not.toBeNull(); S.close();
    expect(S.open(2, 1, 'b')).toBeNull();
  });
});
