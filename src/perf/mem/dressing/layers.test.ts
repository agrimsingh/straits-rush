import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { encode } from '../../gpumem/encode';
import { eligible, packInPlace } from '../../gpumem/packer';
import { accepts, adopt, earlyRule, sample } from './atlas';
import { LayerEncoder, type LayerRule } from './layers';

function image(w: number, h: number, layers: number, alpha: boolean) {
  const px = new Uint8Array(w * h * 4 * layers);
  for (let l = 0; l < layers; l++) for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const o = ((l * h + y) * w + x) * 4;
    px[o] = (x * 3 + l * 40) & 255; px[o + 1] = (y * 2 + ((x * 7) % 13)) & 255; px[o + 2] = ((x + y) * 2) & 255;
    // The first layer stays opaque, so the shared alpha choice is exercised.
    px[o + 3] = alpha && l > 0 ? ((x * 5 + y * 3) & 255) : 255;
  }
  return px;
}

function stream(px: Uint8Array, w: number, h: number, layers: number, rule: LayerRule) {
  const e = new LayerEncoder(w, h, layers, rule), n = w * h * 4;
  for (let l = 0; l < layers; l++) e.add(px.slice(l * n, (l + 1) * n));
  return e.finish();
}

describe('layer encoder', () => {
  const cases: [string, LayerRule, boolean][] = [['opaque', { minDb: 0, opaque: true }, true], ['photo', { minDb: 0 }, true], ['masked', { minDb: 0, mask: true }, true]];
  for (const [name, rule, alpha] of cases) it(`matches the whole-array encoder (${name})`, () => {
    const px = image(64, 32, 3, alpha);
    const want = encode({ px, w: 64, h: 32, layers: 3, srgb: false, ...rule }), got = stream(px, 64, 32, 3, rule);
    expect(got.alpha).toBe(want.alpha);
    expect(got.db).toBeCloseTo(want.db, 9);
    expect(got.mips.length).toBe(want.mips.length);
    got.mips.forEach((m, i) => { expect(m.width).toBe(want.mips[i]!.width); expect(Buffer.from(m.data).equals(Buffer.from(want.mips[i]!.data))).toBe(true); });
  });

  it('refuses poor results and arrays without alpha', () => {
    expect(stream(image(64, 64, 2, true), 64, 64, 2, { minDb: 200 }).mips).toEqual([]);
    expect(stream(image(64, 64, 2, false), 64, 64, 2, { minDb: 0 }).mips).toEqual([]);
  });

  it('leaves a texture in the state the packer would', () => {
    const e = stream(image(64, 64, 2, true), 64, 64, 2, { minDb: 0 });
    const a = new THREE.DataArrayTexture(new Uint8Array(64 * 64 * 8), 64, 64, 2) as any;
    a.magFilter = THREE.LinearFilter; a.minFilter = THREE.LinearMipmapLinearFilter; a.generateMipmaps = true;
    packInPlace(a, e, () => {}, null, undefined, true).pack();
    const b = adopt(new THREE.DataArrayTexture(null, 64, 64, 2), { e, w: 64, h: 64, layers: 2, used: 2 }) as any;
    for (const k of ['isCompressedTexture', 'isCompressedArrayTexture', 'isDataArrayTexture', 'format', 'type', 'flipY', 'generateMipmaps', 'premultiplyAlpha', 'unpackAlignment', 'magFilter', 'minFilter', 'wrapR']) expect([k, b[k]]).toEqual([k, a[k]]);
    expect(b.image).toEqual(a.image);
    expect(eligible(b)).toBe(false);
  });

  it('checks one upload per kind and remembers a refusal', () => {
    const e = stream(image(64, 64, 3, true), 64, 64, 3, { minDb: 0 }), r = { e, w: 64, h: 64, layers: 3, used: 2 };
    const s = sample(r, true);
    expect([s.w, s.h, s.layers, s.e.mips[0]!.data.byteLength]).toEqual([16, 16, 2, 512]);
    const fake = (fail: boolean) => {
      const f = { uploads: 0, err: 0 };
      const gl = { getError: () => { const x = f.err; f.err = 0; return x; }, isContextLost: () => false };
      const g = { getContext: () => gl, state: { pixelStorei() {} }, initTexture() { f.uploads++; if (fail) f.err = 0x502; }, properties: { get: () => ({ __webglTexture: {} }) } };
      return { f, g: g as unknown as THREE.WebGLRenderer };
    };
    const t = adopt(new THREE.DataArrayTexture(null, 64, 64, 3), r);
    const good = fake(false), bad = fake(true);
    expect(accepts(good.g, t, r) && accepts(good.g, t, r)).toBe(true);
    expect(good.f.uploads).toBe(1);
    expect(accepts(bad.g, t, r) || accepts(bad.g, t, r)).toBe(false);
    expect(bad.f.uploads).toBe(1);
  });

  it('stays off without a context', () => { expect(earlyRule(undefined, 'cbTex', 'circuit-b-solid')).toBeNull(); });
});
