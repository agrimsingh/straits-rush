import { describe, expect, it } from 'vitest';
import { LampIndex } from './lamps';
import { FORMS, KitGeo, buildSection, completeCells, drape, joinRuns, runOf, seat, sectionsOf, type Bed, type Form, type KitCell, type Lod, type Run } from './geo';

const cells: Record<string, KitCell> = new Proxy({}, { get: () => ({ layer: 0, rect: [0, 0.5, 1, 0], aspect: 2, body: 0.8, fill: 0.8 }) });
const edge = (x0: number, x1: number, z: number) => Array.from({ length: (x1 - x0) / 2 + 1 }, (_, i) => [x0 + i * 2, 0, z] as [number, number, number]);
const bed = (form: string, x0 = 0, x1 = 40, d = 3): Bed => ({ id: form + x0, form, height: FORMS[form as Form] ?? 0.8, inner: edge(x0, x1, 0), outer: edge(x0, x1, d), seed: 1 });
const geo = (r: Run, lod: Lod = 0) => { const g = new KitGeo(); for (const s of sectionsOf(r)) buildSection(g, cells, s, lod); return g; };

describe('dense hedges', () => {
  for (const form of Object.keys(FORMS)) it(`builds ${form} with cheaper far levels`, () => {
    const r = runOf(bed(form))!, [a, b, c] = ([0, 1, 2] as Lod[]).map((l) => geo(r, l));
    expect(a.tris).toBeGreaterThanOrEqual(b.tris); expect(b.tris).toBeGreaterThanOrEqual(c.tris); expect(c.tris).toBeGreaterThan(0);
    expect(a.tris / 40).toBeLessThan(500);
    expect(a.pos.every(Number.isFinite)).toBe(true);
    expect(Math.max(...a.idx)).toBeLessThan(a.count);
  });
  const SURVEY: [string, string, string, number][] = [
    ['lily', 'spider-lily', '', 0.6], ['crinum', 'crinum', '', 0.5], ['liriope', 'liriope', '', 0.45], ['dianella', 'dianella', '', 0.45], ['tufts', 'ornamental-grass', '', 0.4],
    ['reeds', 'reeds', '', 1.2], ['bromeliad', 'bromeliad', '', 0.45], ['dracaena', 'dracaena', '', 2.6], ['understorey', 'fern', 'shaded loose understorey of ferns', 0.8],
    ['fernbed', 'fern', 'ferns and low leafy ground cover', 0.6], ['goldedge', 'fern', 'deep bed of ferns with clipped edging', 0.7],
    ['flowering', '', 'flowering shrubs with yellow flowers', 0.7], ['blossom', '', 'low clipped shrubs, white flowers and burgundy ground cover', 0.7],
  ];
  for (const [style, species, look, height] of SURVEY) it(`builds surveyed ${style} beds`, () => {
    for (const d of [1, 5]) {
      const r = runOf({ ...bed('loose-shrubs', 0, 40, d), height, species, look })!, [a, b, c] = ([0, 1, 2] as Lod[]).map((l) => geo(r, l));
      expect(r.style).toBe(style);
      expect(a.tris).toBeGreaterThanOrEqual(b.tris); expect(b.tris).toBeGreaterThanOrEqual(c.tris); expect(c.tris).toBeGreaterThan(0);
      expect(a.tris / 40).toBeLessThan(500);
      expect(a.pos.every(Number.isFinite)).toBe(true);
    }
  });
  it('fills in cells missing from older archives', () => {
    const c = cells.x, old = completeCells({ s_strap: c, s_lush: c, t_cover: c, b_pandan: c, b_red: c, b_loose: c });
    expect(old.b_lily).toBe(c); expect(old.t_soil).toBe(c);
    expect(runOf({ ...bed('garden-bed'), look: 'scattered red flowers' })!.bloom).toBe('b_ixora');
  });
  it('skips empty beds and accepts odd input', () => {
    expect(runOf(bed('none'))).toBeNull();
    expect(runOf(bed('something-else'))!.form).toBe('loose-shrubs');
    const r = runOf({ ...bed('loose-shrubs'), outer: [[40, 0, 3], [0, 0, 3]] })!;
    expect(r.depth).toBeCloseTo(3); expect(r.st[0].bz).toBeCloseTo(1);
  });
  it('joins beds that meet end to end', () => {
    const [a, b] = joinRuns([runOf(bed('clipped-hedge', 0, 20))!, runOf(bed('clipped-hedge', 20, 40))!]);
    expect(a.open).toEqual([false, true]); expect(b.open).toEqual([true, false]);
  });
  it('sits on made ground above it only', () => {
    const b = bed('garden-bed');
    expect(seat(b, () => -Infinity)).toBe(b);
    expect(seat(b, () => 1).inner[0][1]).toBe(1);
    expect(drape(runOf(b)!, () => -Infinity).st[0].lift).toBeUndefined();
    const r = drape(runOf(b)!, (_, z) => 1 - Math.abs(z - 1.5));
    expect(r.st[0].lift![3]).toBeCloseTo(1);
  });
  it('takes spill from nearby lamps only', () => {
    const l = new LampIndex([{ p: [0, 1.4, 0], to: [0, 0, -3], lux: 0.9, range: 11 }]).write([0, 0.5, 1, 0, 0.5, 3, 0, 0.5, 20]);
    expect(l[3]).toBeGreaterThan(l[7]); expect(l[7]).toBeGreaterThan(0); expect(l[11]).toBe(0);
    expect(l[6]).toBeLessThan(0);
  });
});
