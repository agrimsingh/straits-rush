import * as THREE from 'three';
import { afterEach, describe, expect, it } from 'vitest';
import { wrap } from '../../../core/wrap';
import { packAtlas } from '../../../characters/trial/perf/blocks';
import { CrowdBuffer, type CrowdRenderer, type CrowdRenderFrame } from '../../../world/crowds/shared/contract';
import { setMemSave } from '../flags';
import { PackedVolume } from './compact';
import { racing, Slot } from './defer';
import { toBC1 } from './formats';
import { noteBootHour, ownAtlases } from './peds';

afterEach(() => setMemSave(false));
const frame = {} as CrowdRenderFrame;

describe('deferred crowd layers', () => {
  it('tells races from roaming', () => {
    const r = (mode: string, layout = 'circuit') => ({ config: { mode }, sim: { config: { mode } }, track: { def: { layout } } }) as any;
    expect(racing(r('race'))).toBe(true); expect(racing(r('freeroam'))).toBe(false); expect(racing(r('race', 'open'))).toBe(false);
  });

  it('gives boat passengers the atlases they would have borrowed', () => {
    const day = {}, night = {};
    noteBootHour(day, 16.5); noteBootHour(night, 21);
    expect(ownAtlases(day)).toEqual({ scale: 1, half: true, raw: false });
    expect(ownAtlases(night)).toEqual({ scale: 0.5, half: false, raw: false });
  });

  it('keeps a late layer in its place in the chain', () => {
    const log: string[] = [];
    const real = { object: new THREE.Group(), update: () => { log.push('base'); }, stats: () => ({ visible: 1, draws: 0, triangles: 0, perLod: [] }), setQuality() {}, dispose() {} } as CrowdRenderer;
    const slot = new Slot(real);
    const over = wrap(real, 'update'); over.set((b, f) => { log.push('over'); over.below(b, f); });
    const b = new CrowdBuffer(1);
    real.update(b, frame); expect(log).toEqual(['over', 'base']);
    const w = wrap(slot.inner, 'update'), s = wrap(slot.inner, 'stats');
    w.set((x, f) => { log.push('late'); w.below(x, f); }); s.set(() => ({ ...s.below(), visible: 2 }));
    log.length = 0; real.update(b, frame);
    expect(log).toEqual(['over', 'late', 'base']); expect(real.stats().visible).toBe(2);
    expect(slot.inner.object).toBe(real.object);
    slot.dispose(); log.length = 0; real.update(b, frame); expect(log).toEqual(['over', 'base']);
  });
});

describe('narrower crowd formats', () => {
  const img = (alpha: number) => {
    const data = new Uint8Array(32 * 32 * 4);
    for (let i = 0; i < 1024; i++) data.set(i < 300 ? [90, 90, 90, alpha] : [(i * 7) & 255, (i * 3) & 255, (i >> 2) & 255, 255], i * 4);
    return { w: 32, h: 32, data };
  };
  it('keeps the colour halves of opaque BC3 chains', () => {
    const mips = packAtlas(img(255), 'albedo');
    expect(toBC1(mips)).toBeNull();
    setMemSave(true);
    const half = toBC1(mips)!;
    expect(half[0]!.data.length).toBe(mips[0]!.data.length / 2);
    expect([...half[0]!.data.subarray(8, 16)]).toEqual([...mips[0]!.data.subarray(24, 32)]);
    expect(toBC1(packAtlas(img(100), 'albedo'))).toBeNull();
  });
  it('rebuilds solid spectator vertices exactly', () => {
    const n = 200, V = new Float32Array(n * 11), size: [number, number] = [4096, 1968];
    for (let i = 0; i < n; i++) {
      const o = i * 11;
      V[o] = i * 3 - 300; V[o + 1] = i * 4; V[o + 2] = 100 - i; V[o + 3] = (i % 200) - 100; V[o + 8] = i * 80; V[o + 9] = i * 30;
      V[o]! /= 500; V[o + 1]! /= 500; V[o + 2]! /= 500; V[o + 3]! /= 100;
      for (let c = 0; c < 4; c++) V[o + 4 + c] = ((i + c) % 63 - 31) / 31;
      V[o + 8]! /= size[0] * 4; V[o + 9]! /= size[1] * 4;
    }
    const out = new Float32Array(V.length);
    PackedVolume.of(V, size)!.copy(out, 0, 0, n);
    expect(Buffer.from(out.buffer).equals(Buffer.from(V.buffer))).toBe(true);
  });
});
