import { existsSync, readFileSync } from 'node:fs';
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { Drive } from '../../core/drive';
import { FIT } from '../../core/fit';
import { gripPoint, rigPose } from '../../core/ik';
import { createRig } from '../../core/rig';
import type { RacerInstance } from '../../core/types';
import { configureBone, createAnimator, type BoneOptions } from '../../rig';
import { decodeLods, parseCreature } from '../_creature/format';
import { BRINE_ASSET, BRINE_STYLE, extraOf, makeMotion, seatBackZ, shellProbes } from './racer.model';

const file = `public/__cursor/assets/${BRINE_ASSET}`;
const load = async () => {
  const b = readFileSync(file);
  const f = parseCreature(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer);
  const x = extraOf(f.header);
  return { f, x, lods: await decodeLods(f), rig: createRig(f.header.bones, x.overrides) };
};
/** Front face of the kit's seat back, with a 12 mm margin. */
const seatZ = (x: number, y: number) => seatBackZ(x, y) - 0.012;

describe.skipIf(!existsSync(file))('brine', () => {
  it('fits the budget, the cockpit and the seat', async () => {
    const { lods, rig } = await load();
    [24000, 5000, 1200].forEach((max, i) => expect(lods[i].index!.count / 3).toBeLessThanOrEqual(max));
    const g = lods[0], P = g.attributes.position, J = g.attributes.skinIndex;
    const shell = new THREE.Box3(), arm = new THREE.Box3(), p = new THREE.Vector3();
    const bad = new Set<string>();
    for (let i = 0; i < P.count; i++) {
      p.fromBufferAttribute(P, i);
      const n = rig.list[J.getX(i)].name;
      if (n === 'chest') shell.expandByPoint(p);
      if (/Arm|hand|claw/.test(n)) arm.expandByPoint(p);
      const ok = Object.values(FIT.clearance).some(({ min, max }) => [p.x, p.y, p.z].every((c, a) => c >= min[a] - 0.005 && c <= max[a] + 0.005));
      if (!ok) bad.add(`out ${n} ${p.toArray().map((c) => c.toFixed(2))}`);
      if (p.z > seatZ(p.x, p.y)) bad.add(`seat ${n} ${p.toArray().map((c) => c.toFixed(2))}`);
    }
    expect([...bad].slice(0, 5)).toEqual([]);
    expect(shell.max.x - shell.min.x).toBeLessThanOrEqual(0.8);
    expect(arm.max.y - FIT.seat[1]).toBeLessThanOrEqual(0.5);
  });

  it('keeps the claws on the wheel and retracts the eyes', async () => {
    const { f, x, rig } = await load();
    for (const [n, o] of Object.entries(f.header.rig)) configureBone(rig, n, o as BoneOptions);
    const r = { object: rig.root, rig, style: { ...BRINE_STYLE, handForward: x.handForward, handThumb: x.handThumb }, setLod() {}, postAnimate: makeMotion(rig) } as RacerInstance;
    const anim = createAnimator(r, null as never);
    const d = new Drive(1), a = new THREE.Vector3(), b = new THREE.Vector3(), q = new THREE.Quaternion();
    const lever = gripPoint(1, 0, new THREE.Vector3()).sub(rig.bind.handR);
    const run = (n: number) => { for (let i = 0; i < n; i++) { d.step(1 / 60); anim.update(1 / 60, d.s); r.postAnimate!(1 / 60, d.s); } };
    for (const s of [0, 1, -1]) {
      d.input.steer = s; d.input.speed = 15; run(90);
      rigPose(rig, rig.bones.handR, a, q);
      expect(a.add(lever.clone().applyQuaternion(q)).distanceTo(gripPoint(1, d.s.wheelTurn, b)), `steer ${s}`).toBeLessThan(0.02);
    }
    d.trigger('hit', 2); run(30);
    expect(rig.extra.stalkR.scale.x).toBeLessThan(0.7);
  });

  it('stays off the seat back while moving', async () => {
    const { f, x, rig, lods } = await load();
    for (const [n, o] of Object.entries(f.header.rig)) configureBone(rig, n, o as BoneOptions);
    const r = { object: rig.root, rig, style: { ...BRINE_STYLE, handForward: x.handForward, handThumb: x.handThumb }, setLod() {}, postAnimate: makeMotion(rig, shellProbes(lods[0], rig)) } as RacerInstance;
    const anim = createAnimator(r, null as never);
    const g = lods[0], P = g.attributes.position, J = g.attributes.skinIndex, pts: THREE.Vector3[] = [];
    for (let i = 0; i < P.count; i += 4) {
      const p = new THREE.Vector3().fromBufferAttribute(P, i);
      if (rig.list[J.getX(i)].name === 'chest' && p.z > 0.1) pts.push(p.sub(rig.bind.chest));
    }
    const d = new Drive(1), a = new THREE.Vector3(), b = new THREE.Vector3(), q = new THREE.Quaternion();
    const run = (name: string) => {
      let worst = -1;
      for (let i = 0; i < 72; i++) {
        d.step(1 / 60); anim.update(1 / 60, d.s); r.postAnimate!(1 / 60, d.s);
        if (i % 6) continue;
        rigPose(rig, rig.bones.chest, a, q);
        for (const p of pts) { b.copy(p).applyQuaternion(q).add(a); worst = Math.max(worst, b.z - seatZ(b.x, b.y)); }
      }
      // Allow the 12 mm margin built into seatZ.
      expect(worst, name).toBeLessThan(0.012);
    };
    for (const e of ['select', 'win', 'hit', 'cheer', 'lose', 'trick', 'throw', 'throwBack', 'boost'] as const) { d.trigger('none'); d.trigger(e, 1.2); run(e); }
    d.trigger('none');
    Object.assign(d.input, { speed: 20, steer: 1, drifting: true, driftDir: 1 }); run('drift');
    Object.assign(d.input, { steer: -1, driftDir: -1 }); run('drift back');
    Object.assign(d.input, { steer: 0, drifting: false, boosting: true }); run('boosting');
  });
});
