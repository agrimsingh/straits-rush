import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { landmarkIndex } from '../_kit/api';
import { pointInRing, toWorld } from '../_kit/meta';
import { FORECOURT, STAYS, stayAnchor } from './layout';
import planting from './planting';
import { FRAME, HUB_Y } from './wheel';
import { loadDef } from '../_kit/register';
import { LandmarkInstance, moverWorld } from '../_kit/runtime';
import meta, { boardingCapsule, capsuleTransform, CAPSULE_COUNT, PERIOD_S } from './meta';

const env = (t: number, hidden?: Set<string>) => ({ t, night: 0, wet: 0, quality: 'high' as const, hidden });

describe('singapore-flyer', () => {
  it('moves capsules deterministically and upright', () => {
    const a = capsuleTransform(5, 0), q = capsuleTransform(5, 300);
    expect(capsuleTransform(5, 300)).toEqual(q);
    expect(q.quaternion).toEqual(a.quaternion);
    expect(capsuleTransform(5, PERIOD_S).position[0]).toBeCloseTo(a.position[0]);
    expect(capsuleTransform(0, PERIOD_S / 2).center[1]).toBeCloseTo(meta.origin[1] + 163);
    expect(meta.anchors!.some((x) => x.kind === 'ride')).toBe(true);
    for (const t of [0, 77, 500, 1799]) expect(capsuleTransform(boardingCapsule(t), t).center[1]).toBeLessThan(meta.origin[1] + 18);
  });

  it('keeps the promenade clear of the terminal', () => {
    const p = meta.paths!.find((x) => x.id === 'promenade-loop')!;
    for (let i = 1; i < p.points.length; i++) for (let f = 0; f <= 1; f += 0.1) {
      const a = p.points[i - 1], c = p.points[i], x = a[0] + (c[0] - a[0]) * f, z = a[2] + (c[2] - a[2]) * f;
      for (const [dx, dz] of [[0, 0], [5, 0], [-5, 0], [0, 5], [0, -5]]) {
        expect(pointInRing(x + dx, z + dz, meta.exclusion[0].ring)).toBe(false);
        expect(pointInRing(x + dx, z + dz, FORECOURT)).toBe(false);
        for (const s of meta.colliders) if (s.shape === 'cylinder') expect(Math.hypot(x - s.x, z - s.z)).toBeGreaterThan(s.r + 5);
      }
    }
  });

  it('keeps wheel colliders inside the rim and lets riders open them', () => {
    const col = meta.collisions[0];
    const at = (x: number, y: number, z = 0) => { const w = toWorld(FRAME, [x, y, z]); return { x: w[0], y: w[1], z: w[2] }; };
    for (let k = 0; k < 180; k++) {
      const a = (k / 180) * Math.PI * 2;
      expect(col.wallAt!(at(Math.cos(a) * 73, HUB_Y + Math.sin(a) * 73 - 1.2), 1)).toBeNull();
    }
    expect(col.wallAt!(at(30, HUB_Y + 20), 1)).not.toBeNull();
    landmarkIndex.setInteriorOpen('singapore-flyer', 'wheel', true);
    expect(col.wallAt!(at(30, HUB_Y + 20), 1)).toBeNull();
    landmarkIndex.setInteriorOpen('singapore-flyer', 'wheel', false);
  });

  it('anchors every stay on the terminal and plants clear of the wheel', () => {
    for (const [sx, sz] of STAYS) expect(stayAnchor(sx, sz)[1]).toBeGreaterThan(0);
    for (const p of planting.plants) if (Math.abs(p.position[0]) < 45 && /palm|frangipani/.test(p.species)) expect(Math.abs(p.position[2])).toBeGreaterThan(12);
  });

  it('places ground anchors clear of walls', () => {
    for (const a of meta.world.anchors) {
      if (a.kind !== 'crowd' && a.kind !== 'entrance') continue;
      expect(meta.collisions[0].wallAt!({ x: a.pos[0], y: a.pos[1], z: a.pos[2] }, 0.3), a.id).toBeNull();
    }
  });

  it('matches the mover to its matrices and hides capsules', async () => {
    const inst = new LandmarkInstance(await loadDef(meta));
    await inst.ensure(1); await inst.ensure(2);
    const m = moverWorld(inst, 'capsule', 420, 3)!;
    capsuleTransform(3, 420).matrix.forEach((v, k) => expect(m.elements[k]).toBeCloseTo(v, 4));

    const hidden = new Set(['capsule:3']);
    inst.show(1); inst.hidden = hidden; inst.tick(env(420));
    const caps = inst.levels[1]!.root.getObjectByName('capsules') as THREE.InstancedMesh;
    expect(caps.count).toBe(CAPSULE_COUNT);
    const im = new THREE.Matrix4();
    caps.getMatrixAt(3, im); expect(im.determinant()).toBe(0);
    caps.getMatrixAt(4, im); expect(im.determinant()).toBeCloseTo(1);

    inst.show(2);
    const far = (inst.levels[2]!.root.getObjectByName('far') as THREE.Mesh).geometry.attributes.position.array as Float32Array;
    inst.tick(env(420)); inst.hidden = new Set(); inst.tick(env(420));
    const shown = far.slice();
    inst.hidden = hidden; inst.tick(env(420));
    expect(far.some((v, i) => v !== shown[i])).toBe(true);
    inst.hidden = new Set(); inst.tick(env(420));
    expect(far.every((v, i) => v === shown[i])).toBe(true);
    inst.dispose();
  });
});
