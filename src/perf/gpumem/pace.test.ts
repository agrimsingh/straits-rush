import * as THREE from 'three';
import { expect, it } from 'vitest';
import { encode } from './encode';
import { FRAME_MS, Pacer, stage } from './pace';
import { packInPlace } from './packer';

function clock(free = false) {
  let t = 0, frames = 0;
  const p = new Pacer(() => free, () => t, () => new Promise<void>((r) => setTimeout(() => { frames++; r(); }, 0)), async () => {});
  return { p, spend: (ms: number) => { t += ms; }, frames: () => frames };
}

it('holds work to a few ms per frame', async () => {
  const c = clock();
  for (let i = 0; i < 10; i++) { await c.p.ready(); c.p.run(() => c.spend(1)); }
  expect(c.p.total).toBe(10); expect(c.p.worstFrame).toBe(FRAME_MS); expect(c.frames()).toBeGreaterThanOrEqual(4);
  const d = new Uint8Array(5 << 20).fill(7), o = await c.p.copy(d);
  expect(o).not.toBe(d); expect(o[(5 << 20) - 1]).toBe(7);
});

function fake() {
  const props = new Map<any, any>(), sent: number[] = [];
  const gl: any = { TEXTURE_2D: 1, TEXTURE_2D_ARRAY: 2, isContextLost: () => false, err: 0, getError() { const e = gl.err; gl.err = 0; return e; },
    compressedTexSubImage2D: (...a: any[]) => { expect(a.length).toBe(8); sent.push(a[7].length); }, compressedTexSubImage3D: (...a: any[]) => { expect(a.length).toBe(10); sent.push(a[9].length); } };
  const r: any = { properties: { get: (o: any) => props.get(o) ?? {} }, getContext: () => gl, state: { bindTexture() {}, pixelStorei() {} },
    initTexture: (t: any) => { props.set(t, { __webglTexture: t.source }); t.addEventListener('dispose', () => props.delete(t)); } };
  return { r, sent, gl, props };
}

it('uploads beside the original and swaps it in', async () => {
  const px = new Uint8Array(64 * 64 * 4 * 2).fill(200), e = encode({ px, w: 64, h: 64, layers: 2, srgb: false, minDb: 0 });
  const t: any = new THREE.DataArrayTexture(px, 64, 64, 2), home = t.source, { r, sent } = fake();
  t.wrapS = THREE.RepeatWrapping;
  const s: any = await stage(r, t, e, clock(true).p, () => true);
  expect(sent.reduce((a, b) => a + b, 0)).toBe(e.mips.reduce((a, m) => a + m.data.byteLength, 0));
  expect(s.wrapS).toBe(THREE.RepeatWrapping); expect(t.isDataArrayTexture).toBe(true);
  const io = packInPlace(t, e, () => {}, s, () => r.initTexture(t));
  io.pack();
  expect(t.source).toBe(s.source); expect(t.image.data).toBe(px); expect(t.isCompressedArrayTexture).toBe(true);
  t.needsUpdate = true;
  expect(t.source).toBe(home); expect(t.isDataArrayTexture).toBe(true);
  expect(await stage(r, t, e, clock(true).p, () => false)).toBeNull();
});

it('leaves the original and frees the copy when an upload fails', async () => {
  const px = new Uint8Array(16 * 16 * 4 * 2).fill(200), e = encode({ px, w: 16, h: 16, layers: 2, srgb: false, minDb: 0 });
  const t: any = new THREE.DataArrayTexture(px, 16, 16, 2), home = t.source, f = fake();
  f.gl.compressedTexSubImage3D = () => { throw new TypeError('no such overload'); };
  await expect(stage(f.r, t, e, clock(true).p, () => true)).rejects.toThrow('overload');
  f.gl.compressedTexSubImage3D = () => { f.gl.err = 0x502; };
  await expect(stage(f.r, t, e, clock(true).p, () => true, true)).rejects.toThrow('0x502');
  expect(f.props.size).toBe(0); expect(t.source).toBe(home); expect(t.isDataArrayTexture).toBe(true);
});

it('gives the copy of a bitmap a plain image and hands the bitmap back', async () => {
  const e = encode({ px: new Uint8Array(16 * 16 * 4).fill(200), w: 16, h: 16, layers: 1, srgb: false, minDb: 0 });
  const img = { width: 16, height: 16, close() {} }, t: any = new THREE.Texture(img as any), f = fake();
  const s = await stage(f.r, t, e, clock(true).p, () => true, true);
  const io = packInPlace(t, e, () => {}, s, () => f.r.initTexture(t));
  io.pack(); expect(t.image).not.toBe(img); expect(t.image.width).toBe(16);
  io.unpack(); expect(t.image).toBe(img);
});

it('lets go of the original pixels of fixed textures and keeps the compressed levels', () => {
  const px = new Uint8Array(8 * 8 * 4).fill(90), e = encode({ px, w: 8, h: 8, layers: 1, srgb: false, minDb: 0 });
  const t: any = new THREE.DataTexture(px, 8, 8), io = packInPlace(t, e, () => {}, null, undefined, true);
  io.pack(); io.unpack(); t.needsUpdate = true;
  expect(t.image.data).toBeNull(); expect(t.isCompressedTexture).toBe(true); expect(t.mipmaps).toBe(e.mips);
});
