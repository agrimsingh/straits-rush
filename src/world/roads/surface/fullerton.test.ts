import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { City } from '../kit/city';
import { Clearance } from '../kit/clearance';
import { fitFullerton, fullertonFit, fullertonX, fullertonZ, isFitted } from '../kit/fullerton';
import { sectionOn, stationOf } from '../kit/fullerton-sections';
import type { RoadData } from '../kit/types';
import { Plan } from '../markings/plan';
import { Composer } from '../runtime/compose';
import { decodeRoadDataAsync } from '../sim/data';
import { drainsOn } from './drains';
import { footwayAt, model } from './footway';
import layer from './gen';
import { AUTHORED, fullertonTrees } from './trees';

const file = resolve('public/__cursor/assets/roads/roads.bin');
const load = () => { const b = readFileSync(file); return decodeRoadDataAsync(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer); };
const kind = (c: City, u: number, v: number) => footwayAt(c, fullertonX(u, v), fullertonZ(u, v))?.kind;

describe('Fullerton refit', () => {
  it('leaves other road data alone', () => {
    const d = { edges: [] } as unknown as RoadData;
    expect(fullertonFit(fitFullerton(d))).toBeUndefined();
  });

  it.skipIf(!existsSync(file))('moves the carriageways onto the survey and keeps the graph joined', async () => {
    const d = fitFullerton(await load()), fit = fullertonFit(d)!;
    expect(fit.edges.size).toBeGreaterThan(10);
    for (const id of fit.edges.keys()) {
      const e = d.edges[id], A = d.nodes[e.a], B = d.nodes[e.b], k = e.pts.length - 3;
      expect(isFitted(e)).toBe(true);
      expect(Math.hypot(e.pts[0] - A.x, e.pts[2] - A.z)).toBeLessThan(0.02);
      expect(Math.hypot(e.pts[k] - B.x, e.pts[k + 2] - B.z)).toBeLessThan(0.02);
      expect(e.trimA + e.trimB).toBeLessThanOrEqual(e.length);
    }
    const c = new City(d);
    // surveyed kerbs at u = 120: -16.3 | 1.9 and 5.2 | 18.5
    expect([kind(c, 120, -15.5), kind(c, 120, 1), kind(c, 120, 3.5), kind(c, 120, 6), kind(c, 120, 18)]).toEqual(['road', 'road', 'median', 'road', 'road']);
    expect(kind(c, 120, -19)).toBe('footway');
    expect(kind(c, 120, 20)).toBe('verge');
    expect(kind(c, 165, 3.5)).toBe('road');
    const e = d.edges.find((q) => q.geo[0] === 'w479332225:0')!;
    expect(sectionOn(e, stationOf(e, 120))!.slabs).toBeGreaterThan(0);
    expect(drainsOn(model(c), e.id).every((q) => q.side === 1)).toBe(true);
    expect(kind(c, 80, 20)).toBe('footway');
    // lay-by entrance, planted island and the loop behind it
    expect([kind(c, 32, 18.5), kind(c, 5, 21), kind(c, 5, 28.5)]).toEqual(['road', 'island', 'road']);
    // the west kerb runs straight past the crossover
    const kerbAt = (u: number) => { let v = -14; while (kind(c, u, v) === 'road') v -= 0.01; return v; };
    expect(Math.abs(kerbAt(146) + kerbAt(148) - 2 * kerbAt(147))).toBeLessThan(0.05);
    expect(Math.abs((kerbAt(140) + kerbAt(156)) / 2 - kerbAt(148))).toBeLessThan(0.06);
    const trees = fullertonTrees(c, new Clearance());
    if (!AUTHORED) {
      expect(trees.length).toBeGreaterThan(12);
      expect(trees.filter((q) => q.pit).length).toBeGreaterThan(2);
    }
    const race = new Clearance({ zones: [{ id: 't', source: 'track', kinds: ['props'], path: [trees[0].x - 5, trees[0].z, trees[0].x + 5, trees[0].z], halfWidth: 8 }] });
    expect(fullertonTrees(c, race).some((q) => race.blocked('props', q.x, q.z, 2))).toBe(false);
    // the southbound yellow box sits in the two kerbside lanes
    const south = d.edges.find((q) => q.geo[0] === 'w22919331:2')!, boxes = new Plan(c).edge(south.id)!.boxes;
    expect(boxes).toHaveLength(1);
    expect(boxes[0].l0).toBeCloseTo(0, 1);
    const comp = new Composer(c, new Clearance(), [layer], 'medium');
    comp.strict = true;
    expect(comp.build(0, -2, 0).stats.surface.tris).toBeGreaterThan(10000);
  });
});
