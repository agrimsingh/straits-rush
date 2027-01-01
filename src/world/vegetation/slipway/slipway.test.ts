import { describe, expect, it } from 'vitest';
import { isSpecies, SPECIES } from '../core/catalog';
import { decode, settle, STRIDE, type SlipPlan } from './index';
import plan from './plan.json';

const P: SlipPlan = plan;
const sizeAt = (id: keyof typeof SPECIES) => ({ height: SPECIES[id].length > 0 ? 0.85 : 15, crown: 14, variants: 3 });
const inside = (x: number, z: number) => x > -860 && x < -655 && z > -810 && z < -670;

describe('slipway plan', () => {
  it('is well formed and stays inside the reviewed stretch', () => {
    for (const id of P.species) expect(isSpecies(id) && (SPECIES[id].kind === 'tree' || SPECIES[id].length > 0), id).toBe(true);
    expect(P.plants.length % STRIDE).toBe(0);
    expect(P.drop.length % 2).toBe(0);
    const placed = decode(P, sizeAt);
    expect(placed.length).toBeGreaterThan(0);
    expect(placed.length).toBe(P.plants.length / STRIDE);
    for (const { p } of placed) {
      expect(Number.isFinite(p.x + p.y + p.z + p.heading + p.scale + p.spread)).toBe(true);
      expect(inside(p.x, p.z)).toBe(true);
    }
    for (let i = 0; i < P.drop.length; i += 2) expect(inside(P.drop[i], P.drop[i + 1])).toBe(true);
  });

  it('steps aside for a spectator or leaves the plant out', () => {
    const one = (give: number) => decode({ species: ['angsana'], plants: [0, 0, 0, 4, 0, 12, 11, 0, give], drop: [] }, sizeAt)[0];
    const crowd = (fx: number) => ({ near: (x: number, _y: number, z: number, r: number) => Math.hypot(x - fx, z) < r });
    const q = one(1.5);
    expect(settle(q, crowd(20))).toBe(q.p);
    const moved = settle(q, crowd(0.8));
    expect(moved && moved.x).toBeLessThan(0);
    expect(settle(one(0), crowd(0))).toBeNull();
  });
});
