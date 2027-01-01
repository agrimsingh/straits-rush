import { afterEach, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { createAssetIO, type AssetIndex } from '../../../core/assets-io';
import { Assets, assetManager } from '../assets';
import type { AssetLoader } from '../../../core/world-types';
import { LoadQueue } from './queue';
import { UploadQueue } from './upload';
import { decodeBC, imageSize, trimKtx } from './textures';
import { batchModels, instanceModel, mergeByMaterial } from './instancing';
import { compressGlb } from '../../../../scripts/assets/compress.mjs';
import { checker, sampleGlb, sampleHdr } from '../../../../scripts/assets/fixtures.mjs';
import { encodeBC, encodeKtx2, encodePng } from '../../../../scripts/assets/image.mjs';
import { convertTexture } from '../../../../scripts/assets/texture.mjs';

const ab = (b: Uint8Array): ArrayBuffer => new Uint8Array(b).buffer;
function store(files: Record<string, Uint8Array | string>, cfg = {}) {
  const log: string[] = [];
  const bytes = Object.fromEntries(Object.entries(files).map(([k, v]) => [k, typeof v === 'string' ? Buffer.from(v) : v]));
  const index: AssetIndex = { format: 'asset-index', version: 1, total: { files: 1, bytes: 1e6 }, budgetBytes: 1e9, teams: {}, packs: [], files: Object.fromEntries(Object.entries(bytes).map(([k, v]) => [k, v.length])) };
  const io = createAssetIO(async (p) => { log.push(p); if (!bytes[p]) throw Object.assign(new Error('missing'), { code: 'ENOENT' }); return ab(bytes[p]); }, { index });
  return { a: new Assets(undefined, { io, ...cfg }), log };
}
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
afterEach(() => vi.unstubAllGlobals());

describe('queue', () => {
  it('orders by priority and limits concurrency', async () => {
    const q = new LoadQueue(2), order: number[] = []; let live = 0, peak = 0;
    await Promise.all([0, 10, 50, -5, 20].map((p) => q.push(async () => { order.push(p); peak = Math.max(peak, ++live); await sleep(2); live--; }, p).promise));
    expect(order).toEqual([50, 20, 10, 0, -5]); expect(peak).toBe(2);
  });
  it('spreads uploads', async () => {
    vi.useFakeTimers();
    const u = new UploadQueue(); u.budgetBytes = 10; u.budgetMs = 1000;
    const all = Promise.all([1, 2, 3].map(() => u.push(() => {}, 10)));
    expect(u.pending).toBe(2);
    await all;
    expect(u.stats.slices).toBe(3);
    vi.useRealTimers();
    const v = new UploadQueue(); v.budgetMs = 1000;
    const ps = Array.from({ length: 60 }, () => v.push(() => {}, 1000));
    expect(v.pending).toBe(0); await Promise.all(ps);
  });
});

describe('Assets', () => {
  const big = 'x'.repeat(600000);
  it('keeps legacy semantics', async () => {
    const { a, log } = store({ 'a.json': '{"v":1}', 'b.bin': big });
    const l: AssetLoader = a;
    expect(l.url('m/x.glb')).toBe('/__cursor/assets/m/x.glb');
    const p = l.json('a.json');
    expect(l.pending).toBe(1);
    expect(l.json('a.json')).toBe(p);
    expect(await p).toEqual({ v: 1 });
    expect(l.pending).toBe(0);
    expect(await l.tryLoad(l.json('missing.json'))).toBeNull();
    expect(log).toEqual(['a.json', 'missing.json']);
    await l.preload(['b.bin', 'nope.bin']);
    a.trim(); expect(a.stats().entries).toBe(4);
    l.release('b.bin'); l.release('missing.json'); l.release('nope.bin');
    expect(a.stats().entries).toBe(1);
    expect(assetManager(l)).toBe(a);
  });
  it('ref counts and evicts least recently used idle assets', async () => {
    const { a, log } = store({ '1.bin': big, '2.bin': big, '3.bin': big }, { memoryBudgetMB: 1.5 });
    const r1 = await a.acquire('1.bin'), r1b = await a.acquire('1.bin'), r2 = await a.acquire('2.bin');
    r1.release(); r1.release();
    r2.release();
    const r3 = await a.acquire('3.bin');
    expect(a.stats().evicted).toBe(1);
    expect([...a.cache.map.keys()]).toEqual(['b:1.bin', 'b:3.bin']);
    r1b.release(); r3.release();
    (await a.acquire('1.bin')).release();
    expect(log).toEqual(['1.bin', '2.bin', '3.bin']);
    expect(await a.findVariant('nope.png')).toBeNull();
    expect(log).toContain('nope.png');
  });
  it('reports progress and cancels', async () => {
    const { a, log } = store({ '1.bin': 'aaaa', '2.bin': 'bbbb' }, { concurrency: 1 });
    const seen: number[] = [];
    a.onProgress((p) => seen.push(p.ratio));
    const c = new AbortController();
    const first = a.load('1.bin', { priority: 10 }), second = a.load('2.bin', { signal: c.signal });
    c.abort();
    await expect(second).rejects.toMatchObject({ name: 'AbortError' });
    await first; await a.idle();
    expect(seen.at(-1)).toBe(1);
    await a.load('2.bin');
    expect(log).toContain('1.bin');
  });
  it('prefetches known files under a prefix', async () => {
    const { a, log } = store({ 'p/1.bin': 'a', 'p/2.bin': 'b', 'q.bin': 'c' });
    await a.prefetch(['p/']);
    expect(log.sort()).toEqual(['p/1.bin', 'p/2.bin']);
  });
  it('retries failed downloads over fetch', async () => {
    let n = 0;
    vi.stubGlobal('fetch', async () => { if (++n === 1) throw new TypeError('reset'); return new Response('[1]'); });
    expect(await new Assets(undefined, { retryDelayMs: 1 }).json('r.json')).toEqual([1]);
    expect(n).toBe(2);
  });
  it('leaves textures untouched unless downscaling is requested', async () => {
    const { a } = store({ 's.hdr': sampleHdr(2048, 8) }, { quality: 'low' });
    a.setQuality('ultra'); expect(a.stats().budgetMB).toBe(1750); expect(a.anisotropy).toBe(16);
    a.setQuality('low');
    expect(((await a.texture('s.hdr')).image as any).width).toBe(2048);
    expect(((await a.texture('s.hdr', { maxSize: 512 })).image as any).width).toBe(512);
    const b = new Assets(undefined, { downscale: true, quality: 'low' });
    expect(b.maxTextureSize).toBe(512);
  });
  it('loads meshopt glb and downscales data textures', async () => {
    const { glb } = await compressGlb(sampleGlb(24));
    expect(glb.length).toBeLessThan(sampleGlb(24).length * 0.6);
    const { a } = store({ 'm.glb': glb, 's.hdr': sampleHdr(64, 32), 't.ktx2': encodeKtx2(checker(64)) }, { maxTextureSize: 16 });
    const m = await a.model('m.glb');
    const g = (m.getObjectByName('pillar') as THREE.Mesh).geometry;
    expect(g.index!.count).toBe(24 * 24 * 6); expect(g.userData.shared).toBe(true);
    expect(((await a.texture('s.hdr')).image as any).width).toBe(16);
    const t = await a.texture('t.ktx2');
    expect((t.image as any).width).toBe(16); expect(t.mipmaps).toHaveLength(5);
    expect((t as any).isDataTexture).toBe(true);
    const inst = await a.instanced('m.glb', [{ x: 1 }, { x: 5 }]);
    expect(inst.meshes).toHaveLength(2);
    inst.dispose();
    a.dispose();
  });
});

describe('offline tools', () => {
  it('simplifies and keeps bounds in lossless mode', async () => {
    const r = await compressGlb(sampleGlb(32), { simplify: 0.3, error: 0.05, lossless: true });
    expect(r.trianglesAfter).toBeLessThan(r.trianglesBefore * 0.6);
    const { a } = store({ 'm.glb': r.glb });
    const box = new THREE.Box3().setFromObject((await a.gltf('m.glb')).scene);
    expect(box.max.y).toBeCloseTo(2.6, 1);
  });
  it('encodes images', () => {
    for (const alpha of [false, true]) {
      const img = checker(32, undefined, undefined, alpha), enc = encodeBC(img, alpha), dec = decodeBC(enc, 32, 32, alpha);
      let err = 0; for (let i = 0; i < dec.length; i++) err += Math.abs(dec[i] - img.data[i]);
      expect(err / dec.length).toBeLessThan(6);
    }
    const png = encodePng(checker(64));
    expect(imageSize(ab(convertTexture(png, 'png', { max: 16 })))).toEqual([16, 16]);
    const k = ab(convertTexture(png, 'ktx2', { codec: 'rgba' }));
    expect(new DataView(trimKtx(k, 8)).getUint32(20, true)).toBe(8);
  });
});

describe('instancing', () => {
  const root = new THREE.Group(), mat = new THREE.MeshStandardMaterial();
  for (let i = 0; i < 3; i++) {
    const g = new THREE.BoxGeometry(); g.setAttribute('wear', new THREE.BufferAttribute(new Float32Array(24).fill(0.5), 1));
    const m = new THREE.Mesh(g, mat); m.position.y = 10; m.position.x = i; root.add(m);
  }
  it('bakes local transforms and splits cells', () => {
    const g = instanceModel(root, [{ x: 5 }, { x: 500, color: 0xff0000 }], { cellSize: 100 });
    expect(g.meshes).toHaveLength(6);
    const m = new THREE.Matrix4(); g.setMatrix(1, new THREE.Matrix4().makeTranslation(1, 0, 0)); g.meshes[3].getMatrixAt(0, m);
    expect(m.elements[13]).toBe(10);
  });
  it('merges with custom attributes and batches', () => {
    const m = mergeByMaterial(root);
    expect(m.children).toHaveLength(1);
    expect((m.children[0] as THREE.Mesh).geometry.attributes.wear.count).toBe(72);
    expect(batchModels([{ root: m, placements: [{}, { x: 3 }] }]).instanceCount).toBe(2);
  });
});
