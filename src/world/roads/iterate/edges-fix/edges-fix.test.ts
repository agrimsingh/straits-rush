import { describe, expect, it } from 'vitest';
import { trackOf } from '../../../../sim/track';
import def from '../../../../tracks/chinatown-sprint/track';
import type { Trackside } from '../../../trackside/types';
import { CUTS } from '../cecil-bake/layout';
import { merge, type Frame, type Pack } from '../cecil-bake/pack';
import { EDGE } from '../cross-fit/plan';
import { cecilEdges, openEntry, type CecilHost } from './cecil';
import { VARIANTS, guarded, variantOf } from './plan';
import { railing, type V } from './railing';

const t = trackOf(def)!;
const corners = t.data.corners ?? [];
const edge = (s: number, side: number, out: Frame = { x: 0, y: 0, z: 0, ax: 0, az: 0, ox: 0, oz: 0 }) => {
  const q = t.frameAt(0, s), d = side > 0 ? q.L : -q.R;
  return Object.assign(out, { x: q.x + q.fz * d, y: t.pointAt(0, s, d).y, z: q.z - q.fx * d, ax: q.fx, az: q.fz, ox: q.fz * side, oz: -q.fx * side });
};
const covered = (runs: [number, number][], s: number) => runs.some(([a, b]) => s >= a && s <= b);

describe('edges-fix boundary', () => {
  it('reads its switch', () => {
    expect(variantOf('0')).toBeNull();
    expect(variantOf(null)).toBe(VARIANTS[0]);
    expect(variantOf('rails')).toBe('rails');
    expect(openEntry(new URLSearchParams(''))).toBe(true);
    expect(openEntry(new URLSearchParams('it.duskverges=0'))).toBe(false);
  });

  it('guards spectators and corners and joins short gaps', () => {
    const fans = [{ s: 50, side: 1, e: 2 }, { s: 70, side: 1, e: 3 }, { s: 150, side: 1, e: 12 }, { s: 160, side: -1, e: 2 }];
    expect(guarded(0, 300, 1, [{ path: 0, s0: 200, s1: 240, dir: 1 }], fans, [])).toEqual([[46, 74], [200, 240]]);
    expect(guarded(0, 300, -1, [], [], [])).toEqual([]);
  });

  it('covers the rejected views and every apex inside the spans', () => {
    for (const side of [1, -1] as const) expect(covered(guarded(EDGE[0], EDGE[1], side, corners, []), 160)).toBe(true);
    for (const [a, b, side] of CUTS) for (const c of corners) {
      if (c.path === 0 && c.apex > a && c.apex < b) expect(covered(guarded(a, b, side as 1 | -1, corners, []), c.apex), c.id).toBe(true);
    }
  });

  it('winds faces outward', () => {
    for (const look of VARIANTS) {
      let n = 0;
      railing({ quad(_, p, nr) {
        const u = p[1].map((v, i) => v - p[0][i]!) as V, w = p[2].map((v, i) => v - p[0][i]!) as V;
        const f = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
        expect(f[0]! * nr[0][0] + f[1]! * nr[0][1] + f[2]! * nr[0][2]).toBeGreaterThan(0);
        n++;
      } }, [[0, 0, 0], [6, 0, 1]], look, { foot: 0.25, road: [0, 0, -1] });
      expect(n).toBeGreaterThan(20);
    }
  });

  it('stays on the edge along Cecil Street', () => {
    const pack: Pack = { mats: [], models: new Map() };
    const placed: CecilHost['placed'] = [];
    const ts = { group: { getObjectByName: () => undefined }, spectators: [] } as unknown as Trackside;
    expect(cecilEdges({ t, ts, pack, placed, spots: [], cut: true, entry: true, edge }, 'bars')).toBeGreaterThan(400);
    for (const p of placed) {
      const P = merge(pack, [p])!.attributes.position!;
      for (let i = 0; i < P.count; i += 7) {
        expect(Math.hypot(P.getX(i) - p.frame.x, P.getZ(i) - p.frame.z)).toBeLessThan(8);
        if (p.s !== 1610) expect(Math.abs(t.locateOn(0, P.getX(i), 4, P.getZ(i)).outside)).toBeLessThan(0.6);
      }
    }
  });
});
