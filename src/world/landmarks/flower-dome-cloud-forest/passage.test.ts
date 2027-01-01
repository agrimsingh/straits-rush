import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { pointInRing } from '../_kit/meta';
import { landmarkIndex } from '../_kit/api';
import { buildLod } from '../_kit/runtime';
import build from './build';
import { geoDomes } from './conservatories-geo-shape';
import { GEO_FEET_N, GEO_FEET_S, GEO_ON } from './conservatories-geo-site';
import { cmForce } from './conservatories-mat';
import { surfaceAt } from '../_kit/material';
import meta from './meta';
import planting from './planting';
import { BRANCH_LIVE, CF, FD, LANE_CLEAR, LANE_HALF, ORIGIN, PASSAGE, TRACK, TRACK_KEEP, Polyline, W, floorY, mountainAt } from './shape';

describe('flower-dome-cloud-forest', () => {
  const col = meta.collisions[0], [ox, oy, oz] = ORIGIN;

  it('keeps the drive-through passage free of colliders', () => {
    for (const [x, z] of PASSAGE.slice(0, PASSAGE.length, 1)) expect(col.wallAt!({ x: x + ox, y: oy + 0.5, z: z + oz }, LANE_HALF)).toBeNull();
  });

  it.runIf(GEO_ON)('puts arch-foot colliders under the refitted Cloud Forest arches', () => {
    const D = geoDomes().cf, r1 = (v: number) => Math.round(v * 10) / 10, N: number[][] = [], S: number[][] = [];
    for (const a of D.arches) {
      const runs = D.clearRuns(a), first = runs[0]?.[0], end = runs[runs.length - 1], last = end?.[end.length - 1];
      if (last === a.pts[a.pts.length - 1]) {
        const p = D.on(a.c, last.s - 1, 0);
        if (TRACK.locate(p[0], p[2]).d > TRACK_KEEP && PASSAGE.locate(p[0], p[2]).d > 7) N.push([r1(p[0]), r1(p[2])]);
      }
      if (first === a.pts[0]) { const p = D.on(a.c, first.s, 0); S.push([r1(p[0]), r1(p[2])]); }
    }
    expect({ N, S }).toEqual({ N: GEO_FEET_N, S: GEO_FEET_S });
  });

  it('keeps colliders off the main road', () => {
    for (const [x, z] of TRACK.slice(0, TRACK.length, 4)) expect(col.wallAt!({ x: x + ox, y: oy + 0.1, z: z + oz }, 10.5)).toBeNull();
  });

  it('keeps every published path walkable', () => {
    for (const p of landmarkIndex.get(meta.id)!.paths) {
      const L = new Polyline(p.points.map(([x, , z]) => [x, z] as [number, number]));
      for (const [x, z] of L.slice(0, L.length, 2)) expect(col.wallAt!({ x, y: oy + 0.5, z }, Math.min(p.width / 2, 5))).toBeNull();
    }
  });

  it('turns gently enough to race', () => {
    for (let s = 10; s < PASSAGE.length - 10; s += 5) {
      const a = PASSAGE.dir(s - 5), b = PASSAGE.dir(s + 5);
      expect(10 / Math.max(1e-6, Math.acos(Math.min(1, a[0] * b[0] + a[1] * b[1])))).toBeGreaterThan(25);
    }
  });

  it('keeps planting out of both corridors', () => {
    expect(planting.plants.length).toBeGreaterThan(100);
    for (const { position: [x, , z] } of planting.plants) {
      expect(PASSAGE.locate(x, z).d).toBeGreaterThan(7);
      expect(TRACK.locate(x, z).d).toBeGreaterThan(12);
    }
  });

  it('keeps near geometry out of both corridors', async () => {
    cmForce.build = true;
    const { root } = await buildLod({ ...meta, ...build }, 0);
    cmForce.build = false;
    expect(root.getObjectByName('contents:flower-dome')).toBeTruthy();
    root.updateMatrixWorld(true);
    const v = new THREE.Vector3();
    let lane = 0, road = 0, screen = 0;
    root.traverse((o) => {
      const g = (o as THREE.Mesh).geometry;
      if (!g) return;
      const P = g.attributes.position, I = g.attributes.lmInfo;
      for (let i = 0; i < P.count; i++) {
        // The night layer screens the unused passage and steps aside when the camera nears it.
        const night = !BRANCH_LIVE && ((o.name === 'lm-fdcf-leaf' && (surfaceAt(I.getX(i)).spec.params?.[3] ?? 0) >= 6) || (o.name === 'lm-fdcf-glass' && surfaceAt(I.getX(i)).spec.params?.[2] === 2));
        if (night) screen++;
        v.fromBufferAttribute(P, i).applyMatrix4(o.matrixWorld);
        if (v.y < 0.3 || v.y > LANE_CLEAR + 0.6) continue;
        if (v.x > 40) {
          const { d, s } = PASSAGE.locate(v.x, v.z), h = v.y - floorY(s);
          if (!night && d < LANE_HALF && h > 0.25 && h < LANE_CLEAR) lane++;
        }
        if (v.y < 6 && TRACK.locate(v.x, v.z).d < 10.5) road++;
      }
    });
    expect({ lane, road }).toEqual({ lane: 0, road: 0 });
    if (!BRANCH_LIVE) expect(screen).toBeGreaterThan(100);
  }, 60000);

  it('keeps interior foliage out of the shadow passes', async () => {
    for (const tier of ['medium', 'high'] as const) {
      const { root } = await buildLod({ ...meta, ...build }, 0, tier, tier);
      for (const name of ['contents:flower-dome', 'foliage']) {
        const g = root.getObjectByName(name)!;
        let meshes = 0;
        g.traverse((o) => {
          if (!(o as THREE.Mesh).isMesh) return;
          meshes++;
          expect(o.castShadow).toBe(false);
          expect(o.userData.lmNoShadow).toBe(true);
        });
        expect(meshes).toBeGreaterThan(0);
      }
    }
  }, 60000);

  it('fits the mountain between the passage and the shell', () => {
    for (let i = 0; i < 64; i++) {
      const [x, , z] = mountainAt((i / 64) * Math.PI * 2, 0.02);
      expect(pointInRing(x, z, CF.ring)).toBe(true);
      expect(PASSAGE.locate(x, z).d).toBeGreaterThan(7.5);
    }
    expect(FD.heightAt(...W(1298, -185))).toBeGreaterThan(28);
  });
});
