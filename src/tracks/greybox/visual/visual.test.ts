import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { buildGreybox } from '../layout';
import type { GreyboxLayout } from '../layout/types';
import { fixtureLayout } from './fixture-layout';
import { buildGreyboxVisual } from './index';
import { buildOccupancy, Track } from './track';

const cases: [string, GreyboxLayout][] = [['fixture', fixtureLayout()], ['greybox', buildGreybox().layout]];

describe.each(cases)('greybox visual (%s)', (_n, layout) => {
  const v = buildGreyboxVisual(layout);
  const meshes: THREE.Mesh[] = [];
  v.root.traverse((o) => { if ((o as THREE.Mesh).isMesh) meshes.push(o as THREE.Mesh); });

  it('stays inside the draw-call budget and has finite vertices', () => {
    expect(meshes.filter((m) => m.castShadow).length + meshes.length).toBeLessThan(150);
    let bad = 0;
    for (const m of meshes) for (const x of m.geometry.attributes.position.array) if (!Number.isFinite(x)) bad++;
    expect(bad).toBe(0);
  });

  it('puts road vertices on the collision samples', () => {
    const main = layout.ribbons[0].samples;
    const k = main.findIndex((s, i) => s.solid && s.surface !== 'water' && (main[i + 1]?.solid ?? false));
    if (k < 0) return;
    const s = main[k];
    const want = new THREE.Vector3(s.pos.x + s.left.x * s.halfWidth, s.pos.y + s.left.y * s.halfWidth, s.pos.z + s.left.z * s.halfWidth);
    const pos = meshes.find((m) => m.name === 'road')!.geometry.attributes.position;
    let best = Infinity;
    for (let i = 0; i < pos.count; i++) best = Math.min(best, want.distanceTo(new THREE.Vector3().fromBufferAttribute(pos, i)));
    expect(best).toBeLessThan(0.01);
  });

  it('keeps instanced props off every ribbon', () => {
    const occ = buildOccupancy(layout, layout.ribbons.map((r, i) => new Track(r, i)));
    let n = 0, hits = 0;
    for (const m of meshes) for (const [x, y, z, r] of (m.userData.footprints ?? []) as number[][]) {
      n++;
      if (occ.blocked(x, z, r, y, y + 6, 5)) hits++;
    }
    expect(n).toBeGreaterThan(0);
    expect(hits).toBe(0);
    v.update(1 / 60, new THREE.PerspectiveCamera(), new THREE.Vector3());
  });
});
