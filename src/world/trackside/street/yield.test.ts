import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { compileTrack } from '../../../sim/track';
import { provingSpec } from '../../../sim/track/fixtures/proving';
import type { Ctx } from '../ctx';
import { buildTrackside } from '../index';
import { TEXELS, eligible, type Layout, type Row, type Run } from './layout';
import { SCAN_PROP, SCAN_ROAD, SCAN_ROAD_HEAD } from '../scan';
import { FINISH, FINISH_ID, encodeFinish, patchFinish } from './finish';
import { patchStreet } from './shader';
import { HIDE, cutRows, followCuts, keepBeside, type Cut } from './yield';

describe('street handoff', () => {
  let ctx!: Ctx;
  const kit = buildTrackside(compileTrack(provingSpec), { quality: 'low', dressing: { suppress: [{ from: 100, to: 160, layers: ['barriers', 'signs'] }] }, street: { before: (c) => { ctx = c; }, barriers: () => {} } });
  const pi = ctx.paths[0]!;
  const run = { groups: [{ n: 2, dir: 1, bus: 0, drop: 0 }], median: 0, laneW: 3 } as Run;
  const rows = Array.from({ length: 90 }, () => ({ run, left: 3, laneW: 3 }) as Row);
  const l: Layout = { rows, runs: [run], length: pi.p.length, covered: 90 };
  const box = new THREE.Box3(new THREE.Vector3(-1e5, -1e5, -1e5), new THREE.Vector3(1e5, 1e5, 1e5));
  const cut = (layers: string[]): Cut => ({ layers, box, hit: (_x, _y, _z, v, g) => g.attributes.aUv!.getY(v) > 40 });

  it('still finds its place in the kit road shader', () => {
    expect(patchFinish(`void main() {\n${SCAN_PROP}\nvec3 Vv = normalize(vViewPosition);`)).toContain('*= stForm');
    const src = patchStreet(SCAN_ROAD_HEAD + SCAN_ROAD);
    expect(src).toContain('uniform vec3 uStreetN');
    expect(src).toContain('if (stFull)');
    expect(patchFinish(`void main() {${SCAN_PROP}`)).toContain(`pid == ${FINISH_ID}`);
    const m4 = new Float32Array([0, 0, FINISH.block, 0]), e4 = new Float32Array(4);
    encodeFinish(m4, e4, 0);
    expect([m4[2], e4[1]]).toEqual([FINISH_ID, 2]);
  });

  it('leaves spans handed to another system alone', () => {
    const q = { ...ctx.frameAt(pi, 130), solid: true, kind: 'road' as const }, st = { ...pi.styles[q.index]!, surface: 'asphalt' as const };
    expect(eligible(q, st)).toBe(false);
    expect(eligible(q, { ...st, off: new Set() })).toBe(true);
  });

  it('withdraws planting beside an edge that a cut removes', () => {
    let shown = 0;
    const side = keepBeside([{ at: [0, 0, 0], show: () => { shown++; return () => { shown--; }; } }]);
    side.cut({ layers: ['decal'], box, hit: () => true });
    expect(shown).toBe(1);
    const undo = side.cut({ layers: ['solid'], box, hit: () => true });
    expect(shown).toBe(0);
    undo();
    expect(shown).toBe(1);
    side.clear();
    expect(shown).toBe(0);
  });

  it('hides shader paint under decal cuts and restores it', () => {
    expect(cutRows(ctx, l, cut(['solid'])).size).toBe(0);
    const data = new Float32Array(rows.length * TEXELS * 4);
    let undone = 0;
    const orig = () => () => { undone++; };
    const k = Object.assign(kit, { cut: orig });
    const stop = followCuts(k, ctx, l, data, () => {});
    const undo = (k.cut as (c: Cut) => () => void)(cut(['decal']));
    expect(data[(60 * TEXELS + 4) * 4 + 2]).toBe(HIDE.paint | HIDE.left | HIDE.right);
    expect(data[(20 * TEXELS + 4) * 4 + 2]).toBe(0);
    undo();
    expect(data[(60 * TEXELS + 4) * 4 + 2]).toBe(0);
    expect(undone).toBe(1);
    stop();
    expect(k.cut).toBe(orig);
    kit.dispose();
  });
});
