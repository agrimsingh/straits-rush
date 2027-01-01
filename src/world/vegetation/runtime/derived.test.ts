import { gzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { setAssetReader, type AssetIndex } from '../../../core/assets-io';
import { SPECIES, SPECIES_IDS } from '../core/catalog';
import type { AtlasManifest, SpeciesDef } from '../core/model';
import { planAtlases } from './atlasPlan';
import { packedPath, pickTrim, readPacked, useDerived } from './derived';
import { ktxWidth, trimKtx } from './ktxTrim';
import { neededVariants } from './usage';

const ab = (u: Uint8Array) => u.buffer.slice(u.byteOffset, u.byteOffset + u.byteLength) as ArrayBuffer;
function serve(files: Record<string, Uint8Array>, sizes: Record<string, number> = {}) {
  const seen: string[] = [];
  const index = { format: 'asset-index', version: 1, files: Object.fromEntries(Object.entries(sizes).map(([k, v]) => [`vegetation/${k}`, v])), packs: [] } as unknown as AssetIndex;
  setAssetReader(async (p) => { const k = p.replace('vegetation/', ''); seen.push(k); if (!files[k]) throw new Error('missing'); return ab(files[k]); }, { index });
  return seen;
}

describe('derived assets', () => {
  const raw = new Uint8Array(4000).fill(7), rel = 'placement/ground.bin';

  it('reads the compressed copy', async () => {
    const seen = serve({ [rel]: raw, [packedPath(rel)]: gzipSync(raw) }, { [rel]: 4000 });
    expect(new Uint8Array((await readPacked(rel, true))!)).toEqual(raw);
    expect(seen).toEqual([packedPath(rel)]);
  });

  it('falls back when the copy is missing, broken or stale', async () => {
    serve({ [rel]: raw });
    expect((await readPacked(rel, true))!.byteLength).toBe(4000);
    serve({ [rel]: raw, [packedPath(rel)]: gzipSync(raw).subarray(0, 12) });
    expect((await readPacked(rel, true))!.byteLength).toBe(4000);
    serve({ [rel]: raw, [packedPath(rel)]: gzipSync(raw.subarray(0, 100)) }, { [rel]: 4000 });
    expect((await readPacked(rel, true))!.byteLength).toBe(4000);
    serve({});
    expect(await readPacked(rel, true)).toBeNull();
  });

  it('keeps captures on the originals', () => {
    expect(useDerived('?mode=freeroam&perf=bench', false)).toBe(true);
    expect(useDerived('?manual=1', false)).toBe(false);
    expect(useDerived('?cam=1,2,3', false)).toBe(false);
    expect(useDerived('', true)).toBe(false);
    expect(useDerived('?manual=1&vegstream=1', false)).toBe(true);
    expect(useDerived('?vegstream=0', false)).toBe(false);
  });
});

describe('trimmed KTX2', () => {
  it('drops top levels and their descriptors', () => {
    const n = 3, sgdAt = 80 + n * 24, dataAt = sgdAt + 20 + n * 20 + 4;
    const b = new Uint8Array(dataAt + 12), d = new DataView(b.buffer);
    b.set([0xab, 0x4b, 0x54, 0x58]);
    d.setUint32(20, 4, true); d.setUint32(24, 4, true); d.setUint32(36, 1, true); d.setUint32(40, n, true); d.setUint32(44, 1, true);
    d.setUint32(64, sgdAt, true); d.setUint32(72, 20 + n * 20 + 4, true);
    for (let i = 0; i < n; i++) {
      d.setUint32(80 + i * 24, dataAt + i * 4, true); d.setUint32(84 + i * 24 + 4, 4, true);
      d.setUint32(sgdAt + 20 + i * 20, 100 + i, true);
      b.fill(10 + i, dataAt + i * 4, dataAt + i * 4 + 4);
    }
    b.fill(9, dataAt - 4, dataAt);
    const t = trimKtx(b, 2)!, o = new DataView(t.buffer);
    expect(ktxWidth(t)).toBe(2);
    expect(o.getUint32(40, true)).toBe(2);
    const s = o.getUint32(64, true);
    expect(o.getUint32(s + 20, true)).toBe(101);
    expect(t[s + 60]).toBe(9);
    expect(t[o.getUint32(80, true)]).toBe(11);
    expect(t[o.getUint32(104, true)]).toBe(12);
    expect(trimKtx(b, 4)).toBeNull();
  });
  it('picks a fitting, current copy', () => {
    const e = { src: 50, print: 'p', sizes: [512, 1024] };
    expect(pickTrim(e, 'p', 50, 256)).toBe(512);
    expect(pickTrim(e, 'p', 0, 1024)).toBe(1024);
    expect(pickTrim(e, 'p', 50, 2048)).toBe(0);
    expect(pickTrim(e, 'q', 50, 512)).toBe(0);
    expect(pickTrim(e, 'p', 51, 512)).toBe(0);
  });
});

describe('atlas plan', () => {
  const ids = ['hero-a/x', 'hero-a/y', 'hero-b/z', 'palms/leaves'];
  const man = Object.fromEntries(ids.map((id) => [id, { id, kind: 'foliage', size: [2048, 2048] } as unknown as AtlasManifest]));
  const e = { src: '', albedo: 2048, surface: 1024 };
  it('isolates one unusable hero atlas', () => {
    for (const set of [ids, ids.slice(0, 3)]) {
      const p = planAtlases(set, man, 1, (i) => (i === 'hero-a/y' ? undefined : e));
      expect(p.big.ids).toEqual(['hero-a/x', 'hero-b/z']);
      expect(p.big.packed).not.toBeNull();
      expect(p.leaf.ids).toContain('hero-a/y');
    }
    expect(planAtlases(ids, man, 1, () => undefined).big.ids).toHaveLength(3);
  });
});

describe('needed variants', () => {
  it('skips what nothing plants', () => {
    const def = (id: string, variantCount: number) => ({ id, variantCount, atlases: [] }) as unknown as SpeciesDef;
    const top = new Int16Array(SPECIES_IDS.length).fill(-1);
    top[SPECIES_IDS.indexOf('bed-layered')] = 3;
    const defs = [def('bed-layered', 6), def('creeper-wall', 2), def('rain-tree', 3)];
    const m = neededVariants(defs, top, []);
    expect(m.get('bed-layered')).toBe(4);
    expect(m.get('creeper-wall')).toBe(0);
    expect(m.get('rain-tree')).toBe(Math.min(3, SPECIES['rain-tree'].variants));
    expect(neededVariants(defs, top, ['creeper-wall']).get('creeper-wall')).toBe(2);
  });
});
