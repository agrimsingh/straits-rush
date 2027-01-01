import { describe, expect, it } from 'vitest';
import { BASE_PARAMS } from '../../core/classify';
import { Rng, area, obb, orient, pointInPoly, distToRing } from '../../core/geom';
import type { BuildCtx, RoofRegion } from '../../core/kit';
import { Sink } from '../../core/sink';
import type { MeshData } from '../../core/sink';
import type { Building, KitId, Lod, Params, Part, RoofTop, Vec2 } from '../../core/types';
import roofs, { ROOF_BUDGET } from './index';

const rect = (x: number, z: number, w: number, d: number): Vec2[] => [[x, z], [x + w, z], [x + w, z + d], [x, z + d]];
const circle = (r: number, n = 40): Vec2[] => Array.from({ length: n }, (_, i) => [Math.cos((i / n) * 6.2832) * r, Math.sin((i / n) * 6.2832) * r]);

function region(poly: Vec2[], o: Partial<Params> = {}, holes: Vec2[][] = [], blocked: Vec2[][] = [], h = 60, seed = 7): [RoofRegion, Building] {
  const p: Params = { ...BASE_PARAMS, kit: 'concrete' as KitId, style: 'ribbon', x: {}, ...o };
  poly = orient(poly); holes = holes.map((q) => orient(q, true));
  const part = { id: 'p', index: 0, poly, holes, y0: 4, y1: 4 + h, base: 0, top: h, onGround: true, area: area(poly), obb: obb(poly), edges: [], holeEdges: [], p, src: {}, covered: blocked } as unknown as Part;
  const b = { id: 'test', src: { type: 'office', area: part.area }, p, parts: [part], groundY: 4, h, seed, fitted: false, hidden: false, main: 0 } as unknown as Building;
  return [{ poly, holes, y: 4 + h, parapet: 1, part, blocked }, b];
}
function build([r, b]: [RoofRegion, Building], lod: Lod = 0): MeshData {
  const g = new Sink(); g.groundY = 4;
  roofs.build({ b, lod, g, rng: new Rng(1), detail: 1, parts: b.parts, spec: () => 0 } as unknown as BuildCtx, r);
  return g.build();
}
function stray(m: MeshData, r: RoofRegion) {
  let n = 0;
  for (let i = 0; i < m.pos.length; i += 3) {
    const x = m.pos[i], y = m.pos[i + 1], z = m.pos[i + 2];
    if (!Number.isFinite(x + y + z) || y < r.y - 0.01) { n++; continue; }
    const near = (q: Vec2[]) => distToRing(x, z, q) < 0.01;
    if (!pointInPoly(x, z, r.poly, r.holes) && ![r.poly, ...r.holes].some(near)) n++;
    else if (r.blocked.some((q) => pointInPoly(x, z, q) && !near(q))) n++;
  }
  return n;
}

const L: Vec2[] = [[0, 0], [60, 0], [60, 22], [24, 22], [24, 55], [0, 55]];
const KINDS: RoofTop[] = ['auto', 'plant', 'tanks', 'garden', 'pool', 'helipad', 'solar'];

describe('rooftops', () => {
  const shapes: [Vec2[], Vec2[][], Vec2[][]][] = [
    [L, [], []], [circle(26), [], [rect(-6, -6, 12, 12)]], [rect(0, 0, 90, 70), [rect(35, 25, 18, 18)], []],
    [[[0, 0], [50, 10], [10, 45]], [], [rect(35, -5, 30, 40)]], [rect(0, 0, 70, 9), [], []],
  ];
  it.each(KINDS)('%s stays inside the deck and within budget', (top) => {
    shapes.forEach(([poly, holes, blocked], i) => {
      const reg = region(poly, { top, kit: (['concrete', 'glass', 'condo', 'hdb', 'mall'] as KitId[])[i] }, holes, blocked, 100, 11 + i);
      reg[0].kind = top;
      for (const lod of [0, 1] as Lod[]) {
        const m = build(reg, lod);
        expect(m.tris).toBeGreaterThan(lod ? 0 : 20);
        expect(m.tris).toBeLessThanOrEqual(ROOF_BUDGET[lod]);
        expect(stray(m, reg[0])).toBe(0);
      }
    });
  });
  it('is deterministic and respects none', () => {
    const a = build(region(L)), b = build(region(L));
    expect(a.tris).toBeGreaterThan(100);
    expect(Array.from(a.pos)).toEqual(Array.from(b.pos));
    expect(build(region(L, { top: 'none' })).tris).toBe(0);
    expect(build(region(L), 2).tris).toBe(0);
  });
  it('tolerates degenerate and fully covered decks', () => {
    for (const s of [rect(0, 0, 40, 1), rect(0, 0, 3, 3), [[0, 0], [10, 0], [20, 0]] as Vec2[]]) expect(build(region(s)).tris).toBe(0);
    expect(build(region(rect(0, 0, 20, 20), {}, [], [rect(-1, -1, 22, 22)])).tris).toBe(0);
    const bad = region(L); bad[0].poly = []; expect(build(bad).tris).toBe(0);
  });
  it('winds faces to match their normals', () => {
    for (const top of ['plant', 'garden', 'screened'] as const) {
      const m = build(region(rect(0, 0, 60, 45), top === 'screened' ? { top: 'plant', x: { rtopStyle: 'screened' } } : { top }));
      let bad = 0;
      const P = (i: number, c: number) => m.pos[m.idx[i] * 3 + c];
      for (let i = 0; i < m.idx.length; i += 3) {
        const e = [0, 1, 2].map((c) => P(i + 1, c) - P(i, c)), f = [0, 1, 2].map((c) => P(i + 2, c) - P(i, c));
        const n = [e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]];
        const dot = [0, 1, 2].reduce((s, c) => s + n[c] * (m.nrm[m.idx[i] * 4 + c] + m.nrm[m.idx[i + 1] * 4 + c] + m.nrm[m.idx[i + 2] * 4 + c]), 0);
        if (dot < 0) bad++;
      }
      expect(bad / m.tris).toBeLessThan(0.02);
    }
  });
});
