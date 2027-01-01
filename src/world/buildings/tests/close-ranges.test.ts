import * as THREE from 'three';
import { expect, it } from 'vitest';
import { coalesceRanges } from '../render/close';

it('merges nearby index updates and keeps distant ones apart', () => {
  const a = new THREE.BufferAttribute(new Uint32Array(400000), 1);
  for (const [s, n] of [[900, 30], [100, 60], [120, 6], [300000, 12], [300100, 3]]) a.addUpdateRange(s, n);
  coalesceRanges(a);
  expect(a.updateRanges).toEqual([{ start: 100, count: 830 }, { start: 300000, count: 103 }]);
});
