import { describe, expect, it } from 'vitest';
import { DATA_H, DATA_W, GRID_ROW, STRIDE } from '../../../render/lighting/city/layout';
import { VF, type Body } from '../dinefit/data';
import { FLOATS, gather, KEPT } from './gather';
import { leanBodies, lighterReady, reach, STEPS } from './lighter';
import { cityLoop } from './lamps';

/** A finely cut ball, placed after a few unused vertices. */
function ball(o = 5, n = 32) {
  const count = (n + 1) * (n + 1), verts = new Float32Array((o + count) * VF), index: number[] = [];
  for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) {
    const a = (i / n) * Math.PI * 2, b = (j / n) * Math.PI, x = Math.sin(b) * Math.cos(a), y = Math.cos(b), z = Math.sin(b) * Math.sin(a);
    verts.set([x * 0.3, y * 0.3, z * 0.3, i / n / 4, x, y, z, 1, 0, 0, 0, 0, j / n / 4], (o + j * (n + 1) + i) * VF);
    if (i < n && j < n) { const p = o + j * (n + 1) + i; index.push(p, p + 1, p + n + 1, p + 1, p + n + 2, p + n + 1); }
  }
  const all: [number, number] = [0, index.length];
  const body: Body = { id: 'ball', sex: 'm', senior: false, act: 'chat', h: 1.3, neck: [0, 1, 0], hip: [0, 0.5, 0], el: [[0, 0, 0], [0, 0, 0]], reach: 0.5, v: [o, count], lods: [all, all, all, all] };
  return { body, verts, index: Uint32Array.from(index) };
}

describe('dinegroup2', () => {
  it('draws lighter lists of the same vertices further off', async () => {
    const { body, verts, index } = ball();
    expect(await lighterReady()).toBe(true);
    const L = leanBodies([body], verts, index, true);
    expect(Array.from(L.index.subarray(0, index.length))).toEqual(Array.from(index));
    expect(L.pick(0, 0, 1)).toBe(body.lods[0]);
    expect(L.pick(0, 3, 80)).toBe(body.lods[3]);
    const [first, count] = L.pick(0, 0, STEPS[0]![1]![0]);
    expect(count).toBeLessThan(index.length);
    for (const i of L.index.subarray(first, first + count)) expect(i >= body.v[0] && i < body.v[0] + body.v[1]).toBe(true);
    expect(L.grew()).toBe(true);
    expect(L.grew()).toBe(false);
  });

  it('waits for its turn in live play and holds detail longer in sharper views', () => {
    const { body, verts, index } = ball(), L = leanBodies([body], verts, index, false);
    expect(L.pick(0, 0, 5)).toBe(body.lods[0]);
    L.frame();
    expect(L.pick(0, 0, 5)).not.toBe(body.lods[0]);
    expect(reach(55, 720)).toBeCloseTo(1);
    expect(reach(55, 1440)).toBeCloseTo(0.5);
  });

  it('keeps the strongest lights and the energy of the rest', () => {
    const D = new Float32Array(DATA_W * DATA_H * 4), env = Float32Array.from([0, 0, 0.25, 1, 1, 1, 70, 130]), out = new Float32Array(FLOATS);
    const one = (e: number) => (e * (1 - (16 / 400) ** 2) ** 2) / 17;
    for (let i = 0; i < 6; i++) {
      D.set([1, 5, 1, 1 / 400, 10 + i, 10 + i, 10 + i, 1, 0, -1, 0, -2, 1, 1, 0, 0], (i + 1) * STRIDE * 4);
      D[GRID_ROW * DATA_W * 4 + (i >> 1)]! += (i + 1) * (i & 1 ? 4096 : 1);
    }
    expect(gather(D, env, 0, 1, 1, 1, 0, out, 0)).toBe(KEPT);
    expect(Array.from(out.subarray(0, 4))).toEqual([1, 5, 1, 0]);
    expect(out[4]).toBeCloseTo(one(15));
    expect(out[(KEPT - 1) * 8 + 4]).toBeCloseTo(one(12 + 11 + 10));
    expect(gather(D, env, 0, 1, 40, 1, 0, out, 0)).toBe(0);
    expect(out[3]).toBe(-1);
  });

  it('finds the light loop it replaces', () => {
    const loop = cityLoop();
    expect(loop).toContain('accF += rad;');
    expect(loop).not.toContain('accF *= SRC_MISC.y');
  });
});
