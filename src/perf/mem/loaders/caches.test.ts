import * as THREE from 'three';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { contextLoss } from '../../../core/contextLoss';
import { AssetPack } from '../../../world/engine/assets/pack';
import { compress } from '../../../world/landmarks/_kit/texpack/bc';
import { compressedCopy, textureBytes } from '../../../world/landmarks/_kit/texpack';
import { setMemSave } from '../flags';
import { dropParserBytes, IdleDrop } from './idle';
import { shedLater, shedOriginal, shedStats } from './shed';

function packFile(body: number[]) {
  const toc = new TextEncoder().encode(JSON.stringify({ entries: { a: [0, body.length, body.length, 0] } }));
  const at = 16 + toc.length, out = new Uint8Array(at + body.length + 8);
  const json = new TextEncoder().encode(JSON.stringify({ entries: { a: [at + 8, body.length, body.length, 0] } }));
  const dv = new DataView(out.buffer);
  dv.setUint32(0, 0x4b505253, true); dv.setUint16(4, 1, true); dv.setUint32(8, json.length, true); dv.setUint32(12, json.length, true);
  out.set(json, 16); out.set(body, at + 8);
  return out.buffer;
}

describe('idle packs', () => {
  it('drops only keys left alone', () => {
    let t = 0; const gone: string[] = [];
    const d = new IdleDrop<string>(100, (k) => gone.push(k), () => t);
    d.touch('a'); t = 60; d.touch('b'); t = 120; d.sweep();
    expect(gone).toEqual(['a']);
    t = 200; d.sweep();
    expect(gone).toEqual(['a', 'b']);
    d.touch('a'); t = 500; d.sweep();
    expect(gone.length).toBe(2);
    t = 600; d.sweep();
    expect(gone).toEqual(['a', 'b', 'a']);
  });

  it('fetches a parked pack once more on the next reads', async () => {
    let reads = 0;
    const buf = packFile([1, 2, 3, 4]);
    const pk = await AssetPack.open('x', { read: async () => { reads++; return buf.slice(0); }, readRange: async () => { throw new Error('no ranges'); } }, { mode: 'whole' });
    const touched = vi.fn();
    pk.watch(touched);
    pk.park();
    expect(pk.resident).toBe(0);
    const [a, b] = await Promise.all([pk.read('a'), pk.readRange('a', 1, 2)]);
    expect([...new Uint8Array(a)]).toEqual([1, 2, 3, 4]);
    expect([...new Uint8Array(b)]).toEqual([2, 3]);
    expect(reads).toBe(2);
    expect(pk.resident).toBe(buf.byteLength);
    expect(touched).toHaveBeenCalled();
  });
});

describe('shedding originals of compressed textures', () => {
  const W = 8, H = 8;
  const make = (flip = false) => {
    const px = new Uint8Array(W * H * 4);
    for (let i = 0; i < W * H; i++) px.set(i < W * 4 ? [255, 0, 0, 255] : [0, 0, 255, 255], i * 4);
    const t = new THREE.DataTexture(px, W, H);
    t.generateMipmaps = true; t.flipY = flip;
    const up = flip ? new Uint8Array(px.length).map((_, i) => px[(H - 1 - Math.floor(i / (W * 4))) * W * 4 + (i % (W * 4))]) : px;
    return { t, c: compressedCopy(t, compress(up, W, H, false)) };
  };
  beforeEach(() => { setMemSave(true); contextLoss.canRelease = true; });
  afterEach(() => { setMemSave(false); contextLoss.canRelease = false; vi.useRealTimers(); });

  it('keeps the size and rebuilds pixels before another upload', () => {
    for (const flip of [false, true]) {
      const { t, c } = make(flip), before = textureBytes(t), n = shedStats.restored;
      expect(shedOriginal(t, c, false)).toBe(true);
      expect(shedOriginal(t, c, false)).toBe(false);
      expect(ArrayBuffer.isView((t.image as any).data)).toBe(false);
      expect(textureBytes(t)).toBe(before);
      expect((t.image as any).complete).toBe(true);
      const d = (t.image as any).data as Uint8Array;
      expect(d[0]).toBeGreaterThan(240); expect(d[2]).toBeLessThan(10);
      expect(shedStats.restored).toBe(n + 1);
    }
  });

  it('leaves textures alone when off or repainted', () => {
    vi.useFakeTimers();
    const a = make();
    setMemSave(false);
    expect(shedOriginal(a.t, a.c, false)).toBe(false);
    setMemSave(true);
    shedLater(a.t, a.c, false, 10);
    a.t.needsUpdate = true;
    vi.advanceTimersByTime(20);
    expect(ArrayBuffer.isView((a.t.image as any).data)).toBe(true);
  });
});

describe('parsed models', () => {
  it('clears parser bytes', () => {
    setMemSave(true);
    const removeAll = vi.fn(), ext = { body: new ArrayBuffer(4) as ArrayBuffer | null };
    dropParserBytes({ parser: { cache: { removeAll }, extensions: { KHR_binary_glTF: ext, KHR_mesh_quantization: true } } });
    expect(removeAll).toHaveBeenCalled();
    expect(ext.body).toBeNull();
    setMemSave(false);
  });
});
