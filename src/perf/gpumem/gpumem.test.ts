import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { leanShadowMap } from '../../render/lighting/sun/shadowPass';
import { encode } from './encode';
import { gpuMemOn } from './flags';
import { eligible, packInPlace } from './packer';
import { ruleFor } from './rules';

const img = (w: number, h: number, f: (x: number, y: number) => number[], layers = 1) => {
  const px = new Uint8Array(w * h * 4 * layers);
  for (let i = 0; i < w * h * layers; i++) px.set(f(i % w, Math.floor(i / w) % h), i * 4);
  return px;
};
const smooth = (x: number, y: number) => [x * 3, y * 3, 128, 255];
const PX = new Uint8Array(512 * 512 * 4);
const tex = (w = 512, h = 512) => { const t = new THREE.DataTexture(PX, w, h); t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.colorSpace = THREE.SRGBColorSpace; return t; };

describe('gpu memory savings', () => {
  it('reads the off switch', () => {
    expect(gpuMemOn('tex', '')).toBe(true); expect(gpuMemOn('tex', '?gpumem=0')).toBe(false);
    expect(gpuMemOn('tex', '?gpumem=-shadow')).toBe(true); expect(gpuMemOn('shadow', '?gpumem=-shadow')).toBe(false);
  });

  it('encodes a full chain for every layer', () => {
    const e = encode({ px: img(64, 32, smooth, 3), w: 64, h: 32, layers: 3, srgb: true, minDb: 30 });
    expect(e.alpha).toBe(false); expect(e.mips.length).toBe(7); expect(e.mips[0].data.length).toBe(16 * 8 * 8 * 3);
    const a = encode({ px: img(16, 16, (x) => [200, 100, 50, x * 10]), w: 16, h: 16, layers: 1, srgb: false, minDb: 30 });
    expect(a.alpha).toBe(true); expect(a.mips[0].data.length).toBe(256);
  });

  it('rejects textures that compress badly', () => {
    let s = 1; const rnd = () => ((s = (s * 16807) % 2147483647) & 255);
    const e = encode({ px: img(64, 64, () => [rnd(), rnd(), rnd(), 255]), w: 64, h: 64, layers: 1, srgb: false, minDb: 34 });
    expect(e.mips.length).toBe(0);
  });

  it('picks only large mipmapped city textures', () => {
    expect(eligible(tex())).toBe(true); expect(eligible(tex(128, 128))).toBe(false);
    const t = tex(); t.minFilter = THREE.NearestFilter; expect(eligible(t)).toBe(false);
    expect(ruleFor('dAtlas', 'dress-uber', tex())).toBeTruthy();
    expect(ruleFor('dAtlas', 'landmark-x', tex())).toBeNull();
    expect(ruleFor('uHCol', 'hero-kart', tex())).toBeNull();
  });

  it('packs in place and hands the original back on repaint', () => {
    const t = tex() as any, e = encode({ px: img(8, 8, smooth), w: 8, h: 8, layers: 1, srgb: true, minDb: 0 });
    let back = 0; const io = packInPlace(t, e, () => back++);
    io.pack(); expect(t.isCompressedTexture).toBe(true); expect(t.isDataTexture).toBe(false);
    t.needsUpdate = true;
    expect(back).toBe(1); expect(t.isCompressedTexture).toBeUndefined(); expect(t.isDataTexture).toBe(true); expect(t.format).toBe(THREE.RGBAFormat); expect(t.mipmaps.length).toBe(0);
  });

  it('keeps colour under a zero mask and drops ignored alpha', () => {
    const px = img(64, 64, (x, y) => [x * 4, y * 4, (x ^ y) & 1 ? 90 : 60, x % 4 < 2 ? 0 : 255]);
    const job = { px, w: 64, h: 64, layers: 1, srgb: false, minDb: 0 };
    const plain = encode({ ...job, opaque: true }), masked = encode({ ...job, mask: true });
    expect(plain.alpha).toBe(false); expect(masked.alpha).toBe(true);
    expect([...masked.mips[0].data.subarray(8, 16)]).toEqual([...plain.mips[0].data.subarray(0, 8)]);
    expect(masked.db).toBeCloseTo(plain.db);
  });

  it('encodes the levels an owner built', () => {
    const chain = [4, 2, 1].map((n) => img(n, n, () => [10, 200, 30, 255]));
    const e = encode({ px: img(8, 8, smooth), w: 8, h: 8, layers: 1, srgb: true, minDb: 0, chain });
    expect(e.mips.map((m) => m.width)).toEqual([8, 4, 2, 1]);
    const t = tex() as any; t.generateMipmaps = false;
    t.mipmaps = Array.from({ length: 10 }, (_, i) => ({ data: new Uint8Array((512 >> i) ** 2 * 4), width: 512 >> i, height: 512 >> i }));
    expect(eligible(t)).toBe(false); expect(eligible(t, true)).toBe(true);
    t.mipmaps = t.mipmaps.slice(0, 5); expect(eligible(t, true)).toBe(false);
  });

  it('admits further atlases only by material and uniform', () => {
    const t = tex(); t.colorSpace = THREE.NoColorSpace;
    expect(ruleFor('bTiles', 'bayfront-photo', t)).toBeTruthy();
    expect(ruleFor('cbTex', 'circuit-b-solid', t)?.mask).toBe(true);
    expect(ruleFor('cTex', 'something-else', t)).toBeNull();
    expect(ruleFor('bAtlas', 'buildings-text', t)).toBeNull();
    expect(ruleFor('stCloth', 'standrig-fans', t)).toBeNull();
  });

  it('keeps the shadow depth format', () => {
    const m = leanShadowMap(256, 'sun', false);
    expect(m.texture.format).toBe(THREE.RedFormat); expect(m.depthTexture!.compareFunction).toBe(THREE.LessEqualCompare); expect(m.depthTexture!.type).toBe(THREE.UnsignedIntType);
  });
});
