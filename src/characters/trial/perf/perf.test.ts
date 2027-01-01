import { describe, expect, it } from 'vitest';
import { decodeBC } from '../../../world/engine/assets/textures';
import { encodeBlocks } from './bcfast';
import { chainBytes, fitScale, fitSize, packAtlas, planAtlases } from './blocks';
import { CastPacer, PACE } from './pace';
import { NeighbourGrid, RecordCache, wrap } from './tables';
import { newTier, packWindow, pickTier, splitWindows, stepTier, TIER_FADE } from './tiers';

function image(w: number, h: number, alpha: (x: number) => number) {
  const data = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) data.set([60 + x * 2, 80 + x * 2, 4 + y * 3, alpha(x)], (y * w + x) * 4);
  return { w, h, data };
}

describe('spectator atlas compression', () => {
  it('snaps to whole blocks and shrinks to the budget', () => {
    expect(fitSize(4096, 1664, fitScale(4096 * 1664, 20e6))).toEqual([4096, 1664]);
    const [w, h] = fitSize(4096, 4096, fitScale(4096 * 4096, 8e6));
    expect(w % 4 + h % 4).toBe(0);
    expect(chainBytes(w, h)).toBeLessThanOrEqual(8e6);
  });
  it('keeps relief outside the mask', () => {
    // Half of each block is masked, and the two halves differ.
    const src = image(64, 64, (x) => (x % 4 < 2 ? 255 : 0));
    for (let i = 0; i < src.data.length; i += 4) if (!src.data[i + 3]) src.data[i + 2] = 200 - ((i / 4) % 64);
    const mips = packAtlas(src, 'data');
    expect(mips[mips.length - 1]).toMatchObject({ width: 1, height: 1 });
    const out = decodeBC(mips[0]!.data, 64, 64, true);
    let e = 0;
    for (let i = 0; i < out.length; i++) e += Math.abs(out[i]! - src.data[i]!);
    expect(e / out.length).toBeLessThan(4);
  });
  it('stores one-bit coverage in BC1', () => {
    const src = image(32, 32, (x) => (x < 10 ? 255 : 0));
    src.data.fill(100, 0, 64); for (let i = 3; i < 64; i += 4) src.data[i] = 255;
    const m = packAtlas(src, 'cutout')[0]!;
    expect(m.data.length).toBe(512);
    const out = decodeBC(m.data, 32, 32, false, true);
    for (let i = 3; i < out.length; i += 4) expect(out[i]).toBe(src.data[i]);
  });
  it('fits a full roster in the budget', () => {
    const A = 4096 * 3536, R = A / 4, B = 12 * 1048576, p = planAtlases(A, R, B, true);
    expect(p.cutout).toBe(true);
    expect(chainBytes(A * p.a * p.a, 1, 0.5) + chainBytes(R * p.r * p.r, 1)).toBeLessThanOrEqual(B + 1);
    expect(planAtlases(1e6, 2.5e5, B, true).cutout).toBe(false);
  });
  it('keeps colour close in every block mode', () => {
    const src = image(30, 18, (x) => (x < 7 ? 0 : 255));
    for (const mode of ['opaque', 'cutout', 'weighted', 'data'] as const) {
      const bc3 = mode === 'weighted' || mode === 'data', out = decodeBC(encodeBlocks(src.data, 30, 18, mode), 30, 18, bc3, true);
      let e = 0, n = 0;
      for (let i = 0; i < out.length; i += 4) if (src.data[i + 3]) for (let k = 0; k < 3; k++, n++) e += Math.abs(out[i + k]! - src.data[i + k]!);
      expect(e / n).toBeLessThan(5);
    }
  });
  it('always stores coverage', () => {
    expect(packAtlas(image(32, 32, () => 255), 'albedo')[0]!.data.length).toBe(32 * 32);
  });
});

describe('spectator tiers', () => {
  const reach = [22, 50], all = () => true;
  it('holds a tier a little past its reach', () => {
    expect(pickTier(22.5, -1, reach, all)).toBe(1);
    expect(pickTier(22.5, 0, reach, all)).toBe(0);
    expect(pickTier(21.5, 1, reach, all)).toBe(1);
    expect(pickTier(25, 0, reach, all)).toBe(1);
    expect(pickTier(10, -1, reach, (t) => t > 0)).toBe(1);
  });
  it('crossfades, reverses and snaps', () => {
    const s = newTier();
    expect(stepTier(s, 1, 0.1, false)).toBe(-1);
    expect(stepTier(s, 0, TIER_FADE / 4, false)).toBe(1);
    expect(stepTier(s, 1, TIER_FADE / 8, false)).toBe(0);
    expect(s.mix).toBeCloseTo(0.875);
    expect(stepTier(s, 1, TIER_FADE, false)).toBe(-1);
    expect(stepTier(s, 2, 0.01, true)).toBe(-1);
    expect(s.tier).toBe(2);
  });
});

describe('loop helpers', () => {
  it('wraps angles', () => {
    for (const a of [-9, -4, -1, 0, 2, 3.5, 8]) expect(wrap(a)).toBeCloseTo(Math.atan2(Math.sin(a), Math.cos(a)));
  });
  it('finds neighbours by cell', () => {
    const g = new NeighbourGrid(1.5);
    g.build([0.2, 1.0, 2.0, -300], [0.2, 1.0, 0.5, 40], 4);
    expect([...g.at(0.5, 0.5)].sort()).toEqual([0, 1]);
    expect(g.at(-300, 40)).toEqual([3]);
    expect(g.at(50, 50)).toEqual([]);
  });
  it('splits a dither window between two tiers', () => {
    const A = new Float32Array(16), B = new Float32Array(16);
    A[7] = B[7] = packWindow(0, 1);
    splitWindows(A, 8, 0, 1, 1, 0, 0.4); splitWindows(B, 8, 0, 1, 1, 0.4, 0.6);
    expect(A[7]).toBeCloseTo(0.4);
    expect(Math.floor(B[7]! / 2) / 255).toBeCloseTo(0.4);
  });
  it('reuses freed records', () => {
    const c = new RecordCache(4, 1), a = c.alloc(), b = c.alloc(), out = new Float32Array(4);
    c.save(b, new Float32Array([1, 2, 3, 4]), 0); c.load(b, out, 0);
    expect([...out]).toEqual([1, 2, 3, 4]);
    c.release(a);
    expect(c.alloc()).toBe(a);
  });
});

describe('casting pace', () => {
  /** Frames taken to cast `n` people at distance `d`, and the most cast in one frame. */
  const drain = (p: CastPacer, n: number, d: number, tick = () => {}) => {
    let left = n, frames = 0, most = 0;
    while (left > 0 && frames < 100) {
      p.begin(); frames++;
      let got = 0;
      for (let i = 0; i < left; i++) if (p.allow(d)) { p.start(); tick(); p.stop(); got++; }
      left -= got; most = Math.max(most, got);
    }
    return { frames, most };
  };

  it('spreads a burst over a bounded number of frames', () => {
    for (const n of [300, 2000, 20000]) {
      const r = drain(new CastPacer(true, () => 0), n, 80);
      expect(r.frames).toBeGreaterThan(1);
      expect(r.frames).toBeLessThanOrEqual(PACE.drain + 1);
      expect(r.most).toBeLessThan(n / 2);
    }
  });

  it('casts fewer per frame when casting is slow', () => {
    let t = 0;
    const p = new CastPacer(true, () => t);
    for (let k = 0; k < 20; k++) { p.begin(); for (let i = 0; i < 20; i++) { p.start(); t += 0.02; p.stop(); } }
    p.begin();
    let got = 0;
    for (let i = 0; i < 500; i++) if (p.allow(80)) { p.start(); p.stop(); got++; }
    expect(got).toBe(PACE.least);
    expect(p.idle).toBe(false);
    expect(p.spare).toBe(false);
  });

  it('casts near people, snapped frames and an unpaced renderer at once', () => {
    expect(drain(new CastPacer(true, () => 0), 140, 10).frames).toBe(1);
    expect(drain(new CastPacer(false), 1000, 80).frames).toBe(1);
    const p = new CastPacer();
    p.begin(false);
    for (let i = 0; i < 1000; i++) { expect(p.allow(80)).toBe(true); p.start(); p.stop(); }
    p.begin();
    expect(p.spare).toBe(true);
  });
});
