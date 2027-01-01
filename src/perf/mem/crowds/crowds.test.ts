import * as THREE from 'three';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { contextLoss } from '../../../core/contextLoss';
import { isReleased } from '../../../core/releaseCopy';
import { store } from '../../../characters/it/promenade/batch';
import type { BodyInfo, Decoded, Manifest } from '../../../characters/it/promenade/data';
import { kitMap } from '../../../characters/it/standrig/kit';
import type { Pose } from '../../../characters/it/stands/layout';
import { setMemSave } from '../flags';
import { dinerReader } from './compact';
import { fixed, freed, freeMesh, freePack } from './free';
import { leanKitMap } from './kit';
import { GAP_MS, holdStands, kitKept, kitOnce, LIMIT_MS, TRIES } from './stands';

const on = () => { setMemSave(true); contextLoss.canRelease = true; };
beforeEach(() => setMemSave(false));
afterEach(() => { vi.useRealTimers(); setMemSave(false); contextLoss.canRelease = false; });
const px = (t: THREE.Texture) => (t.image as { data: any }).data;
const tex = () => new THREE.DataTexture(new Uint8Array(64), 4, 4);
const upload = (t: THREE.Texture) => t.onUpdate?.(t);

const body = (o: number): BodyInfo => ({ person: 'a', sex: 'f', senior: false, pose: 'gaze', h: 1.7, v: [o, 3], t: 0, lods: [[0, 3]], neck: [0, 1.5, 0], sh: [[0, 1, 0], [0, 1, 0]], hip: [0, 1, 0], look: 1, sway: 1 });
const M: Manifest = { v: 1, size: [8, 8], rail: { h: 1, reach: 0.3 }, blocks: [[3, 3]], bodies: [body(0), body(3)] };
const mesh = (): Decoded => ({ pos: Float32Array.from({ length: 18 }, (_, i) => i / 7), nrm: new Int8Array(24).fill(40), w: new Int8Array(24).fill(9), uv: new Float32Array(6).fill(0.3), vertices: 6, idx: Uint16Array.from([0, 1, 2]) });

describe('crowd memory', () => {
  it('leaves everything alone when switched off', () => {
    contextLoss.canRelease = true;
    const D = mesh(), t = fixed(tex(), 'x');
    expect(freeMesh(D, 'x')).toBe(0); expect(D.pos.length).toBe(18); expect(t.onUpdate).toBeNull();
  });

  it('empties decoded meshes, also for other holders', () => {
    on();
    const D = mesh(), held = D.pos;
    expect(freeMesh(D, 'x')).toBe(72 + 24 + 24 + 24 + 6);
    expect(D.pos.length).toBe(0); expect(held.length).toBe(0); expect(D.vertices).toBe(6);
    let gone = false; freePack({ resident: 10, unload: () => { gone = true; } }, 'x'); expect(gone).toBe(true);
  });

  it('builds the same tables before letting go', () => {
    const A = store(M, mesh()), want = Array.from(px(A.uniforms.prVerts.value) as Uint32Array);
    on();
    const D = mesh(), B = store(M, D), t = B.uniforms.prVerts.value;
    expect(B.bytes).toBe(A.bytes); expect(B.ranges).toEqual(A.ranges);
    expect(Array.from(px(t) as Uint32Array)).toEqual(want);
    expect(D.pos.length).toBe(0);
    upload(t); expect(isReleased(px(t))).toBe(true); expect(freed.again).toBe(0);
    upload(t); expect(freed.again).toBe(1); freed.again = 0;
    B.dispose();
  });

  it('reads diner vertices back exactly from the compact copy', () => {
    const size: [number, number] = [4096, 2464], n = 500, V = new Float32Array(n * 16);
    for (let i = 0; i < n; i++) {
      const o = i * 16;
      for (let c = 0; c < 3; c++) { V[o + c] = ((i * 37 + c * 11) % 3000 - 1500) / 1000; V[o + 4 + c] = ((i * 13 + c) % 255 - 127) / 127; }
      V[o + 3] = (i ? (i * 977) % 32769 : 32768) / 8 / size[0]; V[o + 12] = ((i * 613) % 19713 - 141) / 8 / size[1];
    }
    const read = dinerReader(V, size)!, pos = new Float32Array(3), attr = new Float32Array(5);
    expect(read).toBeTruthy();
    for (let i = 0; i < n; i++) {
      const q = i * 16; read(i, pos, 0, attr, 0);
      expect([...pos]).toEqual([V[q], V[q + 1], V[q + 2]]);
      expect([...attr]).toEqual([...Float32Array.of(V[q + 4]!, V[q + 5]!, V[q + 6]!, V[q + 3]! * 4, V[q + 12]! * 4)]);
    }
    V[0] = 0.12345; expect(dinerReader(V, size)).toBeNull();
  });

  it('finds the same shirts with shared scratch', () => {
    const W = 200, H = 160, col = new Uint8Array(W * H * 4), cloth = new Uint8Array(W * H * 4);
    let s = 7; const r = () => ((s = (s * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const m = (H - y) / 100, o = (y * W + x) * 4, j = r() * 30;
      col.set(m > 0.5 && m < 1 ? [60 + j, 90 + j, (x > 100 ? 60 : 160) + j, 255] : m >= 1 ? [200, 150 + j, 120, 255] : [40, 40, 45, 255], o);
      cloth.set([r() * 255, 100, r() > 0.1 ? 255 : 0, 255], o);
    }
    const pose = (sit: number) => ({ id: 'a', sit, hip: [0, 0.5, 0], neck: [0, 1, 0] }) as unknown as Pose;
    const poses = [pose(0), pose(1), pose(0)], boxes = [{ x0: 0, y0: 0, x1: 110, y1: H, k: 100, ox: 50, oy: H }, { x0: 100, y0: 0, x1: 170, y1: H, k: 100, ox: 130, oy: H }, { x0: 120, y0: 0, x1: 200, y1: H, k: 100, ox: 160, oy: H }];
    const a = kitMap(col, cloth, W, poses, boxes), b = leanKitMap(col, cloth, W, poses, boxes);
    expect(a.cover[0]).toBeGreaterThan(0);
    expect(Buffer.from(b.map).equals(Buffer.from(a.map))).toBe(true); expect([...b.cover]).toEqual([...a.cover]);
  });

  it('keeps grandstand pixels until the shirts are found, once', () => {
    on();
    const key = {}, col = tex(), cloth = tex(), verts = tex();
    const ctx = { quality: { level: 1 }, params: { raw: new URLSearchParams() }, services: { get: () => undefined } };
    const end = holdStands(key, ctx, col, [cloth, verts]);
    upload(cloth); expect(isReleased(px(cloth))).toBe(false);
    let made = 0;
    const make = () => { made++; return { t: tex(), dyes: () => true }; };
    const k = kitOnce(key, make);
    expect(kitOnce(key, make)).toBe(k); expect(made).toBe(1); expect(kitKept(key)).toBe(true);
    expect(isReleased(px(cloth))).toBe(true); expect(isReleased(px(verts))).toBe(false);
    for (const t of [col, verts, k.t]) { upload(t); expect(isReleased(px(t))).toBe(true); }
    end(); expect(kitKept(key)).toBe(false);
  });

  describe('grandstand colour map and the packer', () => {
    const start = (scan: () => Promise<void>) => {
      on(); vi.useFakeTimers();
      const col = tex(), ctx = { quality: { level: 1 }, params: { raw: new URLSearchParams('standrig=0') }, services: { get: () => ({ scan }) as any } };
      return { col, end: holdStands({}, ctx, col, []) };
    };
    it('waits for the first draw, then gives up after a few scans', async () => {
      const scan = vi.fn(async () => {});
      const { col } = start(scan);
      await vi.advanceTimersByTimeAsync(LIMIT_MS * 2); expect(scan).not.toHaveBeenCalled();
      upload(col);
      await vi.advanceTimersByTimeAsync(GAP_MS); expect(isReleased(px(col))).toBe(false);
      await vi.advanceTimersByTimeAsync(GAP_MS * TRIES);
      expect(scan).toHaveBeenCalledTimes(TRIES); expect(isReleased(px(col))).toBe(true); expect(vi.getTimerCount()).toBe(0);
    });
    it('stops once this texture is packed', async () => {
      const { col } = start(async () => { (col as any).isCompressedTexture = true; });
      upload(col); await vi.advanceTimersByTimeAsync(10);
      expect(isReleased(px(col))).toBe(true); expect(vi.getTimerCount()).toBe(0);
    });
    it('does not wait forever on a stuck scan, and stops when the crowd goes', async () => {
      const a = start(() => new Promise(() => {}));
      upload(a.col); await vi.advanceTimersByTimeAsync((LIMIT_MS + GAP_MS) * TRIES + 10);
      expect(isReleased(px(a.col))).toBe(true);
      const b = start(() => new Promise(() => {}));
      upload(b.col); await vi.advanceTimersByTimeAsync(10); b.end(); await vi.advanceTimersByTimeAsync(10);
      expect(isReleased(px(b.col))).toBe(false); expect(vi.getTimerCount()).toBe(0);
    });
  });
});
