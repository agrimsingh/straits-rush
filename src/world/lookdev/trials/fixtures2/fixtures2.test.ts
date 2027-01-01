import { afterEach, describe, expect, it, vi } from 'vitest';
import type { WorldContext } from '../../../../core/world-types';
import { fieldGrade, gradeField } from '../../../../render/lighting/step/night-field/api';
import { LOOKS } from '../../../../render/post/look';
import { trackOf } from '../../../../sim/track';
import def from '../../../../tracks/marina-night/track';
import { DECK_EDITS } from '../../../trackside/decks/shader';
import { TEXELS, type Layout } from '../../../trackside/street/layout';
import { wanted } from './gate';
import { Grade } from './grade';
import { Plan, bounds } from './plan';
import { Scene } from './scene';
import { STREET_APPLY, STREET_PARS, streetTexture } from './street';

const ctx = (tier: string, timeOfDay: number, q = '') => ({ inCity: true, env: { timeOfDay }, services: new Map(), params: { raw: new URLSearchParams(q) }, quality: { tier } }) as unknown as WorldContext;

describe('fixtures2', () => {
  afterEach(() => { vi.unstubAllGlobals(); fieldGrade.weight = 0; fieldGrade.circuit = false; });

  it('runs at night only and leaves low alone', () => {
    vi.stubGlobal('document', {});
    expect(wanted(ctx('medium', 20))).toBe(true);
    expect(wanted(ctx('high', 12))).toBe(false);
    expect(wanted(ctx('low', 20))).toBe(false);
    expect(wanted(ctx('high', 20, 'fixtures2=0'))).toBe(false);
  });

  it('holds exposure under the route light field and gives the look back', () => {
    fieldGrade.weight = 1; fieldGrade.circuit = true;
    const was = { ...LOOKS.night }, o = { autoExposure: true, exposureBias: 0, contrast: 1.2 };
    const g = new Grade({ getOptions: () => ({ ...o }), setOptions: (n) => Object.assign(o, n) });
    g.apply(0.5, -0.9, 1.1);
    expect(o.contrast).toBeCloseTo(1.15);
    g.apply(1, -0.9, 1.1);
    const L = { ...LOOKS.night }; gradeField(L, 1);
    expect(L.lo).toBeCloseTo(-0.9); expect(L.hi).toBeCloseTo(-0.9);
    g.release();
    expect(LOOKS.night).toEqual(was);
    expect(o).toEqual({ autoExposure: true, exposureBias: 0, contrast: 1.2 });
  });

  it('draws the shared street layout with its extra markings and decks', () => {
    const layout = { rows: new Array(20), runs: [], length: 20, covered: 10 } as unknown as Layout, data = new Float32Array(20 * TEXELS * 4);
    for (let i = 10; i < 20; i++) data[i * TEXELS * 4 + 3] = 1;
    const extra = { data: new Float32Array(20 * 12 * 4).fill(7), width: 12 };
    const st = streetTexture({ layout, data, extra }, 0, 14), d = st.tex.image.data as Float32Array;
    expect(st.rows).toBe(5);
    expect([d[10 * 48 + 3], d[10 * 48 + 40]]).toEqual([1, 7]);
    expect(streetTexture(null, 0, 10).rows).toBe(0);
    expect(STREET_PARS.indexOf('vec4 sdPaint')).toBeGreaterThan(STREET_PARS.indexOf('vec4 stAt'));
    expect(STREET_APPLY).toContain('sdPaint(int(S4.y)');
    for (const [, b] of DECK_EDITS) expect(STREET_APPLY).toContain(b);
  });

  it('dresses the stretch with floodlights', () => {
    const t = trackOf(def)!, s0 = bounds(t)![1] - 120, s1 = s0 + 120;
    const P = new Plan(t, s0, s1, { ground: (_x, _z, y) => ({ y, kind: 'road' }), landmarks: [], trunks: [] });
    const sc = new Scene(t, P, { board: [[0, 0, 1, 1]] }, false);
    expect(sc.lights.some((l) => l.flood)).toBe(true);
  });
});
