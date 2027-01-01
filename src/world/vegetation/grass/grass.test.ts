import { describe, expect, it } from 'vitest';
import { PerspectiveCamera, type Mesh, type WebGLRenderer } from 'three';
import { createGrassField } from './index';
import { onPadang, padangTurf } from './padang';
import { Sampler, scatterCell, scatterWith } from './scatter';
import { syntheticGround } from './tools/synthetic';

describe('grass', () => {
  it('scatters deterministically, follows slopes and respects clearings', () => {
    const g = syntheticGround();
    const a = scatterCell(g, 0, -8, 12), b = scatterCell(g, 0, -8, 12);
    expect(a.n).toBeGreaterThan(50);
    expect(Array.from(a.data)).toEqual(Array.from(b.data));
    for (let i = 0; i < a.n; i++) {
      const [x, y, z] = a.data.subarray(i * 4, i * 4 + 3);
      expect(Math.abs(y - g.height(x, z))).toBeLessThan(0.02);
    }
    const c = scatterCell(g, 0, -2, 12);
    for (let i = 0; i < c.n; i++) expect(g.cover(c.data[i * 4], c.data[i * 4 + 2])).not.toBe(0);
    expect(scatterCell(g, 100, 100, 12).n).toBe(0);
  });

  it('grows up to live path edges across gaps in a coarse raster', () => {
    // Cover on a 2 m raster that stops at x = 2; the path really starts at x = 3.2.
    const src = { cover: (x: number) => (x < 2 ? 31 : 0), height: () => 0, version: () => 1, surface: (x: number) => (x > 3.2 ? 'walk' : 'grass') };
    const c = scatterCell(src, 0, 0, 16), d = scatterCell(src, 1, 0, 16);
    let max = -1;
    for (const k of [c, d]) for (let i = 0; i < k.n; i++) max = Math.max(max, k.data[i * 4]);
    expect(max).toBeGreaterThan(2.7); expect(max).toBeLessThanOrEqual(2.9);
  });

  it('builds the same clumps in any order and keeps long-lived ones in sparse cells', () => {
    const g = syntheticGround(), S = new Sampler(g);
    scatterWith(S, 1, -2, 12); scatterWith(S, 0, -1, 12);
    const full = scatterWith(S, 0, -2, 12), part = scatterWith(S, 0, -2, 12, 1, 0.2);
    expect(Array.from(full.data)).toEqual(Array.from(scatterCell(g, 0, -2, 12).data));
    expect(part.n).toBeGreaterThan(0);
    let kept = 0;
    for (let i = 0; i < full.n; i++) if (full.data[i * 4 + 3] < 0.2) kept++;
    expect(part.n).toBe(kept);
  });

  it('keeps clear of a small paved corner inside a cell', () => {
    const paved = (x: number, z: number) => x > 1.2 && x < 1.9 && z > 1.2 && z < 1.9;
    const c = scatterCell({ cover: () => 31, height: () => 0, version: () => 1, surface: (x, z) => (paved(x, z) ? 'walk' : 'grass') }, 0, 0, 18);
    expect(c.n).toBeGreaterThan(200);
    for (let i = 0; i < c.n; i++) expect(paved(c.data[i * 4], c.data[i * 4 + 2])).toBe(false);
  });

  it('follows the Padang mowing stripes and leaves pitch lines bare', () => {
    const at = (qx: number, qy: number) => [2 + qx * 0.4762 + qy * 0.8793, -846.1 + qx * -0.8793 + qy * 0.4762] as const;
    expect(onPadang(...at(0, 0))).toBe(true);
    expect(onPadang(500, 500)).toBe(false);
    expect(padangTurf(...at(68, 20))).toBe(0);
    expect(padangTurf(...at(30, 25))).toBeCloseTo(1.09);
    expect(padangTurf(...at(36, 25))).toBeCloseTo(0.91);
  });

  it('fills in over several frames while moving', async () => {
    const g = syntheticGround();
    const f = await createGrassField(g, null as unknown as WebGLRenderer);
    const cam = new PerspectiveCamera(60, 16 / 9, 0.4, 500);
    f.setQuality('medium');
    cam.position.set(0, 2, 30); cam.lookAt(0, 1, 0); f.update(cam, 1 / 60);
    cam.position.set(0, 2, 15); cam.lookAt(0, 1, -20);
    for (let i = 0; i < 2000; i++) f.update(cam, 1 / 60);
    const live = f.stats().triangles;
    cam.position.z -= 40; f.update(cam, 1 / 60); cam.position.z += 40; f.update(cam, 1 / 60);
    expect(Math.abs(live - f.stats().triangles) / live).toBeLessThan(0.1);
    f.dispose();
  });

  it('honours budgets, quality and source changes', async () => {
    const g = syntheticGround();
    const f = await createGrassField(g, null as unknown as WebGLRenderer);
    const cam = new PerspectiveCamera(60, 16 / 9, 0.4, 500);
    cam.position.set(0, 1.5, 10); cam.lookAt(0, 1, 0);
    expect((f.object as Mesh).castShadow).toBe(false);
    f.setQuality('medium'); f.update(cam, 0);
    const med = f.stats().triangles;
    expect(med).toBeGreaterThan(5000); expect(med).toBeLessThanOrEqual(80000);
    f.setQuality('low'); f.update(cam, 0);
    expect(f.stats().triangles).toBeLessThan(med);
    g.off = true; g.bump(); f.update(cam, 0);
    expect(f.stats()).toEqual({ triangles: 0, drawCalls: 0 });
    f.dispose();
  });
});
