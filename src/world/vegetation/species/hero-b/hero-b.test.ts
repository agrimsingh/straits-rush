import { describe, expect, it } from 'vitest';
import { SPECIES } from '../../core/catalog';
import { species } from './index';
import { FAR_MODULES, MODULES, buildModule } from './tools/bough';
import { grow, type Habit } from './tools/grow';

const habit: Habit = { H: 18, R: 5, fork: 4.5, base: 6.4, tr: 0.27, limbs: 4, lift: 1.2, waist: 0.45, lump: 0.18, lean: [0.3, 0.2], step: 0.4, attractors: 1200, leader: 0.18, clumps: 12, cr: 2 };

describe('hero-b', () => {
  it('declares baked variants matching the catalog', () => {
    for (const d of species) {
      expect(d.baked).toBe(true);
      expect(!!d.hero).toBe(SPECIES[d.id].family !== 'hero');
      expect(d.variantCount).toBe(SPECIES[d.id].variants);
    }
  });

  it('fits every baked view in the atlas', () => {
    for (const set of [MODULES, FAR_MODULES]) expect(set.reduce((n, m) => n + m.px * m.px, 0)).toBeLessThanOrEqual(2048 * 2048);
    expect(buildModule(MODULES[0]).leaves.length).toBeGreaterThan(60);
  });

  const habits: Habit[] = [habit, { ...habit, clumps: 30, cr: 1.4, open: { lobes: 10, gap: 1.1, flat: 0.75 } }, { ...habit, clumps: 40, cr: 1.2, leader: 0.7, curve: 1, elbow: 0.7, open: { lobes: 10, gap: 1.2, flat: 0.85, vary: 0.3, inner: 0.4 } }, { ...habit, leader: 0.86, tiers: { n: 5, per: 4, rise: 0.2, irreg: 0.3, flat: 0.5, taper: 2 } }];
  it.each(habits)('grows a connected skeleton with several branch orders', (habit) => {
    const sk = grow(habit, 'test');
    sk.nodes.forEach((n, i) => { if (i) expect(n.parent).toBeLessThan(i); });
    expect(Math.max(...sk.chains.map((c) => c.level))).toBeGreaterThanOrEqual(3);
    sk.clumps.forEach((_, i) => expect(sk.nodes.some((n) => n.clump === i && !n.fixed)).toBe(true));
    expect(sk.nodes[0].r).toBeCloseTo(habit.tr, 2);
  });
});
