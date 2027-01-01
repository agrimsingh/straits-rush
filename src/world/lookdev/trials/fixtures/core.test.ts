import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import type { WorldContext } from '../../../../core/world-types';
import { fieldGrade } from '../../../../render/lighting/step/night-field/api';
import { LOOKS, lookAt } from '../../../../render/post/look';
import { trackOf } from '../../../../sim/track';
import def from '../../../../tracks/marina-night/track';
import { Circuit } from './circuit';
import { SYSTEM } from './gate';
import { Grade } from './grade';
import { markRoad } from './hooks';
import { buildRig, roadMaterial } from './light';
import { Run } from './plan';
import { debugOf, fixturesRun, gap, joins, ownerOf, pieces, runsFor, spanWeight } from './registry';
import { KartShade, fillSeams, seamGain, streetMarkings } from './road';
import { Grade as Neighbour } from '../fixtures2/grade';
import { streetTexture } from '../fixtures2/street';

const qctx = (q = '') => ({ params: { raw: new URLSearchParams(q), without: new Set() } }) as unknown as WorldContext;

describe('fixtures core', () => {
  it('registers runs beside the built-in one', () => {
    const sys = fixturesRun({ id: 'fixtures-home', s0: 4350, s1: 300 })();
    expect(sys.id).toBe('lookdev-trial-fixtures-home');
    const all = runsFor('marina-night', qctx());
    expect(ownerOf(all[0])).toBe(SYSTEM); expect(debugOf(all[0])).toBe('__fixtures');
    const home = all[all.length - 1];
    expect(ownerOf(home)).toBe('lookdev-trial-fixtures-home'); expect(debugOf(home)).toBe('__fixtures_home');
    expect(runsFor('marina-night', qctx('fixtures-home=0')).some((r) => r.id === home.id)).toBe(false);
    expect(runsFor('marina-night', qctx('fixtures=fixtures-home')).map((r) => r.id)).toEqual([home.id]);
    sys.dispose?.({} as WorldContext);
    expect(runsFor('marina-night').some((r) => r.id === home.id)).toBe(false);
  });

  it('hands over across the start line without a dip', () => {
    const lap = 4555, ps = [...pieces({ s0: 4350, s1: 300 }, lap), ...pieces({ s0: 300, s1: 782 }, lap)];
    expect(ps.slice(0, 2)).toEqual([{ s0: 4350, s1: 4555 }, { s0: 0, s1: 300 }]);
    expect(pieces({ s0: 4350, s1: 4855 }, lap)).toEqual(ps.slice(0, 2));
    for (const s of [4400, 4554, 0, 1, 299, 300, 301]) expect(Math.max(...ps.map((p) => spanWeight(p, s, 0, lap)))).toBe(1);
    expect(spanWeight({ s0: 0, s1: 300 }, lap - 35, 0, lap)).toBeCloseTo(0.5);
    expect(gap({ s0: 100, s1: 200 }, lap - 50, lap)).toBe(150);
    expect(joins(ps[1], ps, lap)).toEqual([true, true]);
    expect(joins(ps[0], ps, lap)).toEqual([false, true]);
  });

  it('builds both pieces of a wrapping run', () => {
    const t = trackOf(def)!, lap = t.data.paths[0].length;
    for (const p of pieces({ s0: lap - 150, s1: 150 }, lap)) {
      const R = new Run(t, p.s0, p.s1, { surface: (_x, _z, y) => ({ y, kind: 'paved' }), building: () => false, tree: () => false, water: () => false });
      expect(new Circuit(R, { board: [[0, 0, 1, 1]] }, false).road.b.tris).toBeGreaterThan(0);
    }
  });

  it('patches markings and soft shadows into the road shader', () => {
    const rig = buildRig([{ p: [0, 10, 0], c: [1, 1, 1], k: 100, range: 20 }], () => [0, 0, 0, 0], 12), tex = new THREE.Texture();
    const m = markRoad(roadMaterial(rig, tex, tex), streetMarkings(streetTexture(null, 0, 10), { body: 'white = ln(d, 0.06, fx);', after: 'PAINT(0.0, vec3(1.0))' }));
    new KartShade().apply(m);
    expect(m.fragmentShader).toContain('float street = 0.0;');
    expect(m.fragmentShader).toContain('dif *= ksh;');
    expect(m.fragmentShader).not.toContain('* kartVis(P, L, dist)');
    expect(m.fragmentShader).toContain('if (false) {');
    expect(m.uniforms.uBins).toBeDefined();
  });

  it('leaves the untouched look to a neighbouring stretch that grades on its own', () => {
    const was = { ...LOOKS.night }, o = { autoExposure: true, exposureBias: 0, contrast: 1.2, bloomIntensity: 1 };
    const post = { getOptions: () => ({ ...o }), setOptions: (n: object) => Object.assign(o, n) };
    const g = new Grade(post), other = new Neighbour(post), to = { ev: -0.9, contrast: 1.08, bloom: 0.8 };
    fieldGrade.weight = 1; fieldGrade.circuit = true;
    for (const [a, b] of [[1, 0], [1, 0.5], [1, 1], [0.5, 1], [0, 1], [0, 0]]) {
      fieldGrade.weight = 1;
      g.yield(); other.yield();
      other.apply(b, -0.9, 1.08); g.apply(a, to);
      if (a || b) { const seen = lookAt(-0.5); expect(seen.lo).toBeCloseTo(-0.9); expect(seen.hi).toBeCloseTo(-0.9); }
    }
    fieldGrade.weight = 0; fieldGrade.circuit = false;
    expect(LOOKS.night).toEqual(was);
    expect(o).toEqual({ autoExposure: true, exposureBias: 0, contrast: 1.2, bloomIntensity: 1 });
  });

  it('eases road light onto the shared level at a seam', () => {
    const t = trackOf(def)!;
    const R = new Run(t, 400, 782, { surface: (_x, _z, y) => ({ y, kind: 'paved' }), building: () => false, tree: () => false, water: () => false });
    const sc = new Circuit(R, { board: [[0, 0, 1, 1]] }, false);
    const g = seamGain(R, sc.lights, [false, true], 2.4);
    expect(g[0]).toBe(1);
    expect(g[g.length - 1]).not.toBe(1);
    const before = sc.lights.length; fillSeams(sc, [false, true], 2.4);
    expect(sc.lights.length).toBe(before + 1);
  });
});
