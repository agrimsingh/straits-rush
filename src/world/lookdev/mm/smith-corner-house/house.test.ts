import { describe, expect, it } from 'vitest';
import { clearanceMask, makeLoc, trackOf } from '../../../../sim/track';
import type { LocalLightDesc } from '../../../../render/lighting/shared';
import { nanyang, type CornerLot } from '../../../../tracks/chinatown-sprint/facade';
import { Mesh } from '../../../../tracks/chinatown-sprint/kit';
import def from '../../../../tracks/chinatown-sprint/track';
import type { BuildingIndex } from '../../../buildings/api';
import { houseMode } from './flag';
import { cornerHouse } from './house';

// The Smith Street edge of w172769069.
const edge = { a: [-898.6, 130.5], b: [-919.5, 118.1], n: [0.51, -0.86], len: 24.3, ctx: { street: 'Smith Street' } };
const index = { resolved: () => ({ groundY: 4, parts: [{ edges: [edge] }] }) } as unknown as BuildingIndex;

describe('smith corner house', () => {
  const t = trackOf(def)!, mask = clearanceMask(t), loc = makeLoc();
  const site = { rich: false, occupied: () => false, ground: (_x: number, _z: number, y: number) => y, people: [] };

  it('keeps the lights, the footprint and the street lamp', () => {
    const a = new Mesh(), b = new Mesh(), la: LocalLightDesc[] = [], lb: LocalLightDesc[] = [];
    const ra = nanyang(a, t, index, site, la), rb = nanyang(b, t, index, site, lb, () => {});
    expect(rb).toEqual(ra);
    expect(lb).toEqual(la);
    expect(b.tris).toBeGreaterThan(50);
  });

  for (const rich of [false, true]) it(`stays out of the driving corridor (${rich ? 'high' : 'medium'})`, () => {
    let lot: CornerLot | null = null;
    nanyang(new Mesh(), t, index, site, [], (l) => { lot = l; });
    const g = new Mesh(); cornerHouse(g, lot!, rich);
    expect(g.tris).toBeGreaterThan(3000);
    expect(g.tris).toBeLessThan(20000);
    let n = 0;
    for (let i = 0; i < g.pos.length; i += 3) {
      const x = g.pos[i], y = g.pos[i + 1], z = g.pos[i + 2];
      if (mask.distance(x, z, 1) > 0) continue;
      t.locate(x, y, z, null, loc);
      if (loc.outside <= 0 && y - loc.y < 5.9) n++;
    }
    expect(n).toBe(0);
    expect(g.fillAt).toBeNull();
    expect(g.fill + g.cover).toBe(0);
  });

  it('can be switched off', () => {
    expect(houseMode(new URLSearchParams(''))).toBe('on');
    expect(houseMode(new URLSearchParams('mm.smith-corner-house=0'))).toBeNull();
    expect(houseMode(new URLSearchParams('mm.smith-corner-house=dev'))).toBe('dev');
  });
});
