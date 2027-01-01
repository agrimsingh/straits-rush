import { describe, expect, it } from 'vitest';
import type { ResolvedPlant } from '../core/api';
import { Refit } from '../fit';
import { refittedIn } from '../fit/placed';
import { toSource, VegField } from '../runtime/field';
import { alternate, alternateRows, fitForm } from './fitted';

const models = [
  { form: 'rain-tree', h: 17, w: 22 }, { form: 'mahogany', h: 17.7, w: 12.6 }, { form: 'hopea', h: 13.8, w: 9.7 },
  { form: 'young-street-tree', h: 8, w: 4.1 }, { form: 'street-tree', h: 11, w: 7.5 },
];

describe('refitted bough trees', () => {
  it('fills the planned size with a model of fitting proportions', () => {
    const a = fitForm(models, 'pulai', 20, 12, 0.3)!, b = fitForm(models, 'trumpet-tree', 14, 10, 0.6)!;
    expect(models[a.m].form).toBe('mahogany');
    expect(models[b.m].form).toBe('hopea');
    expect(models[a.m].h * a.s).toBeCloseTo(20);
    expect(models[b.m].w * b.s * b.spread).toBeCloseTo(10);
  });
  it('knows the planned size of each refitted tree while it stands', () => {
    const f = new VegField({ groundY: 4 });
    const t: ResolvedPlant = { species: 'angsana', x: -400, y: 4, z: 600, heading: 0, scale: 1, spread: 1, variant: 0 };
    f.setCity([toSource([t])], null);
    const r = new Refit(f, { species: ['hopea'], drop: [-400, 600], trees: [0, 0, -400, 600, 9, 5, 0, 0] }, () => ({ height: 8, crown: 5, variants: 1 }));
    expect(refittedIn(f)!.took(0)).toBe(true);
    expect([...refittedIn(f)!.sizes.values()]).toEqual([{ height: 9, crown: 5 }]);
    r.dispose();
    expect(refittedIn(f)).toBeUndefined();
  });
  it('alternates light and shade along the route', () => {
    const t = [30, 10, 20].map((at) => ({ at, seed: 0.6, beat: 0 }));
    alternate(t);
    expect(t.map((o) => o.beat > 0.5)).toEqual([true, true, false]);
  });
  it('alternates each row of refitted trees on its own and lights the first after a gap', () => {
    const t = [[100, 4], [102, 20], [120, 4], [140, 4], [200, 4]].map(([at, gap]) => ({ at, gap, r: 5, seed: 0.5, beat: 0 }));
    alternateRows(t);
    expect(t.map((o) => o.beat > 0.5)).toEqual([true, false, false, true, true]);
  });
});
