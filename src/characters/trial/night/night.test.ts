import { describe, expect, it } from 'vitest';
import { DATA_H, DATA_W, GRID_ROW, STRIDE } from '../../../render/lighting/city/layout';
import { bodyLightChunk } from './body';
import { gatherLights, headBeam, KEPT, LIGHT_FLOATS, WRAP } from './gather';
import { packThrow, throwBeam } from '../../../render/lighting/city/throw';
import { sstep } from '../../../render/lighting/city/layout';

function city(lights: { x: number; y: number; z: number; e: number; profile?: number; outdoor?: boolean }[]) {
  const D = new Float32Array(DATA_W * DATA_H * 4), env = new Float32Array(16);
  env.set([0, 0, 0.1, 1, 5, 5, 70, 130]);
  lights.forEach((l, i) => {
    D.set([l.x, l.y, l.z, (l.outdoor ? -1 : 1) / 400, l.e, l.e, l.e, 1, 0, -1, 0, -2, 1, 1, 0, l.profile ?? 0], (i + 1) * STRIDE * 4);
    D[GRID_ROW * DATA_W * 4 + (i >> 1)]! += (i + 1) * (i & 1 ? 4096 : 1);
  });
  return { D, env };
}

describe('per-body city light', () => {
  const out = new Float32Array(KEPT * LIGHT_FLOATS);
  it('matches the shader falloff and sorts strongest first', () => {
    const { D, env } = city([{ x: 5, y: 11, z: 5, e: 100 }, { x: 5, y: 6, z: 5, e: 100, profile: 1 }]);
    expect(gatherLights(D, env, 0, 5, 1, 5, 0, out, 0)).toBe(2);
    const q = 25 / 400;
    expect(out[1]).toBeCloseTo(1);
    expect(out[3]).toBe(WRAP.broad);
    expect(out[4]).toBeCloseTo((100 * (1 - q * q) ** 2) / 26);
    expect(out[LIGHT_FLOATS + 3]).toBe(WRAP.plain);
  });
  it('keeps the energy of lights beyond the kept few', () => {
    const { D, env } = city(Array.from({ length: 7 }, (_, i) => ({ x: 5, y: 6, z: 5, e: 50 + i })));
    expect(gatherLights(D, env, 0, 5, 1, 5, 0, out, 0)).toBe(KEPT);
    let sum = 0;
    for (let i = 0; i < KEPT; i++) sum += out[i * LIGHT_FLOATS + 4]!;
    expect(sum).toBeCloseTo(((50 * 7 + 21) * (1 - (25 / 400) ** 2) ** 2) / 26, 3);
  });
  it('respects enclosure and the off switch', () => {
    const { D, env } = city([{ x: 5, y: 6, z: 5, e: 100, outdoor: true }]);
    expect(gatherLights(D, env, 0, 5, 1, 5, 1, out, 0)).toBe(0);
    env[3] = 0;
    expect(gatherLights(D, env, 0, 5, 1, 5, 0, out, 0)).toBe(0);
  });
  it('lights ahead of a headlight only', () => {
    expect(headBeam(0, 0, 8, 0, 0, 1)).toBeGreaterThan(0.5);
    expect(headBeam(0, 0, -8, 0, 0, 1)).toBe(0);
  });
  it('follows shaped road lamps', () => {
    const { D, env } = city([{ x: 5, y: 9, z: 5, e: 200, profile: 2 }]);
    const t = { fx: 1, fz: 0, height: 9, shift: 6, front: 8, back: 4, along: 16 };
    packThrow(D, STRIDE * 4, t);
    expect(gatherLights(D, env, 0, 9, 1, 5, 0, out, 0)).toBe(1);
    const d2 = 80, ly = 8 / Math.sqrt(d2), win = 1 - (d2 / 400) ** 2, stock = 0.03 + sstep(0.12, 0.5, ly) * (0.97 + 0.5 * (1 - ly));
    const gain = throwBeam(t, stock, -4, 8, 0, 0, win) / stock;
    expect(out[4]).toBeCloseTo((200 * win * win * stock * gain) / 81, 3);
    expect(out[7]).toBeCloseTo(gain > 1 ? -1 / gain : 0, 3);
  });
  it('still finds the loop it replaces', () => {
    const c = bodyLightChunk();
    expect(c).toContain('nbLight');
    expect(c).not.toContain('srCityCell');
  });
});
