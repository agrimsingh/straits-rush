import { describe, expect, it } from 'vitest';
import { trackOf } from '../../../../sim/track';
import def from '../../../../tracks/supertree-loop/track';
import { STRIDE } from '../../../trackside/it/garden/geo';
import type { Cell } from '../../stretch/nature/assets';
import { rearrangeStand } from './canopy';
import { CODE, Kit, bake, type Seated } from './kit';
import { buildRun, flora } from './model';
import { APRON, CLEARANCE, Footprint, footDist, grove1On, plan } from './plan';

describe('grove-1 colonnade', () => {
  const t = trackOf(def)!;
  const cell = (layer: number): Record<string, Cell> => ({ a0: { layer, rect: [0, 0, 1, 1], pivot: [0.5, 0], sizeM: [1, 1.2] } });
  const F = flora([0, 1, 2, 3, 4].map(cell));
  const seated: Seated[] = plan().map((run) => ({ run, y: (s: number) => run.y(s), near: (s) => { const [x, z] = run.xz(s, -2.5); return t.locateOn(0, x, 5, z).outside < 32; }, room: (x, z) => Math.min(...t.data.paths.map((p) => t.locateOn(p.index, x, 5, z)).filter((l) => l.y < 16).map((l) => l.outside)) }));
  const kits = [0, 1, 2].map((l) => { const K = new Kit(l); for (const S of seated) buildRun(K, S, F); return K; });

  it('is on unless switched off', () => {
    expect(grove1On(new URLSearchParams(''))).toBe(true);
    expect(grove1On(new URLSearchParams('sky.grove-1=0'))).toBe(false);
  });

  it('faces the grove', () => {
    for (const r of plan()) {
      const f = r.at(r.length / 2);
      expect((1220 - f.x) * f.nx + (130 - f.z) * f.nz).toBeGreaterThan(0);
      expect(footDist(...r.xz(r.length / 2, 3))).toBeLessThan(0);
      expect(new Footprint().dist(...r.xz(r.length / 2, 3))).toBeLessThan(0);
    }
  });

  it('keeps clear of every drivable deck', () => {
    let least = 1e9;
    for (const r of plan()) for (const [x, z] of r.outline(-APRON, r.def.depth)) for (const p of t.data.paths) {
      const l = t.locateOn(p.index, x, 5, z);
      if (l.y < 16) least = Math.min(least, l.outside);
    }
    expect(least).toBeGreaterThan(CLEARANCE);
  });

  it('keeps its bank off every drivable deck', () => {
    const A = kits[1].g.v.a;
    let least = 1e9;
    for (let i = 0; i < kits[1].g.count; i += 3) {
      const o = i * STRIDE;
      if (A[o + 11] !== CODE.bank) continue;
      for (const p of t.data.paths) { const l = t.locateOn(p.index, A[o], 5, A[o + 2]); if (l.y < 16) least = Math.min(least, l.outside); }
    }
    expect(least).toBeGreaterThan(CLEARANCE);
  });

  it('lifts authored palms off the walk', () => {
    const r = plan()[0], [x, z] = r.xz(20, 1);
    expect(rearrangeStand([x, 5, z], 13, 6, true)!.pos[1]).toBeGreaterThan(10);
    expect(rearrangeStand([x, 5, z], 2, 2, false)).toBeNull();
    expect(rearrangeStand([1220, 5, 150], 13, 6, true)!.pos).toEqual([1220, 5, 150]);
  });

  it('keeps three levels of detail inside the budget', () => {
    expect(kits[0].tris).toBeLessThan(80000);
    expect(kits[1].tris).toBeLessThan(15000);
    expect(kits[2].tris).toBeLessThan(3000);
    const g = bake(kits[2], kits[0].lamps);
    expect(Array.from(g.attributes.position.array).every(Number.isFinite)).toBe(true);
    expect(kits[0].g.v.a.subarray(0, kits[0].g.count * STRIDE).every(Number.isFinite)).toBe(true);
  });
});
