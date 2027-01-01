import { WebGLRenderTarget } from 'three';
import { describe, expect, it } from 'vitest';
import { fitTarget } from './idleTarget';
import { LateMusicClock } from './lateMusic';

describe('LateMusicClock', () => {
  it('counts driven time only', () => {
    const c = new LateMusicClock(3);
    for (let i = 0; i < 200; i++) expect(c.step(0)).toBe(0);
    expect(c.step(89)).toBe(0);
    expect(c.step(1)).toBe(1);
    expect(c.step(59)).toBe(0);
    expect(c.step(1)).toBe(2);
    expect(c.step(500)).toBe(0);
  });
});

describe('fitTarget', () => {
  it('shrinks and restores the same texture', () => {
    const t = new WebGLRenderTarget(2048, 1024), tex = t.texture;
    fitTarget(t, false, 2048, 1024);
    expect(t.width).toBe(4);
    fitTarget(t, true, 2048, 1024);
    expect([t.width, t.height]).toEqual([2048, 1024]);
    expect(t.texture).toBe(tex);
  });
});
