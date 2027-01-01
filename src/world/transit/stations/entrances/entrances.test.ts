import { describe, expect, it } from 'vitest';
import type { Atlas } from '../../kit/atlas';
import { Network } from '../../network';
import { buildMarinaBay2 } from './marina-bay';
import { CELLS, LIFT, WELL } from './site';

const atlas = { add: () => [0, 0, 1, 1], slot: () => ({ uv: [0, 0, 1, 1], paint() {} }) } as unknown as Atlas;

describe('marina bay exit 2', () => {
  it('stays within the outdoor triangle budget', () => {
    const { B } = buildMarinaBay2(atlas, new Network().stations.get('marina-bay')!, 4);
    let n = 0; for (const c of B.chunks.values()) n += (c.o.idx.n + c.g.idx.n) / 3;
    expect(n).toBeLessThan(30000);
  });
  it('keeps columns clear of the escalators and lift', () => {
    for (const [x, z] of CELLS) for (const r of [WELL, LIFT]) expect(x > r[0] - 0.5 && x < r[2] + 0.5 && z > r[1] - 0.5 && z < r[3] + 0.5).toBe(false);
  });
});
