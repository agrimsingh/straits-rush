import { describe, expect, it } from 'vitest';
import { SPECIES } from '../../../vegetation/core/api';
import { FRAG_MAIN, FRAG_PARS } from '../mandarin-e/glsl';
import { buildSite } from '../square-7/mall';
import { K } from '../square-7/plan';
import { displaced, model, onTerrace, splice } from './build';
import { xz } from './kit';
import { GROUND, LINK_E, WING_B, WING_ROOF, WING_Y } from './plan';

describe('hotels-3', () => {
  it('keeps three LODs inside the skyline budget', () => {
    const lods = [0, 1, 2].map((l) => model(l));
    expect(model(1, false).tris).toBeGreaterThan(0);
    for (const k of lods) {
      expect([...k.pos, ...k.nrm, ...k.uv, ...k.kind, ...k.col].every(Number.isFinite)).toBe(true);
      expect(k.idx.reduce((a, b) => Math.max(a, b), 0)).toBeLessThan(k.pos.length / 3);
    }
    expect(lods[0].tris).toBeLessThan(30000);
    expect(lods[1].tris).toBeLessThan(15000);
    expect(lods[2].tris).toBeLessThan(3000);
    expect(lods[0].plants.length).toBeGreaterThan(40);
    expect(lods[0].plants.every((p) => p.species in SPECIES)).toBe(true);
    expect(lods[1].tris).toBeLessThan(lods[0].tris);
    expect(lods[2].tris).toBeLessThan(lods[1].tris);
  });
  it('splices into the host shader', () => {
    expect(splice(FRAG_PARS + FRAG_MAIN)).toContain('hSigns');
  });
  it('clears only what stands on the terraces', () => {
    const [x, z] = xz(WING_B, 30, 20);
    expect(displaced(x, GROUND + 13, z)).toBe(true);
    expect(displaced(x, GROUND + 10.75, z)).toBe(false);
  });
  it('fits the terrace to the roof of the east wing', () => {
    const m = buildSite(2, 0), roof: number[][] = [];
    for (let i = 0; i < m.pos.length / 3; i++) if (m.kind[i * 4] === K.leaf && m.lit[i * 4 + 3] === 1 && Math.abs(m.pos[i * 3 + 1] - WING_Y) < 0.01) roof.push([m.pos[i * 3], m.pos[i * 3 + 2]]);
    expect(roof.length).toBe(WING_ROOF.length);
    for (const [x, z] of WING_ROOF) expect(roof.some(([a, b]) => Math.hypot(a - x, b - z) < 0.05)).toBe(true);
    const [x, z] = xz(WING_B, 30, 30);
    expect(onTerrace(x, z, WING_Y + 3)).toBe(true);
    expect(onTerrace(x, z, WING_Y)).toBe(false);
  });
  it('clears the baked One Raffles Link and keeps the mall beside it', () => {
    const [x, z] = xz(LINK_E, 60, -20), [mx, mz] = xz(LINK_E, 60, 14);
    expect(displaced(x, GROUND + 40, z)).toBe(true);
    expect(displaced(mx, GROUND + 13.55, mz)).toBe(false);
  });
});
