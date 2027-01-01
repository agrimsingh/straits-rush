import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { City } from '../kit/city';
import { Clearance } from '../kit/clearance';
import { fitFullerton } from '../kit/fullerton';
import { frameAt } from '../kit/geom';
import type { TileCtx } from '../kit/layer';
import { MeshBuilder } from '../kit/mesh';
import { fitSurvey, surveyFit } from '../kit/survey-fit';
import { KERB, REC } from '../runtime/chunks';
import { Composer } from '../runtime/compose';
import { decodeRoadDataAsync } from '../sim/data';
import { drainsOn } from './drains';
import { model } from './footway';
import layer from './gen';
import { G_EDGE, GRIME, Grime } from './grime';
import { askew, stud } from './sculpt';

const file = resolve('public/__cursor/assets/roads/roads.bin');
const load = () => { const b = readFileSync(file); return decodeRoadDataAsync(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer); };

describe('chunked kerb detail', () => {
  it('winds grime patches upward and keeps settling slight', () => {
    const m = new MeshBuilder(), g = new Grime({ mesh: () => m } as unknown as TileCtx);
    g.patch(G_EDGE, (u, o, h) => [u, h, o], 0, 1, 0, 1, 0, 0.5);
    g.patch(G_EDGE, (u, o, h) => [o, h, u], 0, 1, 0, 1, 0, 0.5);
    const { position: P, index: I } = m.build();
    for (let t = 0; t < I.length; t += 3) {
      const [a, b, c] = [I[t] * 3, I[t + 1] * 3, I[t + 2] * 3];
      expect((P[b + 2] - P[a + 2]) * (P[c] - P[a]) - (P[b] - P[a]) * (P[c + 2] - P[a + 2])).toBeGreaterThan(0);
    }
    for (let k = 0; k < 50; k++) { const q = askew((u, o, h) => [u, h, o], 0, 0, k)(0.3, 0.3, 0); expect(Math.hypot(q[0] - 0.3, q[1], q[2] - 0.3)).toBeLessThan(0.02); }
  });

  it('winds studs outward', () => {
    for (const k of [1, -1]) {
      const m = new MeshBuilder();
      stud(m, 0, 0, 0, 0.02, 0, 0, 0.02 * k, 0.01);
      const { position: P, index: I } = m.build();
      for (let t = 0; t < I.length; t += 3) {
        const [a, b, c] = [I[t] * 3, I[t + 1] * 3, I[t + 2] * 3];
        expect((P[b + 2] - P[a + 2]) * (P[c] - P[a]) - (P[b] - P[a]) * (P[c + 2] - P[a + 2])).toBeGreaterThan(0);
      }
    }
  });
});

describe.skipIf(!existsSync(file))('citywide rollout', () => {
  it('shifts carriageways onto the survey and keeps the graph joined', async () => {
    const d = fitFullerton(await load());
    const before = d.edges.map((e) => e.pts);
    const fit = surveyFit(fitSurvey(d))!;
    expect(fit.edges.size).toBeGreaterThan(100);
    let worst = 0, gap = 0;
    for (const id of fit.edges.keys()) {
      const e = d.edges[id], A = d.nodes[e.a], B = d.nodes[e.b], k = e.pts.length - 3;
      gap = Math.max(gap, Math.hypot(e.pts[0] - A.x, e.pts[2] - A.z), Math.hypot(e.pts[k] - B.x, e.pts[k + 2] - B.z));
      const o = before[id], f = frameAt(e.pts, e.cum, e.length / 2), v = fit.shift(f.x, f.z, [0, 0]);
      worst = Math.max(worst, Math.hypot(v[0], v[1]));
      expect(o).not.toBe(e.pts);
    }
    expect(gap).toBeLessThan(0.05);
    expect(worst).toBeGreaterThan(1.5);
    expect(worst).toBeLessThan(3.5);
  });

  it('builds modelled kerbs and inlets on an ordinary street', async () => {
    const c = new City(fitSurvey(fitFullerton(await load()))), comp = new Composer(c, new Clearance(), [layer], 'medium');
    comp.strict = true;
    comp.chunked = true;
    const levels = (lod: 0 | 1) => {
      let fine = 0, coarse = 0;
      for (const k of comp.build(1, -4, lod).chunks ?? []) {
        expect(k.data.position.every(Number.isFinite)).toBe(true);
        for (let o = 0; o < k.table.length; o += REC) if (k.table[o + 2] === KERB) { fine += k.table[o + 4]; coarse += k.table[o + 6]; }
      }
      return [fine, coarse];
    };
    const [fine, coarse] = levels(0);
    expect(coarse).toBeGreaterThan(0);
    expect(fine).toBeGreaterThan(coarse * 3);
    const n = c.edgesIn({ minX: 256, minZ: -1024, maxX: 512, maxZ: -768 }).reduce((s, e) => s + drainsOn(model(c), e.id).length, 0);
    expect(n).toBeGreaterThan(5);
    expect(levels(1)).toEqual([0, 0]);
    expect(comp.build(1, -4, 0).meshes.has(GRIME)).toBe(false);
    expect(new Composer(c, new Clearance(), [layer], 'high').build(1, -4, 0).meshes.has(GRIME)).toBe(true);
  });
});
