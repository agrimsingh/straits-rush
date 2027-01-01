import { describe, expect, it } from 'vitest';
import gaps from '../../dense/stands/tools/gaps.json';
import layout from '../../dense/stands/tools/layout.json';
import { bambooOf, planOf } from './plan';

describe('lady-palms', () => {
  const plan = planOf(new URLSearchParams())!;
  it('is on unless switched off', () => {
    expect(plan.trees.length).toBeGreaterThan(10);
    expect(planOf(new URLSearchParams('sm.lady-palms=0'))).toBeNull();
  });
  it('uses only models the stands already load', () => {
    for (const m of plan.models) expect(gaps.models).toContain(m);
    for (const k of plan.kinds) expect([...layout.kinds, ...gaps.kinds]).toContain(k);
  });
  it('hides only plants the stands hold', () => {
    const all = [...layout.plants, ...layout.more.plants, ...gaps.plants, ...gaps.trees];
    for (const [x, z] of plan.hide) expect(all.some((p) => Math.hypot(p[1] - x, p[3] - z) < 0.5)).toBe(true);
  });
  it('stays beside the Heritage Gardens', () => {
    for (const t of plan.trees) { expect(t[8]).toBeGreaterThan(1150); expect(t[8]).toBeLessThan(1380); }
    for (const b of bambooOf(plan)) expect(b.height).toBeLessThan(10);
  });
});
