import { describe, expect, it } from 'vitest';
import { assetIO } from '../../../../core/assets-io';
import { inflate, pickLod, readLods, readPack } from './pack';

describe('ntuc-b', () => {
  it('picks coarser LODs with distance', () => {
    expect(pickLod(100, -1)).toBe(0);
    expect(pickLod(500, -1)).toBe(1);
    expect(pickLod(1200, -1)).toBe(2);
    expect(pickLod(100, -1, 1, true)).toBe(1);
    expect(pickLod(240, 0)).toBe(0);
  });

  it('rejects foreign data', () => {
    expect(() => readPack(new ArrayBuffer(16))).toThrow();
  });

  it('keeps the baked LODs inside the key-tower budget', async () => {
    const buf = await assetIO.tryRead('lookdev/sky/ntuc-sign/ntuc.bin');
    if (!buf) return;
    const { head, blob } = readPack(buf);
    const lods = readLods(head, await inflate(blob('geo')));
    expect(lods.length).toBe(3);
    const tris = lods.map((l) => l.idx.length / 3);
    expect(tris[0]).toBeLessThanOrEqual(40000);
    expect(tris[1]).toBeLessThanOrEqual(15000);
    expect(tris[2]).toBeLessThanOrEqual(3000);
    for (const l of lods) {
      let top = 0;
      for (const i of l.idx) top = Math.max(top, i);
      expect(top).toBeLessThan(l.pos.length / 3);
    }
  });
});
