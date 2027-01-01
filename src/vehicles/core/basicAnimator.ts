import * as THREE from 'three';
import { FIT } from './fit';
import { gripPoint, setRigQuat, solveTwoBone } from './ik';
import type { Animator, DriveState, Rig } from './types';

const AXIS = new THREE.Vector3(...FIT.wheelAxis);
const g = new THREE.Vector3(), w = new THREE.Vector3(), off = new THREE.Vector3(), pole = new THREE.Vector3(), q = new THREE.Quaternion();

/** Keep one hand on the wheel. */
export function gripWheel(rig: Rig, side: 'L' | 'R', turn: number) {
  const k = side === 'L' ? -1 : 1;
  const hand = rig.bones[`hand${side}`];
  off.set(...(side === 'L' ? FIT.gripL : FIT.gripR)).negate().add(rig.bind[hand.name]);
  q.setFromAxisAngle(AXIS, turn);
  gripPoint(k, turn, g);
  w.copy(off).applyQuaternion(q).add(g);
  solveTwoBone(rig, rig.bones[`upperArm${side}`], rig.bones[`foreArm${side}`], hand, w, pole.set(k * 0.6, -1, 0.1));
  setRigQuat(rig, hand, q);
}

/** Minimal motion used until the full animator is installed. */
export function basicAnimator(rig: Rig): Animator {
  const B = rig.bones;
  return {
    update(_dt: number, s: DriveState) {
      const breathe = Math.sin(s.time * 2 + s.seed) * 0.01;
      B.spine.rotation.set(breathe - s.boost * 0.06, s.steer * 0.05, s.lean * 0.06);
      B.chest.rotation.set(-s.boost * 0.04, s.steer * 0.08, s.lean * 0.06);
      B.head.rotation.set(s.emote === 'hit' ? 0.25 : 0.04, s.look + s.steer * 0.2 + s.driftDir * s.drift * 0.25, s.lean * 0.05);
      for (const n of ['upperArmL', 'foreArmL', 'handL', 'upperArmR', 'foreArmR', 'handR'] as const) B[n].quaternion.identity();
      rig.root.updateWorldMatrix(true, true);
      gripWheel(rig, 'L', s.wheelTurn);
      if (s.emote === 'cheer' || s.emote === 'win') {
        B.upperArmR.rotation.set(0, 0, 2.2 + Math.sin(s.emoteTime * 10) * 0.15);
      } else gripWheel(rig, 'R', s.wheelTurn);
    },
  };
}
