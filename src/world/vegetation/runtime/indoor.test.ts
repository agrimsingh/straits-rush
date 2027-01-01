import { describe, expect, it } from 'vitest';
import { fillOf, lineOf, resolvePlant } from '../core/api';
import { VegField } from './field';
import { indoorLevel } from './indoor';
import { createService } from './service';

describe('indoor plants', () => {
  it('resolves the optional setting', () => {
    const p = { species: 'heliconia', position: [0, 0, 0] as [number, number, number] };
    expect('indoor' in resolvePlant(p)).toBe(false);
    expect(resolvePlant({ ...p, indoor: true }).indoor).toBe(1);
    expect(resolvePlant({ ...p, indoor: 9 }).indoor).toBe(2);
    expect(resolvePlant({ ...p, indoor: NaN }).indoor).toBeUndefined();
    expect(lineOf('heliconia', [[0, 0, 0], [10, 0, 0]], { indoor: 0.5 })[0].indoor).toBe(0.5);
    expect(fillOf('heliconia', [[0, 0], [6, 0], [6, 6], [0, 6]], 0, { indoor: true })[0].indoor).toBe(1);
  });
  it('stores the level and clears it when a slot is reused', () => {
    const f = new VegField(), s = createService();
    f.setCity([], null);
    const h = s.plantDecl({ plants: [{ species: 'heliconia', position: [5, 1, 5], indoor: true }] });
    f.sync();
    expect(f.d.indoor[0]).toBe(indoorLevel(1));
    h.remove(); f.sync();
    const g = s.plant({ species: 'heliconia', position: [5, 1, 5] });
    f.sync();
    expect(f.d.on[0]).toBe(1); expect(f.d.indoor[0]).toBe(0);
    g.remove();
  });
});
