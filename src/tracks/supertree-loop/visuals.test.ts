import { describe, expect, it } from 'vitest';
import { trackOf } from '../../sim/track';
import { buildTrackside } from '../../world/trackside';
import { SCAN_ROAD, SCAN_ROAD_HEAD } from '../../world/trackside/scan';
import { buildEdges } from './edges';
import { calmShoreRail, patchRoad } from './floor';
import { chineseGarden } from './gardens';
import { cross, dot, Mesh3, sub, type V } from './mesh';
import { dressing, held, LOOKS } from './plan';
import { silverGarden } from './silver';
import { Site } from './site';
import def from './track';
import { climberTrellis } from './trellis';
import { buildNewLights, buildSigns, buildVerges } from './verges';

describe('supertree-loop visuals', () => {
  const t = trackOf(def)!;

  it('has a look for every style on the route', () => {
    for (const p of t.data.paths) for (const q of p.samples) expect(LOOKS[q.style], q.style).toBeDefined();
  });

  it('winds beams and blocks outward', () => {
    const g = new Mesh3(); g.bevel = true; g.split = 2;
    g.beam([0, 0, 0], [3, 1, 2], 0.3, 0.4); g.block([0, 0, 0], [2, 0, 1], 0.5, 0.6); g.tube([[0, 0, 0], [0, 2, 0]], 0.3, 6);
    const at = (a: number[], i: number): V => [a[i * 3], a[i * 3 + 1], a[i * 3 + 2]];
    for (let i = 0; i < g.idx.length; i += 3) {
      const [a, b, c] = [0, 1, 2].map((k) => at(g.pos, g.idx[i + k]));
      expect(dot(cross(sub(b, a), sub(c, a)), at(g.nrm, g.idx[i]))).toBeGreaterThan(0);
    }
  });

  it('replaces the kit hedges with planted walls off the driving surface', () => {
    const S = new Site(t, 1, () => 4, undefined, []);
    const a = t.pointAt(0, 1040, 0, 5), b = t.pointAt(0, 1040);
    S.lamp([a.x, a.y, a.z], [b.x, b.y, b.z], 0xffffff, 1.2, 16, true);
    const kit = buildTrackside(t, { theme: 'garden', quality: 'low', drawCrowd: false, groundHeight: () => 4, dressing: dressing(), fixtures: S.fixtures, dress: (c) => calmShoreRail(t, c) });
    expect(kit.stats.placed['barrier:hedge']).toBeUndefined();
    expect(kit.stats.placed['barrier:balustrade']).toBeGreaterThan(0);
    expect(kit.spectators.some((c) => c.kind === 'stand')).toBe(true);
    S.crowds.push(...kit.spectators);
    climberTrellis(S, 1012, 1078);
    chineseGarden(S);
    buildNewLights(S); buildSigns(S); silverGarden(S);
    expect(S.leaves.idx.length).toBeGreaterThan(0);
    expect(S.leaves.pos.every(Number.isFinite)).toBe(true);
    buildEdges(S);
    buildVerges(S);
    S.banks.build();
    expect(S.cards.length).toBeGreaterThan(0);
    for (const g of [...S.cards, ...S.banks.meshes]) expect(g.pos.every(Number.isFinite)).toBe(true);
    expect(S.plants.length).toBeGreaterThan(200);
    for (const g of S.chunks.values()) expect(g.pos.every(Number.isFinite)).toBe(true);
    for (const p of S.plants) expect(t.locate(p.position[0], p.position[1], p.position[2]).outside).toBeGreaterThan(0.3);
    kit.dispose();
  });

  it('carries the ground up to the raised paths outside the held stretches', () => {
    const S = new Site(t, 1, () => 4, undefined, []);
    const e = S.beside(0, 1040, 1, 1), far = S.beside(0, 1040, 1, 30), kept = S.beside(0, 1230, -1, 1);
    expect(Math.abs(S.land(e[0], e[2]) - e[1])).toBeLessThan(0.4);
    expect(S.land(far[0], far[2])).toBe(4);
    expect(S.land(kept[0], kept[2])).toBe(4);
    buildNewLights(S); buildSigns(S); silverGarden(S); buildVerges(S);
    for (const p of S.plants) {
      expect(p.scale ?? 1).toBeLessThan(1.4);
      expect(held(t.locateOn(0, p.position[0], 5, p.position[2]).s, -3)).toBe(false);
    }
  });

  it('seats the Silver Garden lawn flush and reports the drawn surface', () => {
    const S = new Site(t, 1, () => 4, undefined, []);
    S.banks.build();
    for (const side of [1, -1]) for (let s = 1480; s < 1570; s += 7) {
      const e = S.beside(0, s, side, 0.3), m = S.beside(0, s, side, 7);
      expect(Math.abs(S.banks.surface(e[0], e[2]) - (e[1] + 0.03))).toBeLessThan(0.04);
      expect(Math.abs(S.banks.surface(m[0], m[2]) - S.land(m[0], m[2]))).toBeLessThan(0.2);
    }
    const far = S.beside(0, 1500, 1, 40);
    expect(S.banks.surface(far[0], far[2])).toBe(-Infinity);
  });

  it('still finds its anchors in the kit road shader', () => {
    expect(patchRoad(t, `${SCAN_ROAD_HEAD}\n${SCAN_ROAD}`)).toContain('caZoneAt');
  });

  it('gives kit spectator lines footing on the banks', () => {
    const S = new Site(t, 1, () => 4, undefined, []);
    const kit = buildTrackside(t, { theme: 'garden', quality: 'low', drawCrowd: false, groundHeight: () => 4, dressing: dressing() });
    S.crowds.push(...kit.spectators);
    buildEdges(S); S.banks.clearCrowds(); buildVerges(S); S.banks.build();
    const f = S.banks.footing();
    expect(f).not.toBeNull();
    const a = f!.geometry.attributes.position.array;
    // Every triangle faces up, so the crowds service reads it as floor.
    for (let i = 0; i < a.length; i += 9) expect((a[i + 5] - a[i + 2]) * (a[i + 6] - a[i]) - (a[i + 3] - a[i]) * (a[i + 8] - a[i + 2])).toBeGreaterThanOrEqual(0);
    kit.dispose();
  });
});
