import { existsSync, readFileSync } from 'node:fs';
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { racerInfo } from '../../core/catalog';
import { Drive } from '../../core/drive';
import { FIT, SKELETON } from '../../core/fit';
import { bindSkin, createRig } from '../../core/rig';
import type { VehicleEnv } from '../../core/types';
import { createCreatureMotion } from '../../racers/_creature/motion';
import { decodeLods, parseCreature } from '../../racers/_creature/format';
import { configureBone, createAnimator, motionSignals, type BoneOptions } from '../../rig';
import { MIKA_ASSETS, mikaAsset } from './racer';

const file = (a: string) => `public/__cursor/assets/${a}`;
const read = (a: string) => { const b = readFileSync(file(a)); return parseCreature(b.buffer.slice(b.byteOffset, b.byteOffset + b.length) as ArrayBuffer); };
const env = (level: number, studio = false) => ({ quality: { level }, studio }) as unknown as VehicleEnv;

describe('hero mika', () => {
  it('gives the dense build only to the followed racer on high tiers', () => {
    expect(mikaAsset(env(3), { hero: true })).toBe(MIKA_ASSETS.ultra);
    expect(mikaAsset(env(3, true), {})).toBe(MIKA_ASSETS.ultra);
    expect(mikaAsset(env(1), { hero: true })).toBe(MIKA_ASSETS.medium);
    expect(mikaAsset(env(3), { hero: false })).toBe(MIKA_ASSETS.medium);
    expect(mikaAsset(env(3), { hero: true, minLod: 1 })).toBe(MIKA_ASSETS.medium);
  });

  for (const [asset, top, res] of [[MIKA_ASSETS.medium, 24000, 1024], [MIKA_ASSETS.ultra, 50000, 2048]] as const) {
    it.skipIf(!existsSync(file(asset)))(`${asset} fits its budget`, () => {
      const h = read(asset).header;
      expect(h.boneCount).toBe(SKELETON.length + h.bones.length);
      expect(h.res).toBe(res);
      [top, 5000, 1200].forEach((max, i) => expect(h.lods[i].indices / 3).toBeLessThanOrEqual(max));
    });
  }

  it.skipIf(!existsSync(file(MIKA_ASSETS.medium)))('keeps the moving tail inside the tail channel', async () => {
    const f = read(MIKA_ASSETS.medium), [g] = await decodeLods(f);
    const rig = createRig(f.header.bones, f.header.overrides);
    for (const [n, o] of Object.entries(f.header.rig)) configureBone(rig, n, o as BoneOptions);
    const root = new THREE.Group(); root.add(rig.root);
    const mesh = bindSkin(g, new THREE.MeshBasicMaterial(), rig); root.add(mesh);
    const style = { energy: 1.0, tempo: 1.0, headTurn: 0.8 };
    const anim = createAnimator({ object: root, rig, style, setLod() {} }, racerInfo('mika')!);
    const post = createCreatureMotion(rig, style, { tailSway: 0.05, tailLift: 0.06 }, f.header.rig);
    const P = g.attributes.position, idx: number[] = [];
    for (let i = 0; i < P.count; i += 2) if (P.getZ(i) > 0.6 && P.getY(i) < 0.7) idx.push(i);
    expect(idx.length).toBeGreaterThan(100);
    const d = new Drive(3), p = new THREE.Vector3();
    let low = 9, high = 0, wide = 0;
    Object.assign(d.input, { speed: 30, steer: 1, yawRate: 1, drifting: true, driftDir: 1, driftLevel: 3 });
    for (let i = 0; i < 240; i++) {
      if (i === 40) { d.input.steer = -1; d.trigger('win', 5); }
      if (i === 120) d.land(16);
      if (i === 160) { d.trigger('none'); d.trigger('hit'); }
      d.step(1 / 60); anim.update(1 / 60, d.s); post(1 / 60, d.s, motionSignals(rig)!);
      if (i % 15) continue;
      root.updateMatrixWorld(true);
      for (const k of idx) {
        mesh.getVertexPosition(k, p);
        if (p.z < 0.95) low = Math.min(low, p.y);
        high = Math.max(high, p.y); wide = Math.max(wide, Math.abs(p.x));
      }
    }
    // Decks top out at the channel floor; allow a little contact.
    expect(low).toBeGreaterThan(FIT.tailChannel.floorY - 0.03);
    expect(high).toBeLessThan(FIT.tailChannel.hoopY);
    expect(wide).toBeLessThan(FIT.tailChannel.halfWidth);
  });
});
