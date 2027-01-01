import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { City } from '../kit/city';
import { Clearance } from '../kit/clearance';
import { fitFullerton } from '../kit/fullerton';
import { project } from '../kit/geom';
import { fitParking, fitRows, widened } from '../kit/parking';
import { fitSurvey } from '../kit/survey-fit';
import gen from '../markings/gen';
import { STYLE } from '../markings/styles';
import { Composer } from '../runtime/compose';
import { createRoads } from '../sim/api';
import { decodeRoadDataAsync, readFootData } from '../sim/data';

const file = resolve('public/__cursor/assets/roads/roads.bin');
const load = () => { const b = readFileSync(file); return decodeRoadDataAsync(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer); };

describe.skipIf(!existsSync(file))('kerbside parking', () => {
  it('widens Temple Street and keeps double yellows off its bays', async () => {
    const d = fitParking(fitSurvey(fitFullerton(await load()), fitRows()));
    const W = widened(d)!;
    expect(W.edges.size).toBeGreaterThan(30);
    expect(d.meta?.parking).toBe(true);
    const c = new City(d), e = d.edges.filter((q) => q.name === 'Temple Street' && W.edges.has(q.id)).sort((a, b) => b.length - a.length)[0];
    expect(e.width).toBeGreaterThan(7);
    expect(new Set(e.parking!.map((p) => p.side)).size).toBe(2);
    for (const q of d.edges) for (const p of q.parking ?? []) {
      expect(p.s0).toBeGreaterThanOrEqual(0);
      expect(p.s1).toBeLessThanOrEqual(q.length);
      expect(Math.abs(p.lat) + p.width / 2).toBeLessThanOrEqual(q.width / 2 + 0.01);
      expect((p.lat - p.drive) * p.side).toBeGreaterThan(2);
    }

    const p = e.parking![0], f = c.at(e.id, (p.s0 + p.s1) / 2);
    const m = new Composer(c, new Clearance(), [gen], 'medium').build(Math.floor(f.x / 256), Math.floor(f.z / 256), 0).meshes.get('markings:flat')!;
    let bays = 0, clash = 0;
    for (let i = 0; i < m.position.length / 3; i++) {
      const st = m.surf[i * 2];
      if (st !== STYLE.i && st !== STYLE.bayY) continue;
      const h = project(e.pts, e.cum, m.position[i * 3], m.position[i * 3 + 2]);
      if (h.dist > e.width / 2) continue;
      if (st === STYLE.bayY) bays++;
      else if (e.parking!.some((q) => h.lat * q.side > 0 && h.s > q.s0 && h.s < q.s1)) clash++;
    }
    expect(bays).toBeGreaterThan(20);
    expect(clash).toBe(0);

    const foot = await readFootData();
    const roads = createRoads(c, { baked: foot });
    expect(roads.parking().length).toBeGreaterThan(100);
    expect(roads.laneGraph.parkingOn(e.id)).toBe(e.parking);
    const at = roads.pointOnEdge(e.id, f.s, p.lat);
    expect(roads.surfaceKind(at.x, at.z, at.y)).toBe('road');
    if (foot) expect(foot.classAt(at.x, at.z)).toBe(1);
  });
});
