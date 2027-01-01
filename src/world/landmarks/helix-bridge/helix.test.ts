import type * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { buildLod, type LandmarkDef } from '../_kit/kit';
import build from './build';
import { CLEAR_H, CLEAR_HALF, headroom } from './corridor';
import { innerH } from './lattice';
import meta from './meta';
import { at, DECK, FORKS, JOIN, joinD, ORIGIN, PIERS, RAIL_E, railH, RAMPS, roadY, route, wayAt } from './layout';

const c = meta.collisions[0];
const W = (p: readonly number[]) => ({ x: p[0] + meta.origin[0], y: p[1] + meta.origin[1], z: p[2] + meta.origin[2] });

describe('helix-bridge gameplay', () => {
  it('runs from the south approach to the north approach', () => {
    for (const p of meta.world.paths) expect(p.points[0][2]).toBeGreaterThan(p.points[p.points.length - 1][2]);
    const pts = meta.world.paths[0].points, a = pts[0], z = pts[pts.length - 1];
    // Both ends meet the in-game Bayfront Bridge at its own height.
    expect(a[1]).toBeCloseTo(roadY(a[2]), 1);
    expect(z[1]).toBeCloseTo(JOIN.north[1], 1);
    expect(Math.max(...pts.map((p) => p[1]))).toBeCloseTo(DECK + ORIGIN[1], 1);
    expect(meta.world.paths[0].clearance).toBe(4);
    expect(RAIL_E).toBeLessThan(-3);
    expect(innerH(RAIL_E) - 0.14 - railH(0)).toBeGreaterThan(3);
    expect(innerH(3.3) - 0.14).toBeGreaterThan(4);
  });

  it('keeps grades drivable', () => {
    const st = route(4);
    for (let i = 1; i < st.length; i++) {
      const run = Math.hypot(st[i].x - st[i - 1].x, st[i].z - st[i - 1].z);
      expect(Math.abs(st[i].y - st[i - 1].y) / run).toBeLessThan(0.15);
    }
  });

  it('has continuous ground and a clear corridor', () => {
    const st = route(1);
    st.forEach((p, i) => {
      if (i === 0 || i === st.length - 1) return;
      const q = st[Math.min(i + 1, st.length - 1)], o = st[Math.max(i - 1, 0)];
      const l = Math.hypot(q.x - o.x, q.z - o.z), tx = (q.x - o.x) / l, tz = (q.z - o.z) / l;
      for (const e of [-2.6, 0, 2.6]) {
        const w = W([p.x - tz * e, p.y, p.z + tx * e]);
        const g = c.groundAt!(w, 0.6);
        expect(g, `ground at ${i} ${e}`).not.toBeNull();
        expect(Math.abs(g!.y - w.y), `step at ${i}`).toBeLessThan(0.35);
        expect(c.wallAt!({ ...w, y: g!.y }, 0.7), `wall at ${i} ${e}`).toBeNull();
      }
    });
  });

  it('keeps the inner walls outside the corridor and opens the pods', () => {
    expect(c.wallAt!(W(at(0, 3.4)), 0.5)).not.toBeNull();
    expect(c.wallAt!(W(at(0, -3.4)), 0.5)).not.toBeNull();
    for (const s of PIERS) for (let e = 0; e <= 11; e++) {
      expect(c.wallAt!(W(at(s, e)), 0.8)).toBeNull();
      expect(c.groundAt!(W(at(s, e)), 0.5)).not.toBeNull();
    }
    // Barriers hold along both ramps.
    for (const [i, r] of RAMPS.entries()) {
      const p = wayAt(r, (FORKS[i].inn.d + joinD(r)) / 2);
      for (const sign of [1, -1]) {
        let hit = false;
        for (let e = 3; e < 7; e += 0.25) hit ||= !!c.wallAt!(W([p.x - p.tz * e * sign, p.y, p.z + p.tx * e * sign]), 0.3);
        expect(hit).toBe(true);
      }
    }
    expect(meta.colliders.length).toBeLessThanOrEqual(70);
  });

  it.each([[0, 'medium'], [1, 'medium'], [0, 'ultra']] as const)('keeps built geometry out of the corridor (LOD%i %s)', async (lod, tier) => {
    const { root } = await buildLod({ ...meta, ...build } as LandmarkDef, lod, 'high', tier);
    const meshes: { pos: ArrayLike<number>; idx: ArrayLike<number> }[] = [];
    root.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh && m.name !== 'glare') meshes.push({ pos: m.geometry.attributes.position.array, idx: m.geometry.index!.array });
    });
    // Start above the grind rail, which runs beside the east balustrade.
    const bands = headroom(meshes, 0.9).slice(0, CLEAR_HALF * 2);
    bands.forEach((b, i) => expect(b.h, `headroom ${i / 2} m off axis at route metre ${b.i}`).toBeGreaterThanOrEqual(CLEAR_H));
  }, 30000);
});
