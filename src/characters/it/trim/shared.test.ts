import { describe, expect, it } from 'vitest';
import { store as nightwalk } from '../nightwalk/batch';
import { store as promenade } from '../promenade/batch';
import type { BodyInfo, Decoded, Manifest } from '../promenade/data';

const body = (o: number, f: number): BodyInfo => ({ person: 'a', sex: 'f', senior: false, pose: 'gaze', h: 1.7, v: [o, 4], t: 0, lods: [[f, 6], [f + 6, 3]], neck: [0, 1.5, 0], sh: [[0, 1, 0], [0, 1, 0]], hip: [0, 1, 0], look: 1, sway: 1 });
const M: Manifest = { v: 1, size: [8, 8], rail: { h: 1, reach: 0.3 }, blocks: [[4, 18]], bodies: [body(0, 0), body(4, 0), body(8, 9)] };
const make = (): Decoded => ({ pos: new Float32Array(36), nrm: new Int8Array(48), w: new Int8Array(48), uv: new Float32Array(8), vertices: 12, idx: Uint16Array.from([0, 1, 2, 2, 1, 3, 0, 1, 3, 3, 2, 1, 1, 2, 0, 3, 1, 0]) });

describe.each([['promenade', promenade], ['nightwalk', nightwalk]] as const)('%s geometry', (_, store) => {
  it('stores shared triangles once and reaches the same vertices', () => {
    const D = make(), G = store(M, make()), I = G.uniforms.prIndex.value.image.data as Uint16Array, R = G.uniforms.prRig.value.image.data as Float32Array, stride = G.uniforms.prRig.value.image.width * 4;
    expect(G.bytes).toBe(12 * 16 + 18 * 2);
    M.bodies.forEach((b, k) => b.lods.forEach(([f, c], l) => {
      const r = G.ranges[k]![l]!;
      expect(r.tris).toBe(c / 3);
      for (let i = 0; i < c; i++) expect(R[k * stride + 15]! + I[r.first + i]!).toBe(b.v[0] + D.idx[f + i]!);
    }));
  });
});
