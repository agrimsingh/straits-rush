import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { landmarks } from '../../../core/registry';
import { loadWorld } from '../../../sim/world';
import { authoredMetas } from './api';
import { bakeable, geometryHash } from './bake/format';
import { MeshBuilder, lift, ringEdges } from './builder';
import { budgetFor, defineMeta, offsetRing, orientedBox, ringArea, ringRect, toLocal, toWorld, type Lod } from './meta';
import type { KitLandmarkModule } from './register';
import { buildLod } from './runtime';
import { validateMeta } from './validate';

const sample = defineMeta({
  id: 'unit-sample', name: 'Sample', district: 'cbd', tier: 'standard', origin: [100, 4, -50], rotationY: 0.5,
  bounds: { center: [0, 10, 0], radius: 30 }, height: 20, replaces: ['w1'], sources: [{ title: 'none' }],
  exclusion: [{ ring: ringRect(0, 0, 20, 10) }],
  colliders: [{ shape: 'box', x: 0, z: 0, w: 20, d: 10, y0: 0, y1: 20 }, { shape: 'cylinder', x: 0, z: 20, r: 2, y0: 0, y1: 5 }],
  surfaces: [{ id: 'ramp', ring: ringRect(30, 0, 10, 6), y: 0, slope: { from: [25, 0], to: [35, 0], y1: 2 }, material: 'concrete' }],
});
const W = (x: number, y: number, z: number) => { const [a, b, c] = toWorld(sample, [x, y, z]); return { x: a, y: b, z: c }; };

describe('landmark kit', () => {
  it('round-trips frames and measures rings', () => {
    const l = toLocal(sample, toWorld(sample, [3, 4, 5]));
    expect(l[0]).toBeCloseTo(3); expect(l[2]).toBeCloseTo(5);
    const r = ringRect(0, 0, 20, 10, 0.3);
    expect(ringArea(r)).toBeCloseTo(200);
    expect(ringArea(offsetRing(r, 1))).toBeCloseTo(22 * 12);
    expect(orientedBox(r).w).toBeCloseTo(20);
    for (const e of ringEdges(r)) {
      expect(e.mid[0] * e.n[0] + e.mid[1] * e.n[1]).toBeGreaterThan(0);
      expect(-Math.sin(e.heading)).toBeCloseTo(e.n[0]); expect(-Math.cos(e.heading)).toBeCloseTo(e.n[1]);
    }
  });
  it('answers collision queries', () => {
    const c = sample.collisions[0];
    expect(c.groundAt!(W(0, 21, 0), 1.5)!.y).toBeCloseTo(24);
    expect(c.groundAt!(W(30, 1.2, 0), 1.5)!.y).toBeCloseTo(5);
    const h = c.wallAt!(W(10.5, 0, 0), 1)!;
    expect(h.depth).toBeCloseTo(0.5);
    const o = W(10, 0, 0), o2 = W(11, 0, 0);
    expect(h.normal.x).toBeCloseTo(o2.x - o.x);
    expect(c.wallAt!(W(9, 0, 0), 1)!.depth).toBeCloseTo(2);
    expect(c.wallAt!(W(0, 20, 0), 1)).toBeNull();
    expect(c.wallAt!(W(0, 0, 22.5), 1)!.depth).toBeCloseTo(0.5);
  });
  it('emits outward-facing triangles consistent with normals', () => {
    const b = new MeshBuilder(0);
    const s = { color: 0x888888 };
    b.block(s, 0, 0, 0, 4, 4, 4, { bottom: true, bevel: 0 });
    b.block(s, 8, 0, 0, 4, 4, 4, { bevel: 0.3, rotY: 1 });
    b.cylinder(s, 16, 0, 0, 2, 4, 12, { bottom: true });
    b.cylinder(s, 24, 0, 0, 2, 4, 6, { flat: true });
    b.ellipsoid(s, [32, 2, 0], 2);
    b.tube(s, [[40, 0, 0], [40, 5, 0], [44, 8, 0]], 0.5, { caps: true });
    b.beam(s, [50, 0, 0], [55, 3, 1], 1, 1, true);
    b.loft(s, [lift(ringRect(60, 0, 4, 4), 0), lift(ringRect(60, 0, 2, 2), 3)], { capStart: true, capEnd: true });
    b.poly(s, [[0, 9, 0], [0, 9, 1], [1, 9, 1]]);
    b.save().translate(70, 0, 0).scale(-1, 1, 1).block(s, 0, 0, 0, 2, 2, 2).restore();
    const root = b.finish();
    expect(root.children.length).toBe(1);
    const g = (root.children[0] as THREE.Mesh).geometry;
    const P = g.attributes.position, N = g.attributes.normal, I = g.index!;
    const A = new THREE.Vector3(), B = new THREE.Vector3(), C = new THREE.Vector3(), n = new THREE.Vector3();
    let bad = 0;
    for (let i = 0; i < I.count; i += 3) {
      A.fromBufferAttribute(P, I.getX(i)); B.fromBufferAttribute(P, I.getX(i + 1)); C.fromBufferAttribute(P, I.getX(i + 2));
      B.sub(A); C.sub(A); B.cross(C);
      if (B.lengthSq() < 1e-8) continue;
      if (n.fromBufferAttribute(N, I.getX(i)).dot(B) <= 0) bad++;
    }
    expect(bad).toBe(0);
  });
});

describe('landmarks', () => {
  const mods = (landmarks(true) as KitLandmarkModule[]).filter((m) => m.meta);
  it('register with the world and have valid data', async () => {
    const w = await loadWorld();
    expect(w.services.get('landmarks')).toBeTruthy();
    for (const m of authoredMetas()) {
      expect(validateMeta(m)).toEqual([]);
      expect(mods.some((x) => x.id === m.id)).toBe(true);
    }
  });
  // Geometry generation for every landmark is slow; opt in with LM_TEST=all or LM_TEST=id1,id2.
  const only = process.env.LM_TEST;
  it.runIf(!!only)('stay within budget', async () => {
    for (const m of mods) {
      if (only !== 'all' && !only!.split(',').includes(m.id)) continue;
      const def = await m.load();
      const prints = (root: THREE.Object3D) => ['', ...Object.keys(root.userData.lmParts ?? {})].map((p) => `${p}:${geometryHash(bakeable(root, p))}`);
      let base: string[] = [];
      for (const l of [0, 1, 2] as Lod[]) {
        const { root, stats } = await buildLod(def, l);
        if (l === 0) base = prints(root);
        expect(stats.tris, `${m.id} LOD${l} tris`).toBeLessThanOrEqual(budgetFor(def)[l].tris);
        expect(stats.drawCalls, `${m.id} LOD${l} draws`).toBeLessThanOrEqual(budgetFor(def)[l].drawCalls);
      }
      for (const tier of ['high', 'ultra'] as const) {
        const { root, stats } = await buildLod(def, 0, 'high', tier), bud = budgetFor(def, tier)[0];
        expect(stats.tris, `${m.id} ${tier} LOD0 tris`).toBeLessThanOrEqual(bud.tris);
        expect(stats.drawCalls, `${m.id} ${tier} LOD0 draws`).toBeLessThanOrEqual(bud.drawCalls);
        expect(prints(root), `${m.id} ${tier}: base geometry changed; move tier geometry into b.detail()`).toEqual(base);
      }
    }
  }, 300000);
});
