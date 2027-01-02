import * as THREE from 'three';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { contextLoss } from '../../../core/contextLoss';
import { isReleased } from '../../../core/releaseCopy';
import { pack as packTree, unpack } from '../../../world/landmarks/_kit/offload/pack';
import { creditOpen, packCredit, packTextures, setTexPack } from '../../../world/landmarks/_kit/texpack';
import { encodeLevel } from '../../../world/landmarks/_kit/texpack/bc';
import { setMemSave } from '../flags';
import { canRepaint, Lanes } from './lmpack';
import { isShed } from './shed';

const N = 512;
const px = () => new Uint8Array(N * N * 4).fill(200);
const blocks = encodeLevel(new Uint8Array(64).fill(200), 4, 4, false);
let jobs = 0, crash = false;
const pack = (m: THREE.Object3D) => new Promise<void>((done) => { expect(packTextures(m, done)).toBeUndefined(); });
class FakeWorker {
  onmessage: ((e: { data: unknown }) => void) | null = null;
  onerror: ((e: { message: string }) => void) | null = null;
  postMessage(j: { n: number }) { jobs++; setTimeout(() => (crash ? this.onerror?.({ message: 'gone' }) : this.onmessage?.({ data: { n: j.n, packed: { alpha: false, mips: [{ data: blocks.slice(), width: N, height: N }] } } })), 1); }
  terminate() {}
}
const renderer = { isWebGLRenderer: true, extensions: { has: () => true }, initTexture() {} } as unknown as THREE.WebGLRenderer;
const make = () => { const t = new THREE.DataTexture(px(), N, N); t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.needsUpdate = true; return t; };
const mesh = (t: THREE.Texture) => new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshStandardMaterial({ map: t }));
const mapOf = (m: THREE.Mesh) => (m.material as THREE.MeshStandardMaterial).map!;
const tick = () => new Promise((r) => setTimeout(r, 10));

describe('lean landmark compression', () => {
  beforeEach(() => {
    setMemSave(true); contextLoss.canRelease = true; jobs = 0;
    vi.stubGlobal('Worker', FakeWorker); vi.stubGlobal('OffscreenCanvas', class {});
    setTexPack(renderer, { credit: true, after: new Promise(() => {}) });
  });
  afterEach(() => { setTexPack(null); setMemSave(false); contextLoss.canRelease = false; vi.unstubAllGlobals(); });

  it('compresses before the gate opens and frees both copies', async () => {
    const t = make(), m = mesh(t);
    await pack(m); await tick();
    const c = mapOf(m);
    expect((c as THREE.CompressedTexture).isCompressedTexture).toBe(true);
    expect(isReleased((c.mipmaps[0] as any).data)).toBe(true);
    expect(isShed(t)).toBe(true);
    expect(packCredit(t.source, 1e6)).toBeGreaterThan(0);
    const again = mesh(t);
    expect(packTextures(again)).toBeUndefined();
    expect(mapOf(again)).toBe(c);
  });

  it('forgets on a real dispose and compresses a repainted original again', async () => {
    const t = make(), m = mesh(t);
    canRepaint(t, () => ({ data: px(), width: N, height: N }));
    await pack(m); await tick();
    const c = mapOf(m);
    t.dispose();
    expect(mapOf(m)).toBe(t);
    expect(isShed(t)).toBe(false);
    const next = mesh(t);
    await pack(next);
    expect(jobs).toBe(2);
    expect(mapOf(next)).not.toBe(c);
    expect((mapOf(next) as THREE.CompressedTexture).isCompressedTexture).toBe(true);
  });

  it('runs jobs side by side up to the width', async () => {
    const lanes = new Lanes<any, any>(() => new FakeWorker() as any, () => 2, 5000, 1);
    let now = 0, most = 0;
    await Promise.all([1, 2, 3, 4, 5].map(() => lanes.run(async () => { most = Math.max(most, ++now); await tick(); now--; })));
    expect(most).toBe(2);
  });

  it('stops a silent worker and fails its jobs', async () => {
    vi.useFakeTimers();
    try {
      const made: any[] = [];
      const lanes = new Lanes<{ n: number }, number>(() => { const w = { onmessage: null, onerror: null, postMessage() {}, terminate: vi.fn() }; made.push(w); return w as any; }, () => 1, 5000, 2, 1000);
      lanes.onDeath = vi.fn();
      const a = lanes.post({ n: 1 }, []), b = lanes.post({ n: 2 }, []).catch((e) => e.message), c = lanes.post({ n: 3 }, []).catch((e) => e.message);
      vi.advanceTimersByTime(800);
      made[0].onmessage({ data: { n: 1, packed: 7 } });
      expect(await a).toBe(7);
      // Each job gets the full time once it is in hand.
      vi.advanceTimersByTime(800);
      expect(made[0].terminate).not.toHaveBeenCalled();
      vi.advanceTimersByTime(300);
      expect([await b, await c]).toEqual(['worker timed out', 'worker timed out']);
      expect(made[0].terminate).toHaveBeenCalledOnce();
      expect(lanes.onDeath).toHaveBeenCalledOnce();
      const d = lanes.post({ n: 4 }, []);
      made[1].onmessage({ data: { n: 4, packed: 8 } });
      expect(await d).toBe(8);
      vi.advanceTimersByTime(6000);
      expect(lanes.onDeath).toHaveBeenCalledOnce();
    } finally { vi.useRealTimers(); }
  });

  it('withdraws credit as soon as a worker dies', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    crash = true;
    expect(creditOpen()).toBe(true);
    await pack(mesh(make()));
    crash = false; warn.mockRestore();
    expect(creditOpen()).toBe(false);
    await pack(mesh(make()));
    expect(creditOpen()).toBe(true);
  });

  it('evicts a dead original that a cache still holds', async () => {
    const src = new THREE.Group(); src.add(mesh(make()));
    const build = () => unpack(structuredClone(packTree(src, 0).packed)).children[0] as THREE.Mesh;
    const a = build(), t = mapOf(a);
    // Stands in for a cache that keeps disposed textures.
    (t as any)._listeners.dispose.length = 0;
    expect(mapOf(build())).toBe(t);
    await pack(a); await tick();
    t.dispose();
    expect(isShed(t)).toBe(true);
    const b = build(), fresh = mapOf(b);
    expect(fresh).not.toBe(t);
    expect((fresh.image as any).data).toBeInstanceOf(Uint8Array);
    await pack(b);
    expect((mapOf(b) as THREE.CompressedTexture).isCompressedTexture).toBe(true);
  });
});
