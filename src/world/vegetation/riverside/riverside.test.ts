import { describe, expect, it } from 'vitest';
import { isSpecies } from '../core/catalog';
import { decode, STRIDE, type BankPlan } from './index';

const plan = import.meta.glob<BankPlan>('./plans/*.json', { eager: true, import: 'default' })['./plans/river-run.json'];

describe('riverside plan', () => {
  it('is well formed and stands on the banks', () => {
    for (const id of plan.species) expect(isSpecies(id), id).toBe(true);
    expect(plan.plants.length % STRIDE).toBe(0);
    expect(plan.drop.length % 2).toBe(0);
    expect(plan.clear.length % 3).toBe(0);
    const plants = decode(plan);
    expect(plants.length).toBe(plan.plants.length / STRIDE);
    for (const p of plants) {
      expect(Number.isFinite(p.x + p.y + p.z + p.heading)).toBe(true);
      expect(p.y).toBeGreaterThan(1.5);
      expect(p.scale).toBeGreaterThan(0.2);
      expect(p.scale).toBeLessThan(2.5);
    }
  });
});
