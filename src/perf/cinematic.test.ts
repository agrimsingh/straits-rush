import { describe, expect, it } from 'vitest';
import { parseParams } from '../core/params';
import { BUDGETS, budgetTier, extraVmMs, frameTarget, subsystemBudget, tierBudget } from './budgets';
import { cinematicSettings, FramePacer, wantsCinematic } from './cinematic';

describe('richer tiers', () => {
  it('keeps rows inside each tier', () => {
    for (const t of ['high', 'ultra', 'cinematic'] as const) {
      const rows = BUDGETS.subsystems.map((s) => subsystemBudget(s.id, t)!);
      const sum = (k: 'gpuMs' | 'trisK') => rows.reduce((n, r) => n + r[k], 0);
      expect(sum('gpuMs')).toBeCloseTo(frameTarget(t).gpuMs, 0);
      expect(sum('trisK')).toBeLessThanOrEqual(tierBudget(t).trisK);
    }
    expect(extraVmMs('lighting', 'medium')).toBe(0);
    expect(extraVmMs('lighting', 'ultra')).toBeGreaterThan(extraVmMs('lighting', 'high'));
  });
  it('is opt-in through the URL', () => {
    const p = parseParams('?quality=cinematic');
    expect(p.quality).toBe('ultra');
    expect(wantsCinematic(p.raw)).toBe(true);
    expect(wantsCinematic(parseParams('?quality=ultra').raw)).toBe(false);
    expect(budgetTier(cinematicSettings())).toBe('cinematic');
  });
  it('paces 30 fps on 60 and 120 Hz displays', () => {
    for (const hz of [60, 120, 144]) {
      const f = new FramePacer(), q = cinematicSettings(); let n = 0;
      for (let i = 0; i < hz * 10; i++) if (f.ready(1000 + (i * 1000) / hz, q)) n++;
      expect(Math.abs(n - 300)).toBeLessThan(4);
    }
  });
});
