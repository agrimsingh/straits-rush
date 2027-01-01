import * as THREE from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { BitReader, GIVE_UP } from './bits';
import { isWebKit } from '../../core/browser';
import { WaterVisibility } from '../../render/water/visibility';
import { GpuTimer } from '../adaptive/gpuTimer';
import { avoidsBlocking, queriesSafe } from './index';
import { PinnedExposure, pinnedTarget } from './pinned';

describe('readback mode', () => {
  it('keeps the direct path for captures, test scenes and Node', () => {
    expect(avoidsBlocking(null)).toBe(false);
    expect(avoidsBlocking('?menu=1&quality=medium')).toBe(true);
    for (const q of ['?manual=1', '?capture=1', '?cam=1,2,3', '?view=a', '?sandbox=x', '?readback=0']) expect(avoidsBlocking(q)).toBe(false);
  });
  it('issues no queries on WebKit unless forced', () => {
    const safari = isWebKit({ userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Safari/605.1.15', vendor: 'Apple Computer, Inc.' });
    const chrome = isWebKit({ userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/150.0.0.0 Safari/537.36', vendor: 'Google Inc.' });
    expect(avoidsBlocking('', safari)).toBe(false);
    expect(avoidsBlocking('?readback=1', safari)).toBe(true);
    expect(avoidsBlocking('?readback=1&capture=1', safari)).toBe(false);
    expect(avoidsBlocking('', chrome)).toBe(true);
    expect(queriesSafe('', safari)).toBe(false);
    expect(queriesSafe(null, safari)).toBe(false);
    expect(queriesSafe('?readback=1', safari)).toBe(true);
    expect(queriesSafe('?readback=0&capture=1', chrome)).toBe(true);
  });
  it('leaves water and GPU timing without queries when they are unsafe', () => {
    const gl = { createQuery: vi.fn(() => ({})), beginQuery: vi.fn(), endQuery: vi.fn(), getExtension: () => ({ TIME_ELAPSED_EXT: 1, GPU_DISJOINT_EXT: 2 }) } as unknown as WebGL2RenderingContext;
    const vis = new WaterVisibility(), m = new THREE.Mesh(), before = m.onBeforeRender;
    vis.attach(gl, false); vis.watch(m); vis.poll();
    expect(m.onBeforeRender).toBe(before);
    expect(vis.misses).toBe(0);
    vis.attach(gl, true); vis.watch(m);
    expect(m.onBeforeRender).not.toBe(before);
    expect(GpuTimer.create(gl, false)).toBeNull();
    expect(GpuTimer.create(gl, true)).not.toBeNull();
  });
});

describe('pinned exposure', () => {
  it('knows the target only when the frame cannot move it', () => {
    expect(pinnedTarget(0, 0, 0, 0)).toBe(0);
    expect(pinnedTarget(0.8, 0.4, 0.4, 0.1)).toBe(0.4);
    expect(pinnedTarget(0, -1, 1, 0.25)).toBe(-0.25);
    expect(pinnedTarget(0, 0.2, 1, 0)).toBe(0.2);
    expect(pinnedTarget(0.5, -1, 1, 0)).toBeNaN();
  });
  it('follows the shader from a snap and forgets once the window opens', () => {
    const p = new PinnedExposure();
    expect(p.step(0, 0.016, false, false)).toBeNaN();
    expect(p.step(0.5, 0.016, true, false)).toBe(0.5);
    expect(p.step(1, 0.1, false, true)).toBe(0.5);
    const v = p.step(1, 0.1, false, false);
    expect(v).toBeCloseTo(0.5 + 0.47 * (1 - Math.exp(-0.11)), 2);
    for (let i = 0; i < 600; i++) p.step(1, 1 / 30, false, false);
    expect(p.ev).toBeGreaterThan(0.9); expect(p.ev).toBeLessThanOrEqual(1);
    expect(p.step(NaN, 0.016, false, false)).toBeNaN();
  });
  it('adopts a settled reading from the same spell only', () => {
    const p = new PinnedExposure();
    p.step(0, 0.5, false, false);
    const old = p.spell;
    p.settle(0, old); expect(p.known).toBe(false);
    for (let i = 0; i < 3; i++) p.step(0, 0.5, false, false);
    p.settle(0.3, old); expect(p.known).toBe(false);
    p.settle(0.01, old - 1); expect(p.known).toBe(false);
    p.settle(0.01, old); expect(p.ev).toBe(0.01);
  });
});

/** Just enough of a renderer to issue queries. `answer` decides what each query reports. */
function fake(answer: (i: number, avail: boolean) => unknown, o: { draws?: boolean; compile?: Promise<unknown> } = {}) {
  let n = 0, target: unknown = null;
  const gl = {
    ANY_SAMPLES_PASSED: 1, QUERY_RESULT_AVAILABLE: 2, QUERY_RESULT: 3,
    createQuery: () => ({ i: n++ }), deleteQuery() {}, isContextLost: () => false,
    beginQuery() {}, endQuery() {},
    getQueryParameter: (q: { i: number }, k: number) => answer(q.i, k === 2),
  };
  const info = { autoReset: false, render: { calls: 0, triangles: 0, frame: 0 } };
  return {
    getContext: () => gl, info, autoClear: true, xr: { enabled: false },
    getRenderTarget: () => target, getActiveCubeFace: () => 0, getActiveMipmapLevel: () => 0, setRenderTarget: (t: unknown) => { target = t; },
    compileAsync: () => o.compile ?? Promise.resolve(),
    render(obj: THREE.Object3D) {
      if (o.draws === false) return;
      obj.traverse((m) => { if ((m as THREE.Mesh).isMesh) { (m.onBeforeRender as () => void)(); info.render.calls++; (m.onAfterRender as () => void)(); } });
    },
  } as unknown as THREE.WebGLRenderer;
}

describe('query reader', () => {
  afterEach(() => vi.useRealTimers());
  const make = (r: THREE.WebGLRenderer) => new BitReader(r, 1, 'float value(int i) { return 0.0; }', {});
  const settle = async <T,>(p: Promise<T>) => { await vi.runAllTimersAsync(); return p; };

  it('decodes the bits', async () => {
    vi.useFakeTimers();
    const h = THREE.DataUtils.toHalfFloat(-0.75);
    const b = make(fake((i, avail) => avail || i === 16 || ((h >> i) & 1) === 1));
    expect(await settle(b.read())).toEqual([-0.75]);
    expect(b.broken).toBe(false);
  });
  it('gives up after repeated dropped readings', async () => {
    vi.useFakeTimers();
    for (const r of [fake(() => false, { draws: false }), fake((_i, avail) => avail), fake(() => { throw new Error('x'); })]) {
      const b = make(r);
      for (let i = 0; i < GIVE_UP.fails; i++) { expect(b.broken).toBe(false); expect(await settle(b.read())).toBeNull(); }
      expect(b.broken).toBe(true);
    }
  });
  it('gives up when queries or compiling never finish', async () => {
    vi.useFakeTimers();
    for (const r of [fake(() => false), fake(() => true, { compile: new Promise(() => {}) })]) {
      const b = make(r);
      const p = b.read();
      await vi.advanceTimersByTimeAsync(GIVE_UP.late);
      expect(await p).toBeNull();
      expect(b.broken).toBe(false);
      await vi.runAllTimersAsync();
      expect(b.broken).toBe(true);
    }
  });
  it('keeps going after one late answer', async () => {
    vi.useFakeTimers();
    let ready = false;
    const b = make(fake((i, avail) => (avail ? ready : i === 16)));
    const p = b.read();
    await vi.advanceTimersByTimeAsync(GIVE_UP.late + 100);
    expect(await p).toBeNull();
    expect(await b.read()).toBeNull();
    ready = true; await vi.runAllTimersAsync();
    expect(b.broken).toBe(false);
    expect(await settle(b.read())).toEqual([0]);
  });
  it('tries again after a rest', async () => {
    vi.useFakeTimers();
    let ok = false;
    const b = make(fake((i, avail) => avail || (ok && i === 16)));
    for (let i = 0; i < GIVE_UP.fails; i++) await settle(b.read());
    expect(b.broken).toBe(true);
    vi.advanceTimersByTime(GIVE_UP.rest + 1); ok = true;
    expect(b.broken).toBe(false);
    expect(await settle(b.read())).toEqual([0]);
  });
});
