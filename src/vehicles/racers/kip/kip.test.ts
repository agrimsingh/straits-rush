import { existsSync, readFileSync } from 'node:fs';
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { racerInfo } from '../../core/catalog';
import { Drive } from '../../core/drive';
import { FIT } from '../../core/fit';
import { bindSkin, createRig } from '../../core/rig';
import { createAnimator, motionSignals } from '../../rig';
import { decodeLods, parseCreature } from '../_creature/format';
import { KIP_GESTURES } from './gestures';
import { KipMotion } from './motion';

const file = 'public/__cursor/assets/vehicles/racers/kip/kip.bin';

describe('kip', () => {
  it.skipIf(!existsSync(file))('keeps the moving tail plumes inside the tail channel', async () => {
    const b = readFileSync(file);
    const f = parseCreature(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer);
    const lods = await decodeLods(f);
    [24000, 5000, 1200].forEach((max, i) => expect(lods[i].index!.count / 3).toBeLessThanOrEqual(max));
    const rig = createRig(f.header.bones, f.header.overrides);
    const g = new THREE.Group(); g.add(rig.root);
    const mesh = bindSkin(lods[0], new THREE.MeshBasicMaterial(), rig); g.add(mesh);
    const anim = createAnimator({ object: g, rig, style: { gestures: KIP_GESTURES }, setLod() {} }, racerInfo('kip')!);
    const motion = new KipMotion(rig), d = new Drive(3);
    const si = lods[0].attributes.skinIndex, idx: number[] = [];
    for (let i = 0; i < si.count; i += 3) if (mesh.skeleton.bones[si.getX(i)].name.startsWith('plume')) idx.push(i);
    expect(idx.length).toBeGreaterThan(100);
    const p = new THREE.Vector3();
    let top = 0, wide = 0, portTop = 0, portWide = 0;
    Object.assign(d.input, { speed: 30, steer: 1, yawRate: 1, drifting: true, driftDir: 1, driftLevel: 3 });
    for (let i = 0; i < 240; i++) {
      if (i === 40) { d.input.steer = -1; d.trigger('win', 5); }
      if (i === 120) d.land(16);
      if (i === 160) { d.trigger('none'); d.trigger('hit'); }
      d.step(1 / 60); anim.update(1 / 60, d.s); motion.update(1 / 60, d.s, motionSignals(rig));
      if (i % 10) continue;
      g.updateMatrixWorld(true);
      for (const k of idx) {
        mesh.getVertexPosition(k, p);
        if (p.z > FIT.tailChannel.startZ) { top = Math.max(top, p.y); wide = Math.max(wide, Math.abs(p.x)); }
        else if (p.z > 0.3) { portTop = Math.max(portTop, p.y); portWide = Math.max(portWide, Math.abs(p.x)); }
      }
    }
    expect(top).toBeLessThan(FIT.tailChannel.hoopY);
    expect(wide).toBeLessThan(FIT.tailChannel.halfWidth);
    expect(portTop).toBeLessThan(FIT.tailPort.high);
    expect(portWide).toBeLessThan(FIT.tailPort.halfWidth);
  });
});
