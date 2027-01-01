import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { leanAtlas } from './texpack';

const at = (search = '') => vi.stubGlobal('location', { search });

describe('lean hero atlases', () => {
  beforeEach(() => { vi.stubGlobal('Worker', class {}); vi.stubGlobal('OffscreenCanvas', class {}); at(); });
  afterEach(() => vi.unstubAllGlobals());

  it('packs every LOD on low and medium', () => {
    for (const level of [0, 1]) for (const lod of [0, 1, 2]) expect(leanAtlas(level, lod)).toBe(true);
  });

  it('leaves LOD0 whole on high and ultra and only caps coarser LODs', () => {
    for (const level of [2, 3]) {
      expect(leanAtlas(level, 0)).toBe(false);
      expect(leanAtlas(level, 1)).toBe('cap');
      expect(leanAtlas(level, 2)).toBe('cap');
    }
  });

  it('keeps full-size textures with ?texpack=0', () => {
    at('?texpack=0'); expect(leanAtlas(2, 1)).toBe(false); expect(leanAtlas(1, 0)).toBe(false);
  });
});
