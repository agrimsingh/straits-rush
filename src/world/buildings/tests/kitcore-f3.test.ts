import { describe, expect, it } from 'vitest';
import { QUALITY_PRESETS } from '../../../core/quality';
import { budgetTier, tierBudget } from '../../../perf/budgets';
import { cinematicSettings } from '../../../perf/cinematic';
import { scanIndex } from '../../../render/materials/pbr/catalog';
import { closeOnly, emitModelled } from '../core/detail';
import { FACADE_FLOATS, facadeLayout } from '../core/facade';
import type { FacadeSpec } from '../core/facade';
import type { BuildCtx } from '../core/kit';
import { Sink } from '../core/sink';
import type { Frame } from '../core/sink';
import { TIER_NAMES, closeReach, lod0Reach, nearTier, tierLevel, tierQuality } from '../core/tiers';
import { FRAG_PARS } from '../render/glsl';
import { SHARED_SCANS } from '../render/glsl-scans';

const F: Frame = { x: 0, y: 0, z: 0, tx: 1, tz: 0, nx: 0, nz: 1, len: 24 };
const spec = (o: Partial<FacadeSpec> = {}): FacadeSpec => ({
  pattern: 'punched', mat: 'concrete', bay: 3, floor: 3.5, win: [0.5, 0.5], sill: 0.3, recess: 0.2, split: [2, 1], group: 1,
  wall: '#a0a0a0', trim: '#c0c0c0', frame: '#404040', glass: '#405060', wear: 0.4, lit: 0.4, warm: 0.5, glow: '#ffffff', glowMode: 'none',
  interior: 'home', groundY: 0, height: 30, seed: 3, ...o,
});

describe('kit core f3', () => {
  it('follows the perf budget table above medium', () => {
    const m = QUALITY_PRESETS.medium.distanceScale;
    for (const q of [QUALITY_PRESETS.high, QUALITY_PRESETS.ultra, cinematicSettings()]) {
      const name = budgetTier(q), lv = tierLevel(name), t = tierBudget(name);
      expect(TIER_NAMES[lv]).toBe(name);
      expect(lod0Reach(lv, q.distanceScale)).toBeCloseTo(lod0Reach(1, m) * t.lodReach);
      expect(closeReach(lv, q.distanceScale)).toBeCloseTo(closeReach(1, m) * t.lodReach);
      expect(nearTier(lv).budget).toBe(Math.round(nearTier(1).budget * t.scale));
      expect(nearTier(lv).relief).toBe(t.lodTris);
    }
    expect(tierQuality(4)).toBe(tierQuality(3));
  });

  it('packs night layout and climbers beside the other controls', () => {
    const g = new Sink(), s = g.addFacade(spec({ nightLayout: 'runs', climbers: 1, relief: 1.2, tempMix: 1 }));
    const t = g.raw().fac, B = t[s * FACADE_FLOATS + 42], L = facadeLayout(t, s);
    expect((B >> 19) & 7).toBe(4); expect(B >> 22).toBe(3); expect((B >> 15) & 15).toBe(15);
    expect(L.relief).toBeCloseTo(1.2); expect(L.decorated).toBe(true);
    const d = g.addFacade(spec());
    expect(g.raw().fac[d * FACADE_FLOATS + 42] >> 19).toBe(0);
  });

  it('maps only known shared scans', () => {
    for (const [name] of Object.values(SHARED_SCANS)) expect(scanIndex(name)).toBeGreaterThanOrEqual(0);
    expect(FRAG_PARS).toContain('#define PBR_API');
  });

  it('takes a per-piece reach', () => {
    const g = new Sink(); g.closeOn = true;
    closeOnly({ g, close: true, lod: 0 } as unknown as BuildCtx, (c) => { c.surf('paint', '#888888'); c.rect(F, 0, 0, 2, 2); }, { reach: 0.5 });
    expect(g.build().close?.chunks[0].reach).toBe(0.5);
  });

  it('adds fixtures to older homes only', () => {
    const tris = (o: Partial<FacadeSpec>, fixtures: boolean) => {
      const g = new Sink(), s = g.addFacade(spec(o));
      emitModelled(g, F, s, 0, 0, 24, 28, 0, [0, 0, 1], { rich: true, fixtures });
      return g.triCount;
    };
    expect(tris({}, true)).toBeGreaterThan(tris({}, false));
    expect(tris({ interior: 'office' }, true)).toBe(tris({ interior: 'office' }, false));
  });
});
