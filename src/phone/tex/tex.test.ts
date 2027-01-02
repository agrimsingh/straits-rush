import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import { AssetError, type AssetIndex } from '../../core/assets-io';
import { contextLoss } from '../../core/contextLoss';
import { decodeBlocks, gpuSupports } from './bc';
import { PhoneTexCache, candidates, type TexBackend } from './cache';
import { NO_CAPS, pickFormat, preferredFamily, type TexCaps } from './formats';
import { halvings, inspect } from './guard';
import { phoneTexture, releasePhoneTexture } from './index';
import { PhoneKtxLoader, texInfo, uploadAndFree } from './loader';
import { TranscoderPool, type WorkerLike } from './pool';
import { findRemap, registerPhoneRemap } from './remap';

// 16x16 with five mips: ETC1S sRGB and UASTC linear.
const ETC1S = 'q0tUWCAyMLsNChoKAAAAAAEAAAAQAAAAEAAAAAAAAAAAAAAAAQAAAAUAAAABAAAAyAAAACwAAAD0AAAAJAAAABgBAAAAAAAAUwEAAAAAAAB1AgAAAAAAAAwAAAAAAAAAAAAAAAAAAABxAgAAAAAAAAQAAAAAAAAAAAAAAAAAAABvAgAAAAAAAAIAAAAAAAAAAAAAAAAAAABtAgAAAAAAAAIAAAAAAAAAAAAAAAAAAABrAgAAAAAAAAIAAAAAAAAAAAAAAAAAAAAsAAAAAAAAAAIAKACjAQIAAwMAAAgAAAAAAAAAAAA/AAAAAAAAAAAA/////x8AAABLVFh3cml0ZXIAQmFzaXMgVW5pdmVyc2FsIDIuNTAAABIAFQBUAAAAVQAAADIAAAAAAAAAAAAAAAAAAAAMAAAAAAAAAAAAAAAAAAAAAAAAAAQAAAAAAAAAAAAAAAAAAAAAAAAAAgAAAAAAAAAAAAAAAAAAAAAAAAACAAAAAAAAAAAAAAAAAAAAAAAAAAIAAAAAAAAAAAAAACBAFIABAABBWCNqcwLhHsAbCAEABIFdcNlgbYJvBxCFYQAAQBjGEYCZXygCMAFAAABAEAB5QUPygFXIVPTOlWLbxjc/T12AUUWjl0OSe2/6NQFVA4SCgoavqqr6//r6+vr////Xv9lxBXh9fQVlZWVlZWVldfDgxVVQUFBQVVUVUNfU0ki1srIyMDD4KigoKCguKCjQNygo0NeHB87Pz4eibfH6enmZ2gcAwZSAAQAAABDWPy9DXwKYAgAAACAIgMrh8LEDNGwaAGBQqoE/DAQAEwAAAAAAAAggAK4A/gJSASqOSQFmxTTSLRk8/PjY9iQ=';
const UASTC = 'q0tUWCAyMLsNChoKAAAAAAEAAAAQAAAAEAAAAAAAAAAAAAAAAQAAAAUAAAACAAAAyAAAACwAAAD0AAAAJAAAAAAAAAAAAAAAAAAAAAAAAACsAQAAAAAAALcAAAAAAAAAAAEAAAAAAABjAQAAAAAAAEkAAAAAAAAAQAAAAAAAAABKAQAAAAAAABkAAAAAAAAAEAAAAAAAAAAxAQAAAAAAABkAAAAAAAAAEAAAAAAAAAAYAQAAAAAAABkAAAAAAAAAEAAAAAAAAAAsAAAAAAAAAAIAKACmAQEAAwMAABAAAAAAAAAAAAB/AAAAAAAAAAAA/////x8AAABLVFh3cml0ZXIAQmFzaXMgVW5pdmVyc2FsIDIuNTAAACi1L/0gEIEAAHe2VvYfWGsBAAAAAAAAAAAotS/9IBCBAAAbEe/hXud9LfP/lpmWmZaZKLUv/SAQgQAAG8YlpR2vHUccJwLPEst9Eii1L/0gQAECABPIO6wA2qNGkD5I4nRXUQBT6AUkFB0jXo49CICW3nYA28wiYqJTYIEMIwUjn0zvWNPc3bDGFeAfsigg1NR+AgAotS/9YAAAbQUA8ggiLYDFaQwE7ARh3MJyh6DaBagzAPFAGITnLq0WLYKySbnbg0dShml9KdZohMhOAVdZpqEULAfieoItQcWpCP1AxLIUPvCBjxGnBeTa5JWmae6RuKEXAHhsRVQ6vuGDAPlrwN0kmisebqhEdA8XiamzugJs69y5TW7dunQen56QwXbp+Tw+550NFg4AG0qUmSVAgKDwEJwFDs18HCDKGx4C2lR2h2oSc8fGqp4=';
const bytes = (b64: string) => { const b = Buffer.from(b64, 'base64'); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer; };

const dir = join(dirname(createRequire(import.meta.url).resolve('three')), '../examples/jsm/libs/basis');
const source = async () => {
  const w = readFileSync(join(dir, 'basis_transcoder.wasm'));
  // The glue expects CommonJS globals under Node.
  const js = `var require = globalThis.__texRequire, __filename = 'basis.js', __dirname = '.';\n${readFileSync(join(dir, 'basis_transcoder.js'), 'utf8')}`;
  (globalThis as any).__texRequire = createRequire(import.meta.url);
  return { js, wasm: w.buffer.slice(w.byteOffset, w.byteOffset + w.byteLength) as ArrayBuffer };
};
const PHONE: TexCaps = { ...NO_CAPS, astc: true, etc2: true };
const loader = (caps = PHONE) => new PhoneKtxLoader(caps, new TranscoderPool({ source, spawn: null }));
const index = (...files: string[]) => ({ format: 'asset-index', version: 1, files: Object.fromEntries(files.map((f) => [f, 1])), packs: [] }) as unknown as AssetIndex;

function backend(files: Record<string, () => ArrayBuffer>, idx: AssetIndex | null) {
  const l = loader(), reads: string[] = [];
  const b: TexBackend = {
    index: async () => idx,
    read: async (p) => { reads.push(p); if (!files[p]) throw new AssetError(p, 404); return files[p](); },
    ktx: (buf, max) => l.parse(buf, max),
    image: async () => new THREE.Texture(),
    upload: () => {},
  };
  return { b, reads };
}

describe('phone textures', () => {
  it('prefers ASTC, then ETC2, then BC, then RGBA', () => {
    const all: TexCaps = { astc: true, etc2: true, bc7: true, s3tc: true, rgtc: true };
    expect(preferredFamily({ caps: all })).toBe('astc');
    expect(preferredFamily({ caps: { ...all, astc: false } })).toBe('etc2');
    expect(preferredFamily({ caps: { ...NO_CAPS, s3tc: true } })).toBe('bc');
    expect(preferredFamily({ caps: NO_CAPS })).toBe('rgba');
    expect(pickFormat({ caps: all }, 'uastc', false)).toBe('astc4x4');
    expect(pickFormat({ caps: all }, 'etc1s', true)).toBe('astc4x4');
    expect(pickFormat({ caps: all }, 'etc1s', false)).toBe('etc2-rgb');
    expect(pickFormat({ caps: all, force: 'astc' }, 'etc1s', false)).toBe('astc4x4');
    expect(pickFormat({ caps: { ...NO_CAPS, bc7: true, s3tc: true } }, 'uastc', true)).toBe('bc7');
    expect(pickFormat({ caps: { ...NO_CAPS, s3tc: true } }, 'uastc', true)).toBe('bc3');
  });

  it('transcodes real files and skips mips above maxSize', async () => {
    const t = await loader().parse(bytes(UASTC), 8);
    expect(t.format).toBe(THREE.RGBA_ASTC_4x4_Format);
    expect(t.mipmaps.length).toBe(4);
    expect(texInfo(t)).toMatchObject({ codec: 'uastc', width: 8, format: 'astc4x4' });
    const e = await loader(NO_CAPS).parse(bytes(ETC1S));
    expect(e.colorSpace).toBe(THREE.SRGBColorSpace);
    expect(texInfo(e)!.bytes).toBe((256 + 64 + 16 + 4 + 1) * 4);
  });

  it('resolves siblings through the index and probes without one', async () => {
    expect(candidates('phone/a/x.webp', index('phone/a/x.ktx2', 'phone/a/x.webp'))).toEqual(['phone/a/x.ktx2']);
    expect(candidates('phone/a/x.webp', index('phone/a/x.webp'))).toEqual(['phone/a/x.webp']);
    expect(candidates('phone/a/x.ktx2', index('phone/a/x.png'))).toEqual(['phone/a/x.png']);
    const { b, reads } = backend({ 'phone/a/x.png': () => new ArrayBuffer(8) }, null);
    await new PhoneTexCache(b).load('phone/a/x.png');
    expect(reads).toEqual(['phone/a/x.ktx2', 'phone/a/x.png']);
  });

  it('shares one texture and frees it with the last reference', async () => {
    const { b, reads } = backend({ 'phone/a/x.ktx2': () => bytes(ETC1S) }, index('phone/a/x.ktx2'));
    const c = new PhoneTexCache(b);
    const [t1, t2] = await Promise.all([c.load('phone/a/x.webp'), c.load('/__cursor/assets/phone/a/x.ktx2')]);
    expect(t1).toBe(t2);
    expect(reads.length).toBe(1);
    const gone = vi.fn();
    t1.addEventListener('dispose', gone);
    c.release('phone/a/x.webp');
    expect(gone).not.toHaveBeenCalled();
    c.release('phone/a/x.ktx2');
    expect(gone).toHaveBeenCalledTimes(1);
    expect(c.list()).toEqual([]);
    await expect(c.load('phone/a/none.webp')).rejects.toThrow();
    expect(c.release('phone/a/none.webp')).toBe(false);
  });

  it('frees the CPU copy after upload and reloads it when a sampler setting changes', async () => {
    contextLoss.canRelease = true;
    const r = { initTexture() {}, properties: { get: () => ({ __webglTexture: {} }) } } as any;
    const { b, reads } = backend({ 'phone/a/x.ktx2': () => bytes(ETC1S) }, index('phone/a/x.ktx2'));
    const sent: boolean[] = [];
    b.upload = (t, free) => { sent.push(ArrayBuffer.isView((t.mipmaps[0] as any).data)); uploadAndFree(r, t, free); };
    const c = new PhoneTexCache(b), t = await c.load('phone/a/x.webp', { flipY: true, repeat: true });
    expect(t.source.dataReady).toBe(false);
    expect(ArrayBuffer.isView((t.mipmaps[0] as any).data)).toBe(false);
    expect(c.list()[0].freed).toBeGreaterThan(0);
    const v = t.version;
    t.anisotropy = 8; t.wrapS = THREE.MirroredRepeatWrapping; t.needsUpdate = true;
    expect(t.version).toBe(v);
    await vi.waitFor(() => expect(sent.length).toBe(2));
    contextLoss.canRelease = false;
    expect(sent).toEqual([true, true]);
    expect(reads.length).toBe(2);
    expect(t.anisotropy).toBe(8);
    expect(t.source.dataReady).toBe(false);
    expect(new THREE.Vector2(0.25, 0.1).applyMatrix3(t.matrix).y).toBeCloseTo(0.9);
    const copy = t.clone(); copy.updateMatrix();
    expect(new THREE.Vector2(0.25, 0.1).applyMatrix3(copy.matrix).y).toBeCloseTo(0.9);
  });

  it('falls back to the source image when a .ktx2 cannot be transcoded', async () => {
    const { b } = backend({ 'phone/a/x.ktx2': () => bytes(ETC1S), 'phone/a/x.webp': () => new ArrayBuffer(8) }, index('phone/a/x.ktx2', 'phone/a/x.webp'));
    b.ktx = async () => { throw new Error('no transcoder'); };
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const c = new PhoneTexCache(b);
    await c.load('phone/a/x.webp');
    warn.mockRestore();
    expect(c.list()[0].path).toBe('phone/a/x.webp');
  });

  it('stacks layers of mixed codecs into one array', async () => {
    const l = loader();
    const { b } = backend({ 'a.ktx2': () => bytes(ETC1S), 'b.ktx2': () => bytes(UASTC) }, index('a.ktx2', 'b.ktx2'));
    b.array = (bufs, max) => l.parseArray(bufs, max);
    const c = new PhoneTexCache(b), t = (await c.loadArray('set', ['a.webp', 'b.webp'])) as any;
    expect(t.isCompressedArrayTexture).toBe(true);
    expect(t.image.depth).toBe(2);
    expect(t.format).toBe(THREE.RGBA_ASTC_4x4_Format);
    expect(t.mipmaps[0].data.byteLength).toBe(512);
    expect(c.release('set')).toBe(true);
  });

  it('transcodes inline when workers cannot start', async () => {
    const spawn = (): WorkerLike => {
      const w: WorkerLike = { onmessage: null, onerror: null, terminate() {}, postMessage: (m: any, tr?: Transferable[]) => { if (tr) { structuredClone(m, { transfer: tr as any }); setTimeout(() => w.onerror!({}), 1); } } };
      return w;
    };
    const l = new PhoneKtxLoader(PHONE, new TranscoderPool({ limit: 2, spawn, source }));
    const ts = await Promise.all([1, 2, 3, 4, 5].map(() => l.parse(bytes(UASTC))));
    expect(ts.every((t) => t.format === THREE.RGBA_ASTC_4x4_Format)).toBe(true);
    expect(l.pool.workers).toBe(0);
  });

  it('limits workers and stops them when idle', async () => {
    let alive = 0, peak = 0;
    const spawn = (): WorkerLike => {
      peak = Math.max(peak, ++alive);
      const w: WorkerLike = { onmessage: null, onerror: null, terminate: () => { alive--; }, postMessage: (m: any) => { if (m.id) setTimeout(() => w.onmessage!({ data: { id: m.id, r: {} } } as any), 2); } };
      return w;
    };
    const p = new TranscoderPool({ limit: 8, idleMs: 10, spawn, source: async () => ({ js: '', wasm: new ArrayBuffer(1) }) });
    await Promise.all(Array.from({ length: 10 }, () => p.run({ buf: new ArrayBuffer(1), max: 8, caps: NO_CAPS })));
    expect(peak).toBe(2);
    await new Promise((r) => setTimeout(r, 40));
    expect(alive).toBe(0);
    expect(p.workers).toBe(0);
  });

  it('remaps exact paths and folders', () => {
    const off = registerPhoneRemap({ 'v/a.jpg': 'phone/v/a.ktx2', 'v/': 'phone/v/' });
    expect(findRemap('v/a.jpg')?.to).toBe('phone/v/a.ktx2');
    expect(findRemap('/__cursor/assets/v/b/c.bin')?.to).toBe('phone/v/b/c.bin');
    off();
    expect(findRemap('v/a.jpg')).toBeNull();
  });

  it('keeps BC data off GPUs without it', () => {
    expect(gpuSupports(THREE.RGBA_S3TC_DXT5_Format, PHONE)).toBe(false);
    const red = new Uint8Array([0x00, 0xf8, 0, 0, 0, 0, 0, 0]);
    expect([...decodeBlocks(THREE.RGB_S3TC_DXT1_Format, red, 4, 4).slice(0, 4)]).toEqual([255, 0, 0, 255]);
    expect(decodeBlocks(THREE.RED_RGTC1_Format, new Uint8Array([200, 0, 0, 0, 0, 0, 0, 0]), 4, 4)[0]).toBe(200);
    const t = new THREE.CompressedTexture([{ data: red, width: 4, height: 4 }] as any, 4, 4, THREE.RGB_S3TC_DXT1_Format as any);
    inspect(t, PHONE, 512);
    expect(t.format).toBe(THREE.RGBAFormat);
    expect(halvings(2048, 2048, 512)).toBe(2);
    expect(halvings(512, 576, 512)).toBe(0);
  });

  it('passes through to stand-in asset loaders', async () => {
    const assets = { texture: vi.fn(async () => new THREE.Texture()), release: vi.fn() } as any;
    await phoneTexture({ assets, renderer: null as any }, 'x.webp');
    releasePhoneTexture({ assets, renderer: null as any }, 'x.webp');
    expect(assets.texture).toHaveBeenCalledWith('x.webp', { srgb: true, repeat: false, flipY: false });
    expect(assets.release).toHaveBeenCalledWith('x.webp');
  });
});
