import type { WebGLRenderer } from 'three';
import { describe, expect, it } from 'vitest';
import { POOL_N, PoolAtlas } from './pools';
import { resolveLight } from './presets';

describe('pool atlas uploads', () => {
  it('sends only changed texels and keeps the GPU copy and version current', () => {
    const A = new PoolAtlas(), t = A.texture, W = POOL_N * 2;
    const props = new Map<object, { __webglTexture?: object; __version?: number }>();
    const get = (k: object) => { let p = props.get(k); if (!p) props.set(k, (p = {})); return p; };
    let gpu = new Uint16Array(0), sent = 0, whole = 0;
    A.renderer = {
      properties: { get }, getContext: () => ({ isContextLost: () => false }),
      state: { bindTexture() {}, pixelStorei() {}, texSubImage2D(_t: number, _l: number, x: number, y: number, w: number, h: number, _f: number, _g: number, d: Uint16Array) {
        sent += w * h; for (let j = 0; j < h; j++) gpu.set(d.subarray(j * w * 4, (j + 1) * w * 4), ((y + j) * W + x) * 4);
      } },
    } as unknown as WebGLRenderer;
    const draw = () => {
      const p = get(t); if (p.__version === t.version) return;
      p.__webglTexture = {}; p.__version = t.version; get(t.source).__version = t.source.version; gpu = A.px.slice(); whole++;
    };
    const same = () => gpu.every((v, i) => v === A.px[i]);
    const light = (x: number) => resolveLight({ position: { x, y: 8, z: 20 }, intensity: 50, range: 25 });
    A.near.reset(0, 0, 1); A.near.splat(light(0), 1); A.flush(1); draw();
    expect(whole).toBe(1);
    const v = t.version;
    A.near.reset(0, 0, 1); A.near.splat(light(0), 1); A.flush(1); draw();
    expect(sent).toBe(0); expect(t.version).toBe(v + 1);
    A.near.reset(0, 0, 1); A.near.splat(light(30), 1); A.flush(1);
    A.far.reset(0, 0, 4); A.far.splat(light(-300), 1); A.flush(0); draw();
    expect(sent).toBeGreaterThan(0); expect(sent).toBeLessThan(POOL_N * POOL_N / 10);
    expect(whole).toBe(1); expect(same()).toBe(true);
    A.near.reset(0, 0, 1); A.flush(1); draw();
    expect(same()).toBe(true);
    if (A.px.length > W * POOL_N * 4) { A.px.fill(7, W * 4 * (POOL_N + 32), W * 4 * (POOL_N + 64)); A.send(0, POOL_N + 32, W, 32); draw(); expect(whole).toBe(1); expect(same()).toBe(true); }
    // A pending whole upload covers later changes too.
    t.needsUpdate = true; const before = sent;
    A.near.reset(0, 0, 1); A.near.splat(light(60), 1); A.flush(1); draw();
    expect(sent).toBe(before); expect(whole).toBe(2); expect(same()).toBe(true);
  });
});
