import { DataTexture } from 'three';
import { describe, expect, it } from 'vitest';
import { contextLoss } from '../../../core/contextLoss';
import { isReleased } from '../../../core/releaseCopy';
import { setMemSave } from '../flags';
import { fixed } from './fixed';
import { lazyLevels, levelOr, refetcher, shared } from './lazyLods';

describe('lazy vehicle levels', () => {
  it('decodes a level once and shares one read of the file', async () => {
    let reads = 0, released = 0, decodes = 0;
    const assets = { binary: async () => { reads++; return new ArrayBuffer(4); }, release: () => { released++; } };
    const read = refetcher(assets, 'm.bin', (b) => b.byteLength);
    const l = lazyLevels(3, read, async (n, i) => { decodes++; return n * 10 + i; });
    l.put(1, 41);
    await l.need(1);
    expect(reads).toBe(0);
    expect(levelOr(l.lods, 0)).toBe(41);
    await Promise.all([l.need(0), l.need(0), l.need(2), l.need(9)]);
    await l.need(0);
    expect(l.lods).toEqual([40, 41, 42]);
    expect([reads, released, decodes]).toEqual([1, 1, 2]);
  });

  it('can retry after a failed read', async () => {
    let fail = true;
    const read = refetcher({ binary: async () => { if (fail) throw new Error('x'); return new ArrayBuffer(1); }, release() {} }, 'm', (b) => b.byteLength);
    const l = lazyLevels(1, read, async (n) => n);
    await expect(l.need(0)).rejects.toThrow('x');
    fail = false;
    await l.need(0);
    expect(l.lods[0]).toBe(1);
  });

  it('shares one value per key', () => {
    const m = new Map<string, object>();
    expect(shared(m, 'a', () => ({}))).toBe(shared(m, 'a', () => ({})));
  });
});

describe('fixed textures', () => {
  it('drops pixels after upload only when the saving is on', () => {
    const make = () => new DataTexture(new Uint8Array(16), 2, 2);
    expect(fixed(make(), 't').onUpdate).toBeNull();
    setMemSave(true); contextLoss.canRelease = true;
    try {
      const t = fixed(make(), 't');
      t.onUpdate!(t);
      expect(isReleased(t.image.data)).toBe(true);
    } finally { setMemSave(false); contextLoss.canRelease = false; }
  });
});
