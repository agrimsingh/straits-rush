import { existsSync, readFileSync } from 'node:fs';
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { createEnv } from '../../../core/env';
import { QUALITY_PRESETS } from '../../../core/quality';
import type { AssetLoader } from '../../../core/world-types';
import { FIT, SKELETON } from '../../core/fit';
import { gripPoint, rigPose } from '../../core/ik';
import { createVehicle, racerModels } from '../../core/vehicle';
import { decodeLod, parseDriver } from './format';
import type { HeroDriverModel } from './index';

const read = (p: string) => { const b = readFileSync(`public/__cursor/assets/${p}`); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer; };
const assets = { binary: async (p: string) => read(p), tryLoad: (p: Promise<unknown>) => p.catch(() => null) } as unknown as AssetLoader;

describe('hero driver', () => {
  it('rejects foreign files', () => expect(parseDriver(new ArrayBuffer(16))).toBeNull());

  for (const m of racerModels.values()) {
    if (!('hero' in m)) continue;
    const path = (m as HeroDriverModel).hero.asset;
    it.skipIf(!existsSync(`public/__cursor/assets/${path}`))(`${m.id} fits budget, cockpit and wheel`, async () => {
      const f = parseDriver(read(path))!;
      const geos = await Promise.all(f.header.lods.map((_, i) => decodeLod(f, i)));
      [75000, 30000, 5000, 1200].forEach((max, i) => expect(geos[i].index!.count / 3).toBeLessThanOrEqual(max));
      const g = geos[0];
      expect((g.attributes.skinIndex.array as Uint8Array).reduce((a, c) => Math.max(a, c), 0)).toBeLessThan(SKELETON.length + f.header.bones.length);
      const box = new THREE.Box3().setFromBufferAttribute(g.attributes.position as THREE.BufferAttribute);
      expect(box.max.y).toBeLessThan(FIT.maxRacerY);
      expect(box.max.x).toBeLessThan(FIT.clearance.upper.max[0]);
      expect(box.min.z).toBeGreaterThan(FIT.clearance.footwell.min[2]);
      expect(box.min.y).toBeGreaterThan(0.15);

      const env = { renderer: null, assets, quality: QUALITY_PRESETS.medium, env: createEnv(), studio: true };
      const v = await createVehicle(env, { racerId: m.id, kartId: 'proxy' });
      expect(v.racer!.object.getObjectByName(`herodriver-${m.id}`)).toBeTruthy();
      v.drive.input.speed = 20; v.drive.input.boosting = true; v.drive.input.steer = 1; v.trigger('boost');
      for (let i = 0; i < 15; i++) v.step(1 / 30);
      for (const [n, k] of [['L', -1], ['R', 1]] as const) {
        const rig = v.racer!.rig, p = new THREE.Vector3(), q = new THREE.Quaternion();
        rigPose(rig, rig.bones[`hand${n}`], p, q);
        const off = new THREE.Vector3(...FIT[`grip${n}`]).sub(rig.bind[`hand${n}`]).applyQuaternion(q).add(p);
        expect(off.distanceTo(gripPoint(k, v.state.wheelTurn, new THREE.Vector3()))).toBeLessThan(0.012);
      }
      v.dispose();
    });
  }
});
