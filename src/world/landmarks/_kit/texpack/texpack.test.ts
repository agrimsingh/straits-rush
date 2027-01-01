import * as THREE from 'three';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { decodeBC } from '../../../engine/assets/textures';
import { guessBakes, prefetch, takePrefetched } from '../bake/prefetch';
import { signLayout } from '../extras';
import { bakedVariant, extendUber } from '../material';
import { compress } from './bc';
import { compressedCopy, CREDIT, creditOpen, expectedRatio, extUniforms, packCredit, packTextures, setTexPack, textureBytes } from './index';
import type { PackJob } from './pack.worker';

function image(w: number, h: number, alpha: boolean) {
  const px = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = (y * w + x) * 4, v = (x + y) / (w + h);
    px[i] = 40 + 180 * v; px[i + 1] = 60 + 120 * v; px[i + 2] = 90 + 20 * Math.sin(x / 5); px[i + 3] = alpha ? (x % 32) * 8 : 255;
  }
  return px;
}

describe('texture compression', () => {
  for (const alpha of [false, true]) it(`round-trips ${alpha ? 'BC3' : 'BC1'} with mips`, () => {
    const px = image(64, 48, alpha), p = compress(px, 64, 48, true);
    expect(p.alpha).toBe(alpha);
    expect(p.mips[p.mips.length - 1]).toMatchObject({ width: 1, height: 1 });
    const out = decodeBC(p.mips[0].data, 64, 48, alpha);
    let e = 0;
    for (let i = 0; i < px.length; i++) e += (px[i] - out[i]) ** 2;
    expect(10 * Math.log10((255 * 255) / (e / px.length))).toBeGreaterThan(34);
  });

  it('keeps sampling settings and frees with its source', () => {
    const px = image(16, 16, false), t = new THREE.DataTexture(px, 16, 16);
    t.colorSpace = THREE.SRGBColorSpace; t.wrapS = THREE.RepeatWrapping; t.anisotropy = 8;
    const c = compressedCopy(t, compress(px, 16, 16, true));
    expect([c.colorSpace, c.wrapS, c.anisotropy, c.flipY]).toEqual([THREE.SRGBColorSpace, THREE.RepeatWrapping, 8, false]);
    expect(textureBytes(c)).toBeLessThan(textureBytes(t));
    let freed = false; c.addEventListener('dispose', () => { freed = true; });
    t.dispose();
    expect(freed).toBe(true);
  });

  it('finds extension uniforms on baked copies', () => {
    const uniforms = { u: { value: 1 } }, m = extendUber({ id: 'pack-test', code: '', uniforms });
    expect(extUniforms(bakedVariant(m, {})!)).toBe(uniforms);
  });
});

describe('sign layout', () => {
  it('packs cells without overlap', () => {
    const w = [1800, 300, 300, 900, 700, 250, 1200], L = signLayout(w, 128);
    expect(L.W % 4 + L.H % 4).toBe(0);
    expect(L.W * L.H).toBeLessThan(2048 * 128 * w.length * 0.7);
    L.at.forEach(([x, y], i) => {
      expect(x + w[i]).toBeLessThanOrEqual(L.W); expect(y + 128).toBeLessThanOrEqual(L.H);
      L.at.forEach(([x2, y2], j) => { if (i !== j && y === y2) expect(x + w[i] <= x2 || x2 + w[j] <= x).toBe(true); });
    });
  });
});

describe('bake prefetch', () => {
  it('picks the newest revision and hands each file over once', async () => {
    const files = ['landmarks/a/one/bake-lod0.bin', 'landmarks/a/one/r3/bake-lod0.bin', 'landmarks/a/body/bake-lod0.bin', 'landmarks/a/body/bake-lod1.bin', 'landmarks/ab/bake-lod0.bin'];
    expect(guessBakes(files, 'a', 0)).toEqual(['a/one/r3/bake-lod0.bin', 'a/body/bake-lod0.bin']);
    const buf = new ArrayBuffer(4);
    prefetch('a/x', async () => buf);
    expect(await takePrefetched('a/x')).toBe(buf);
    expect(takePrefetched('a/x')).toBeUndefined();
  });
});

describe('counting textures that wait for compression', () => {
  type Reply = (job: PackJob) => { packed?: ReturnType<typeof compress>; error?: string } | null;
  let reply: Reply, crash = false;
  class FakeWorker {
    onmessage: ((e: { data: unknown }) => void) | null = null;
    onerror: ((e: { message: string }) => void) | null = null;
    postMessage(job: PackJob) {
      setTimeout(() => {
        if (crash) { this.onerror?.({ message: 'gone' }); return; }
        const r = reply(job);
        if (r) this.onmessage?.({ data: { n: job.n, ...r } });
      }, 0);
    }
    terminate() {}
  }
  const renderer = { isWebGLRenderer: true, extensions: { has: () => true }, initTexture() {} } as unknown as THREE.WebGLRenderer;
  const small = compress(image(16, 16, false), 16, 16, false);
  const px = new Uint8Array(512 * 512 * 4);
  const make = () => {
    const t = new THREE.DataTexture(px, 512, 512);
    t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter;
    return t;
  };
  const queue = (t: THREE.Texture) => new Promise<void>((done) => { packTextures(new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshStandardMaterial({ map: t })), done); });
  const settle = () => new Promise((r) => setTimeout(r, 0));
  beforeEach(() => { vi.stubGlobal('Worker', FakeWorker); vi.stubGlobal('OffscreenCanvas', class {}); vi.spyOn(console, 'warn').mockImplementation(() => {}); reply = () => ({ packed: small }); crash = false; });
  afterEach(() => { setTexPack(null); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

  it('estimates between BC1 and BC3', () => {
    expect(expectedRatio(0, 0)).toBe(CREDIT.ratio);
    expect(expectedRatio(100e6, 85e6)).toBeCloseTo(0.15);
    expect(expectedRatio(100e6, 10e6)).toBe(CREDIT.maxRatio);
  });

  it('counts a waiting texture at its expected size, then at its real one', async () => {
    let open!: () => void;
    setTexPack(renderer, { credit: true, after: new Promise<void>((r) => (open = r)) });
    const t = make(), raw = textureBytes(t), done = queue(t);
    expect(creditOpen(performance.now() + 10 * CREDIT.stallMs)).toBe(true);
    expect(packCredit(t.source, raw)).toBeCloseTo(raw * (1 - expectedRatio()));
    open(); await done;
    expect(packCredit(t.source, raw)).toBeCloseTo(raw - textureBytes(compressedCopy(t, small)));
  });

  it('counts full size when credit is off', async () => {
    setTexPack(renderer);
    const t = make(), done = queue(t);
    expect(packCredit(t.source, 1000)).toBe(0);
    await done;
  });

  it('withdraws the allowance after repeated failures', async () => {
    setTexPack(renderer, { credit: true });
    await queue(make());
    reply = () => ({ error: 'no' });
    for (let k = 0; k < CREDIT.maxFails; k++) { const t = make(); await queue(t); expect(packCredit(t.source, 1000)).toBe(0); }
    reply = () => ({ packed: small });
    const t = make(), done = queue(t);
    expect(packCredit(t.source, 1000)).toBe(0);
    await done;
    expect(creditOpen()).toBe(true);
  });

  it('withdraws the allowance when the worker dies or stalls', async () => {
    setTexPack(renderer, { credit: true });
    crash = true;
    await queue(make());
    expect(creditOpen()).toBe(false);
    crash = false;
    setTexPack(renderer, { credit: true });
    await settle();
    const t = make(), done = queue(t);
    expect(creditOpen(performance.now() + CREDIT.stallMs + 1000)).toBe(false);
    expect(packCredit(t.source, 1000, false)).toBe(0);
    await done;
  });
});
