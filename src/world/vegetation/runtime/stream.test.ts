import { describe, expect, it } from 'vitest';
import type { PlantModel } from '../core/model';
import { BIG_LAYER } from './grade';
import { packHero } from './heroEncode';
import { readModel } from './heroPack';
import { prepareModel } from './merge';
import { cutModel, levelCount, type SplitHead } from './split';
import { Streamer } from './stream';
import { testManifests, testSpecies } from './testplants';

const layers = Object.fromEntries(Object.keys(testManifests).map((k, i) => [k, { layer: BIG_LAYER + i, rough: 0.5, kind: testManifests[k].kind === 'foliage' ? 2 : 0 }]));
const prep = async (b: Uint8Array) => {
  const m = (await readModel(b.slice().buffer as ArrayBuffer)) as PlantModel & { split?: SplitHead };
  return prepareModel(m, 'tree', layers, true, m.split?.held);
};

describe('split models', () => {
  it('prepare to the same levels as the whole model', async () => {
    const m = testSpecies[0].build(0, (a) => testManifests[a]);
    const b = await packHero({ ...m, lods: [...m.lods, m.lods[2]] } as unknown as PlantModel);
    expect(levelCount(b)).toHaveLength(4);
    const whole = await prep(b);
    for (const from of [1, 2]) {
      const p = await prep(cutModel(b, from, 4)!);
      expect(p.held).toBe(from);
      expect(p.look).toBe(whole.look);
      expect(p.radius).toBe(whole.radius);
      expect(p.lods.map((l) => l.tris)).toEqual(whole.lods.map((l) => l.tris));
      expect(p.lods.slice(from)).toEqual(whole.lods.slice(from));
    }
    expect((await prep(cutModel(b, 1, 2)!)).lods[1]).toEqual(whole.lods[1]);
    expect(cutModel(new Uint8Array(16), 1, 3)).toBeNull();
  });
});

describe('streamer', () => {
  it('runs wanted tasks in rank order and survives failures', async () => {
    const s = new Streamer(1), seen: number[] = [];
    for (const k of [3, Infinity, 1, 2]) s.add({ rank: () => k, run: async () => { seen.push(k); if (k === 2) throw new Error('x'); } });
    s.pump();
    expect(seen).toEqual([]);
    await s.drain();
    expect(seen).toEqual([1, 2, 3]);
    expect(s.stats).toMatchObject({ pending: 1, done: 2, failed: 1, active: 0 });
  });

  it('preloads within a budget', async () => {
    const s = new Streamer(), seen: number[] = [];
    for (const [k, cost] of [[1, 5], [2, 8], [3, 4], [0, undefined]] as const) s.add({ rank: () => k, cost, run: async () => { seen.push(k); } });
    await s.preload(10);
    expect(seen).toEqual([1, 3]);
    expect(s.stats.pending).toBe(2);
  });
});
