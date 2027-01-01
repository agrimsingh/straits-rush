import { ShaderChunk } from 'three';
import { describe, expect, it } from 'vitest';
import { installAOMask, uninstallAOMask } from './aoMask';
import { createPostPipeline, DEFAULT_POST_OPTIONS } from './index';
import { filmicCurve, makeToneFunction } from './tonemap';
import type { Tonemapper } from './tonemap';

const srgb8 = (x: number) => 255 * (x <= 0.0031308 ? 12.92 * x : 1.055 * x ** (1 / 2.4) - 0.055);
const tone = (tonemapper: Tonemapper) => makeToneFunction({ tonemapper, contrast: 1, saturation: 1, temperature: 0 });

describe('post', () => {
  it('imports in Node', () => {
    expect(createPostPipeline).toBeTypeOf('function');
    expect(DEFAULT_POST_OPTIONS.ao).toBe(true);
  });

  it('has a monotonic curve that holds highlight detail', () => {
    for (const contrast of [0.5, 1, 1.6]) {
      const f = filmicCurve(contrast);
      let prev = -1;
      for (let ev = -14; ev < 8; ev += 0.1) {
        const y = f(2 ** ev);
        expect(y).toBeGreaterThanOrEqual(prev - 1e-9);
        expect(y).toBeLessThanOrEqual(1);
        prev = y;
      }
    }
    const f = filmicCurve();
    expect(srgb8(f(0.18))).toBeCloseTo(124, -1);
    expect(srgb8(f(1.3))).toBeLessThan(235);
    expect(srgb8(f(1.6)) - srgb8(f(1.0))).toBeGreaterThan(8);
  });

  it('keeps greys neutral and finite for every tonemapper', () => {
    for (const t of ['filmic', 'agx', 'aces', 'none'] as Tonemapper[]) {
      const f = tone(t);
      for (const x of [0, 0.001, 0.18, 1, 100]) {
        const c = f([x, x, x]);
        for (const v of c) expect(Number.isFinite(v)).toBe(true);
        expect(Math.max(...c) - Math.min(...c)).toBeLessThan(0.03);
      }
    }
  });

  it('keeps bright neon coloured', () => {
    const [r, g] = tone('filmic')([16, 0.1, 0.5]);
    expect(r).toBeGreaterThan(0.9);
    expect(srgb8(g)).toBeLessThan(190);
    expect(srgb8(g)).toBeGreaterThan(60);
  });

  it('restores shader chunks', () => {
    const before = ShaderChunk.premultiplied_alpha_fragment;
    expect(installAOMask()).toBe(true);
    expect(installAOMask()).toBe(false);
    expect(uninstallAOMask()).toBe(false);
    expect(uninstallAOMask()).toBe(true);
    expect(ShaderChunk.premultiplied_alpha_fragment).toBe(before);
  });
});
