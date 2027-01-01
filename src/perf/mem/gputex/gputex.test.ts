import * as THREE from 'three';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { contextLoss } from '../../../core/contextLoss';
import { isReleased } from '../../../core/releaseCopy';
import { encode } from '../../gpumem/encode';
import { stand } from '../../gpumem/pace';
import { packInPlace } from '../../gpumem/packer';
import { ruleFor as baseRule } from '../../gpumem/rules';
import { setMemSave } from '../flags';
import { encodeBlocks } from './codecs';
import { intact, releaseLevels, shedImage } from './copies';
import { paintedOnce } from './once';
import { fixedForGood, setCodecs, withExtra } from './rules';

const ruleFor = withExtra(baseRule);
import { heldAway, onCpu, parked, readable } from './source';

const img = (w: number, h: number, f: (x: number, y: number) => number[], layers = 1) => {
  const px = new Uint8Array(w * h * 4 * layers);
  for (let i = 0; i < w * h * layers; i++) px.set(f(i % w, Math.floor(i / w) % h), i * 4);
  return px;
};
const smooth = (x: number, y: number) => [x * 3, 200 - x * 2, (x + y) * 2, 255];

const W4 = [0, 4, 9, 13, 17, 21, 26, 30, 34, 38, 43, 47, 51, 55, 60, 64];
/** Reference decoder for one BC7 mode 6 block. */
function decode6(b: Uint8Array) {
  let at = 0;
  const get = (n: number) => { let v = 0; for (let i = 0; i < n; i++, at++) v |= ((b[at >> 3] >> (at & 7)) & 1) << i; return v; };
  expect(get(7)).toBe(64);
  const e = [[0, 0, 0, 0], [0, 0, 0, 0]];
  for (let c = 0; c < 4; c++) { e[0][c] = get(7) << 1; e[1][c] = get(7) << 1; }
  for (const k of [0, 1]) { const p = get(1); for (let c = 0; c < 4; c++) e[k][c] |= p; }
  return Array.from({ length: 16 }, (_, i) => { const w = W4[get(i ? 4 : 3)]; return e[0].map((a, c) => ((64 - w) * a + w * e[1][c] + 32) >> 6); });
}

const gpu = { extensions: { has: () => true } } as unknown as THREE.WebGLRenderer;

describe('gputex savings', () => {
  beforeEach(() => { setMemSave(true); setCodecs(gpu); contextLoss.canRelease = true; });
  afterEach(() => { setMemSave(false); setCodecs(null); contextLoss.canRelease = false; });

  it('writes BC7 blocks a decoder reads back', () => {
    for (const f of [(i: number) => [i * 16, 255 - i * 16, 40 + i * 8, 255], (i: number) => [255 - i * 16, i * 16, 200 - i * 8, 100 + i * 5], () => [90, 90, 91, 255]]) {
      const px = img(4, 4, (x, y) => f(y * 4 + x)), out = decode6(encodeBlocks('bc7', px, 4, 4, false));
      out.forEach((p, i) => p.forEach((v, c) => expect(Math.abs(v - px[i * 4 + c])).toBeLessThanOrEqual(3)));
    }
  });

  it('encodes whole and partial chains in each codec', () => {
    const px = img(16, 8, smooth, 2), job = { px, w: 16, h: 8, layers: 2, srgb: false, minDb: 30 };
    const a = encode({ ...job, codec: 'bc7' });
    expect(a.codec).toBe('bc7'); expect(a.mips.map((m) => m.data.length)).toEqual([256, 64, 32, 32, 32]);
    expect(encode({ ...job, codec: 'bc4' }).mips[0].data.length).toBe(128);
    expect(encode({ ...job, codec: 'bc5', chain: [img(8, 4, smooth, 2)] }).mips.length).toBe(2);
    expect(encode({ ...job, px: img(16, 8, (x, y) => [(x * 97 + y * 31) & 255, (x * 13 + y * 151) & 255, (x * y * 77) & 255, 255], 2), codec: 'bc7', minDb: 90 }).mips.length).toBe(0);
    expect(encode({ ...job, chain: [img(8, 4, smooth, 2)] }).mips[1].data.length).toBe(32);
  });

  it('falls back to BC7 for opaque textures BC1 cannot hold', () => {
    const px = img(64, 64, (x, y) => { const v = (x * 7 + y * 5) % 40; return [100 + v, 90 + v, 80 + v + ((x + y) & 1) * 6, 255]; });
    const job = { px, w: 64, h: 64, layers: 1, srgb: false, minDb: 0 };
    const a = encode(job).db, b = encode({ ...job, codec: 'bc7' }).db;
    expect(b).toBeGreaterThan(a);
    const minDb = (a + b) / 2;
    expect(encode({ ...job, minDb }).mips.length).toBe(0);
    expect(encode({ ...job, minDb, orBc7: true }).codec).toBe('bc7');
  });

  it('does not wake pixels other systems moved to the GPU', () => {
    const t: any = new THREE.DataTexture(new Uint8Array(4), 1, 1);
    Object.defineProperty(t.image, 'data', { configurable: true, get() { throw new Error('woken'); } });
    expect(heldAway(t.image)).toBe(true); expect(onCpu(t)).toBe(false); expect(intact(t.image, 1, 1)).toBe(true);
    const cv = {}; Object.defineProperty(cv, 'width', { get: () => 8 });
    expect(parked(cv)).toBe(true); expect(parked({ width: 8 })).toBe(false);
    const e = encode({ px: img(8, 8, smooth), w: 8, h: 8, layers: 1, srgb: false, minDb: 0 });
    expect(stand(t, e).image).toBe(t.image);
    expect(fixedForGood({ minDb: 35 })).toBe(false); expect(fixedForGood({ minDb: 35, gpu: true })).toBe(true);
  });

  it('adds rules only when switched on and supported', () => {
    const t = new THREE.DataTexture(new Uint8Array(4), 1, 1);
    expect(ruleFor('stCloth', 'standrig-fans', t)).toBeNull();
    expect(ruleFor('fTiles', 'fixtures-solid', t)).toBeNull();
    expect(ruleFor('fnKitMap', 'standrig-fans', t)?.codec).toBe('bc5');
    expect(ruleFor('bTiles', 'bayfront-photo', t)?.early).toBe(true);
    t.colorSpace = THREE.SRGBColorSpace;
    expect(ruleFor('dAtlas', 'dress-uber', t)?.shed).toBeUndefined();
    expect(ruleFor('dAtlas', 'dress-uber', paintedOnce(t))).toMatchObject({ final: true, shed: true });
    expect(ruleFor('kAtlas', 'it-street-b-kit', t)?.shed).toBeUndefined();
    expect(ruleFor('rpAtlas', 'road-signs', t)?.final).toBeUndefined();
    expect(ruleFor('uAtlas', 'transit-uber', t)?.final).toBeUndefined();
    expect(ruleFor('uAtlas', 'trackside-sign', t)?.final).toBeUndefined();
    setCodecs(null);
    expect(ruleFor('fnKitMap', 'standrig-fans', t)).toBeNull();
    setMemSave(false);
    expect(ruleFor('fAtlas', 'flyer-road', t)).toBeNull();
    expect(ruleFor('dAtlas', 'dress-uber', t)?.final).toBeUndefined();
    expect(ruleFor('bTiles', 'bayfront-photo', t)?.early).toBeUndefined();
  });

  it('releases compressed levels and hands the original back when the owner frees the texture', () => {
    const px = img(8, 8, smooth), e = encode({ px, w: 8, h: 8, layers: 1, srgb: false, minDb: 0 });
    const t: any = new THREE.DataTexture(px, 8, 8), home = t.source;
    const io = packInPlace(t, e, () => {}, stand(t, e), () => {});
    io.pack();
    let back = 0;
    expect(releaseLevels(t, home, () => { back++; io.unpack(false, true); })).toBeGreaterThan(0);
    expect(isReleased(t.mipmaps[0].data)).toBe(true); expect(t.source.dataReady).toBe(false); expect(t.image.data).toBe(px);
    t.dispose();
    expect(back).toBe(1); expect(t.source).toBe(home); expect(t.isDataTexture).toBe(true); expect(t.mipmaps.length).toBe(0);
  });

  it('forgets the saved mip chain of a texture packed for good', () => {
    const px = img(8, 8, smooth), e = encode({ px, w: 8, h: 8, layers: 1, srgb: false, minDb: 0 });
    const t: any = new THREE.DataTexture(px, 8, 8); t.mipmaps = [{ data: px, width: 8, height: 8 }];
    const io = packInPlace(t, e, () => {}, null, undefined, true);
    io.pack(); io.unpack(true);
    expect(t.mipmaps).toBe(e.mips);
  });

  it('recognises textures whose pixels are only on the GPU', () => {
    const t: any = new THREE.DataTexture(new Uint8Array(512 * 512 * 4), 512, 512);
    t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter;
    expect(onCpu(t)).toBe(true);
    t.image.data = { released: true, byteLength: 1 << 20 };
    expect(onCpu(t)).toBe(false); expect(readable(t, false)).toBe(true); expect(intact(t.image, 512, 512)).toBe(false);
    t.isCompressedTexture = true; t.format = THREE.RGB_S3TC_DXT1_Format;
    expect(readable(t, true)).toBe(false);
    const cv = { width: 64, height: 64, getContext() {} };
    expect(shedImage(cv)).toBe(true); expect(cv.width).toBe(0); expect(shedImage(cv)).toBe(false);
  });
});
