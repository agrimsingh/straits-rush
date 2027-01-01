import { existsSync, readFileSync } from 'node:fs';
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { newAwareState } from '../core/awareness';
import { racerInfo } from '../core/catalog';
import { Drive } from '../core/drive';
import { FIT, type BoneName } from '../core/fit';
import { gripPoint, rigPose } from '../core/ik';
import { createRig } from '../core/rig';
import type { Lod, RacerInstance, Rig } from '../core/types';
import { parseCreature } from '../racers/_creature/format';
import { BRINE_ASSET, BRINE_STYLE, extraOf, makeMotion } from '../racers/brine/racer.model';
import { configureBone, createAnimator, motionSignals, type BoneOptions } from './index';

const AX = new THREE.Vector3(...FIT.wheelAxis), C = new THREE.Vector3(...FIT.wheelCenter);

function make(id: string, lod: Lod = 0, aware = true) {
  const rig = createRig([{ name: 'earL', parent: 'head', pos: [-0.1, 1.1, 0.15] }, { name: 'stalkL', parent: 'chest', pos: [-0.1, 0.8, 0] }]);
  const object = new THREE.Group(); object.add(rig.root);
  const anim = createAnimator({ object, rig, setLod() {} }, racerInfo(id)!);
  const d = new Drive(2);
  d.s.lod = lod; d.s.focus = lod === 0; d.input.speed = 25;
  const a = newAwareState();
  if (aware) d.s.aware = a;
  const run = (sec: number, each?: () => void) => { for (let i = 0; i < Math.round(sec * 60); i++) { d.step(1 / 60); anim.update(1 / 60, d.s); if (each) { object.updateMatrixWorld(true); each(); } } object.updateMatrixWorld(true); };
  const look = (yaw: number) => Object.assign(a, { aim: yaw, look: yaw, focus: yaw ? 1 : 0, twist: yaw * 0.35 });
  run(1);
  return { rig, d, a, run, look };
}
const pos = (r: Rig, n: BoneName) => rigPose(r, r.bones[n], new THREE.Vector3());
const yaw = (r: Rig, n: BoneName) => {
  const q = new THREE.Quaternion(); rigPose(r, r.bones[n], new THREE.Vector3(), q);
  const f = new THREE.Vector3(0, 0, -1).applyQuaternion(q);
  return Math.atan2(-f.x, -f.z);
};
/** Distance of the palm from the rim, wherever along it the hand holds. */
function offRim(r: Rig, side: 'L' | 'R') {
  const p = new THREE.Vector3(), q = new THREE.Quaternion();
  rigPose(r, r.bones[`hand${side}`], p, q);
  const g = gripPoint(side === 'L' ? -1 : 1, 0, new THREE.Vector3()).sub(r.bind[`hand${side}`]).applyQuaternion(q).add(p).sub(C);
  const h = g.dot(AX);
  return Math.hypot(h, g.addScaledVector(AX, -h).length() - FIT.wheelGripRadius);
}

describe('awareness pose', () => {
  for (const id of ['nadia', 'mika', 'kilo', 'brine']) for (const lod of [0, 1, 2] as Lod[]) it(`${id} at LOD${lod} looks and braces with hands on the wheel`, () => {
    const { rig, d, a, run, look } = make(id, lod);
    const head0 = pos(rig, 'head'), sh0 = pos(rig, 'upperArmL'), el0 = pos(rig, 'foreArmL');
    for (const side of [1, -1]) {
      look(1.4 * side); run(0.5);
      expect(yaw(rig, 'head') * side).toBeGreaterThan(0.9);
      expect(yaw(rig, 'chest') * side).toBeGreaterThan(0.2);
    }
    look(0); a.brace = 1; a.flinch = 1; run(0.6);
    expect(pos(rig, 'head').y).toBeLessThan(head0.y - 0.03);
    if (id !== 'brine') {
      expect(pos(rig, 'upperArmL').y - pos(rig, 'head').y).toBeGreaterThan(sh0.y - head0.y + 0.04);
      expect(pos(rig, 'upperArmL').x - pos(rig, 'foreArmL').x).toBeLessThan(sh0.x - el0.x);
    }
    if (lod < 2) expect(motionSignals(rig)!.fear).toBeGreaterThan(0.3);
    for (const steer of [-1, 0, 1]) for (const [y, b] of [[1.8, 0], [-1.8, 0.5], [0, 1]]) {
      d.input.steer = steer; d.input.yawRate = steer; look(y); a.brace = b; a.flinch = b; run(0.4);
      for (const s of ['L', 'R'] as const) {
        // Brine's own motion swivels its claws back onto the rim.
        expect(offRim(rig, s), `steer ${steer} look ${y} brace ${b} ${s}`).toBeLessThan(id === 'brine' ? 0.08 : 0.015);
        expect(pos(rig, `foot${s}`).distanceTo(rig.bind[`foot${s}`])).toBeLessThan(id === 'brine' ? 0.03 : 0.01);
      }
    }
  });

  it('leaves the pose untouched while idle', () => {
    const x = make('nadia'), y = make('nadia', 0, false);
    for (const m of [x, y]) { m.d.trigger('cheer'); m.run(0.5); }
    for (let i = 0; i < x.rig.list.length; i++) expect(x.rig.list[i].quaternion.toArray()).toEqual(y.rig.list[i].quaternion.toArray());
  });

  it('yields to gestures and hits without popping, and leaves nothing behind', () => {
    const x = make('nadia'), y = make('nadia', 0, false);
    x.look(1.4); x.run(0.5); y.run(0.5);
    let last = yaw(x.rig, 'head'), jump = 0;
    x.d.react('spinout', 1.2); y.d.react('spinout', 1.2);
    x.run(0.6, () => { const h = yaw(x.rig, 'head'); jump = Math.max(jump, Math.abs(h - last)); last = h; });
    y.run(0.6);
    expect(x.a.busy).toBe(true);
    expect(jump).toBeLessThan(0.5);
    expect(Math.abs(yaw(x.rig, 'head') - yaw(y.rig, 'head'))).toBeLessThan(0.05);
    x.look(0); x.a.brace = 1; x.run(0.2); y.run(0.2);
    x.a.brace = 0; x.run(3); y.run(3);
    expect(motionSignals(x.rig)!.fear).toBeLessThan(0.01);
    expect(pos(x.rig, 'head').distanceTo(pos(y.rig, 'head'))).toBeLessThan(0.005);
  });
});

const BRINE = `public/__cursor/assets/${BRINE_ASSET}`;
it.skipIf(!existsSync(BRINE))('keeps the crab claws on the wheel', () => {
  const buf = readFileSync(BRINE);
  const f = parseCreature(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) as ArrayBuffer), x = extraOf(f.header);
  const rig = createRig(f.header.bones, x.overrides);
  for (const [n, o] of Object.entries(f.header.rig)) configureBone(rig, n, o as BoneOptions);
  const r = { object: rig.root, rig, style: { ...BRINE_STYLE, handForward: x.handForward, handThumb: x.handThumb }, setLod() {}, postAnimate: makeMotion(rig) } as RacerInstance;
  const anim = createAnimator(r, racerInfo('brine')!), d = new Drive(1), a = (d.s.aware = newAwareState());
  const p = new THREE.Vector3(), q = new THREE.Quaternion();
  d.input.speed = 20;
  for (const steer of [0.01, 1, -1]) for (const [y, b] of [[1.4, 0], [-1.8, 0.4], [0, 1]]) {
    d.input.steer = steer; Object.assign(a, { aim: y, look: y, focus: y ? 1 : 0, twist: y * 0.4, brace: b, from: 0.7 });
    for (let i = 0; i < 40; i++) { d.step(1 / 60); anim.update(1 / 60, d.s); r.postAnimate!(1 / 60, d.s); }
    for (const k of [-1, 1] as const) {
      const n = k < 0 ? 'handL' : 'handR';
      rigPose(rig, rig.bones[n], p, q);
      p.add(gripPoint(k, 0, new THREE.Vector3()).sub(rig.bind[n]).applyQuaternion(q));
      expect(p.distanceTo(gripPoint(k, d.s.wheelTurn, new THREE.Vector3())), `${steer} ${y} ${b}`).toBeLessThan(0.025);
    }
  }
});
