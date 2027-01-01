import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { createEnv } from '../../../core/env';
import { QUALITY_PRESETS } from '../../../core/quality';
import { Assets } from '../../../world/engine/assets';
import { gripPoint, rigPose } from '../../core/ik';
import { FIT } from '../../core/fit';
import { createVehicle, racerModels } from '../../core/vehicle';
import { motionSignals } from '../../rig';
import { generate, TRI_BUDGET } from './gen';
import { BONES, REQUIRED } from './gen/mesh';
import { decodePack, encodePack, quantize, specHash } from './pack';

describe('human racer', () => {
  it('stays within budget and fit', () => {
    const g = generate({ id: 'test', sponsor: 'TEST', build: { girth: 1.1 }, suit: { harness: 'cross' }, helmet: { spoiler: 'split', ridge: true } });
    g.lods.forEach((m, l) => {
      expect(m.idx.length / 3).toBeLessThanOrEqual(TRI_BUDGET[l]);
      expect(m.idx.length / 3).toBeGreaterThan(TRI_BUDGET[l] * 0.6);
      for (const v of m.pos) if (!Number.isFinite(v)) throw new Error('nan');
      for (const v of m.nor) if (!Number.isFinite(v)) throw new Error('nan normal');
      for (let i = 0; i < m.sw.length; i += 4) {
        if (m.sw[i] + m.sw[i + 1] + m.sw[i + 2] + m.sw[i + 3] !== 255) throw new Error('weights');
        for (let k = 0; k < 4; k++) if (m.si[i + k] >= BONES.length) throw new Error('bone');
      }
    });
    const p = g.lods[0].pos, box = new THREE.Box3();
    for (let i = 0; i < p.length; i += 3) box.expandByPoint(new THREE.Vector3(p[i], p[i + 1], p[i + 2]));
    expect(box.max.y).toBeLessThan(1.4);
    expect(box.max.x).toBeLessThan(0.42); expect(box.min.z).toBeGreaterThan(-0.8); expect(box.min.y).toBeGreaterThan(0.15);
    expect(g.bones.map((b) => b.name)).toEqual(BONES.slice(20, REQUIRED));
  });

  it('round-trips packs', () => {
    const g = generate({ id: 'test2' });
    const bytes = encodePack(specHash({ id: 'test2' }), g.bones, g.boneOpts, g.lods.map(quantize), [new Uint8Array([1, 2, 3])]);
    const d = decodePack(bytes.buffer as ArrayBuffer)!;
    expect(d.lods[1].idx.length).toBe(g.lods[1].idx.length);
    expect([...d.images[0]]).toEqual([1, 2, 3]);
  });

  it('builds every registered human with one draw', async () => {
    const env = { renderer: null, assets: new Assets(), quality: QUALITY_PRESETS.medium, env: createEnv(), studio: true };
    for (const m of racerModels.values()) {
      if (!('human' in m)) continue;
      const v = await createVehicle(env, { racerId: m.id, kartId: 'proxy' });
      v.trigger('select');
      for (let i = 0; i < 30; i++) v.step(1 / 30);
      if (m.id === 'nadia') { expect(motionSignals(v.racer!.rig)!.gesture).toBe('visorTap'); expect(motionSignals(v.racer!.rig)!.handR).toBeGreaterThan(0.9); }
      // The reclined body still reaches the wheel.
      v.trigger('none'); v.drive.input.speed = 20; v.drive.input.boosting = true; v.drive.input.steer = 1; v.trigger('boost');
      for (let i = 0; i < 15; i++) v.step(1 / 30);
      for (const [n, k] of [['L', -1], ['R', 1]] as const) {
        const rig = v.racer!.rig, p = new THREE.Vector3(), q = new THREE.Quaternion();
        rigPose(rig, rig.bones[`hand${n}`], p, q);
        const off = new THREE.Vector3(...FIT[`grip${n}`]).sub(rig.bind[`hand${n}`]).applyQuaternion(q).add(p);
        expect(off.distanceTo(gripPoint(k, v.state.wheelTurn, new THREE.Vector3())), `${m.id} ${n}`).toBeLessThan(0.012);
      }
      let draws = 0;
      v.racer!.object.traverse((o) => { if ((o as THREE.Mesh).isMesh) draws++; });
      expect(draws).toBe(1);
      v.setLod(2); v.step(1 / 30);
      v.dispose();
    }
  });
});
