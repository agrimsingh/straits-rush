import { afterEach, describe, expect, it, vi } from 'vitest';
import type { WorldContext } from '../../../../core/world-types';
import { fieldGrade } from '../../../../render/lighting/step/night-field/api';
import { LOOKS, lookAt } from '../../../../render/post/look';
import { trackOf } from '../../../../sim/track';
import def from '../../../../tracks/marina-night/track';
import { Circuit } from './circuit';
import { BLEND, RUNS, enabled, isNight, weight } from './gate';
import { Grade } from './grade';
import { Run } from './plan';
import { even } from './roadlight';

const run = RUNS['marina-night'];
const ctx = (tier: string, q = '') => ({ params: { raw: new URLSearchParams(q) }, quality: { tier } }) as unknown as WorldContext;

describe('fixtures', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('runs at night only and leaves low alone', () => {
    expect(isNight(20)).toBe(true);
    expect(isNight(2)).toBe(true);
    for (const h of [8, 12, 17, 19]) expect(isNight(h)).toBe(false);
    vi.stubGlobal('document', {});
    expect(enabled(ctx('medium'))).toBe(true);
    expect(enabled(ctx('low'))).toBe(false);
    expect(enabled(ctx('high', 'fixtures=0'))).toBe(false);
  });

  it('eases exposure in at both ends and gives the look back', () => {
    expect(weight(run, run.s0 - BLEND, 0)).toBe(0);
    expect(weight(run, run.s1 + BLEND, 0)).toBe(0);
    expect(weight(run, run.s0 - BLEND / 2, 0)).toBeCloseTo(0.5);
    expect(weight(run, run.s1 + BLEND / 2, 0)).toBeCloseTo(0.5);
    expect(weight(run, run.s0, 0)).toBe(1);
    const was = { ...LOOKS.night }, o = { autoExposure: true, exposureBias: 0, contrast: 1.2, bloomIntensity: 1 };
    const g = new Grade({ getOptions: () => ({ ...o }), setOptions: (n) => Object.assign(o, n) }), to = { ev: -0.9, contrast: 1.08, bloom: 0.8 };
    g.apply(0.5, to);
    expect(o.contrast).toBeCloseTo(1.14);
    expect(LOOKS.night.hi).toBeCloseTo((was.hi - 0.9) / 2);
    fieldGrade.weight = 1; fieldGrade.circuit = true;
    g.apply(1, to);
    expect([LOOKS.night.lo, LOOKS.night.hi, o.exposureBias]).toEqual([-0.9, -0.9, 0]);
    const seen = lookAt(-0.5);
    expect(seen.lo).toBeCloseTo(-0.9); expect(seen.hi).toBeCloseTo(-0.9);
    g.release();
    expect(fieldGrade.weight).toBe(1);
    fieldGrade.weight = 0; fieldGrade.circuit = false;
    expect(LOOKS.night).toEqual(was);
    expect(o).toEqual({ autoExposure: true, exposureBias: 0, contrast: 1.2, bloomIntensity: 1 });
  });

  it('keeps vistas clear and marks closed side streets', () => {
    const t = trackOf(def)!, c = t.pointAt(0, 1060, -(t.sampleAt(0, 1060).halfWidth + 4));
    const R = new Run(t, run.s0, run.s1, { surface: (_x, _z, y) => ({ y, kind: 'road' }), building: () => false, tree: () => false, water: () => false }, { closures: [c], vistas: run.vistas });
    expect(R.closures).toHaveLength(1);
    expect(R.closures[0].side).toBe(-1);
    const sc = new Circuit(R, { board: [[0, 0, 1, 1]] }, false);
    expect(sc.plants.length).toBeGreaterThan(0);
    for (const p of sc.plants) {
      const l = t.locateOn(0, p.position[0], p.position[1], p.position[2]);
      expect(R.vista(l.s, l.offset > 0 ? 1 : -1)).toBe(false);
    }
  });

  it('bounds road light', () => {
    expect(even(2.4, 2.4)).toBeCloseTo(2.4);
    expect(even(20, 2.4) / even(0, 2.4)).toBeLessThan(1.7);
  });
});
