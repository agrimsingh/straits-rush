import { describe, expect, it } from 'vitest';
import { isSpecies, SPECIES } from '../core/catalog';
import { MORE } from './more/plan';
import { MORE as OFFMAP } from './offmap/plan';
import { PLANS } from './plan';

describe('avenue plans', () => {
  it('are well formed and stay outside the route', () => {
    for (const plan of [...Object.values(PLANS), ...Object.values(MORE), ...Object.values(OFFMAP)]) for (const st of plan) {
      for (const b of [...st.rows, ...(st.beds ?? [])]) {
        expect(b.s1).toBeGreaterThanOrEqual(b.s0);
        expect(b.e[0]).toBeGreaterThan(0.5);
        expect(b.e[1]).toBeGreaterThanOrEqual(b.e[0]);
      }
      for (const r of st.rows) {
        expect(r.species.length).toBeGreaterThan(0);
        for (const id of r.species) expect(isSpecies(id) && SPECIES[id].kind === 'tree').toBe(true);
        expect(r.h[0] > 4 && r.h[1] >= r.h[0] && r.crown[1] >= r.crown[0] && r.gap > 3).toBe(true);
        if (r.beat !== undefined) expect(r.fixed && r.beat >= 0 && r.beat <= 1).toBe(true);
      }
    }
  });
});
