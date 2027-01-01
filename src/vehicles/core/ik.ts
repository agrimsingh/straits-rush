import * as THREE from 'three';
import { FIT } from './fit';
import type { Rig } from './types';

const AXIS = new THREE.Vector3(...FIT.wheelAxis);
const CENTER = new THREE.Vector3(...FIT.wheelCenter);

/** Grip centre in kart space for a wheel rotation. side -1 = left (-X), +1 = right. */
export function gripPoint(side: -1 | 1, turn: number, out: THREE.Vector3): THREE.Vector3 {
  return out.set(side * FIT.wheelGripRadius, 0, 0).applyAxisAngle(AXIS, turn).add(CENTER);
}

const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), t = new THREE.Vector3();
const d = new THREE.Vector3(), e = new THREE.Vector3(), p = new THREE.Vector3(), u = new THREE.Vector3(), v = new THREE.Vector3();
const inv = new THREE.Matrix4(), q = new THREE.Quaternion(), pq = new THREE.Quaternion(), wq = new THREE.Quaternion();

function rotateToward(bone: THREE.Bone, from: THREE.Vector3, to: THREE.Vector3, parentWorld: THREE.Quaternion) {
  q.setFromUnitVectors(from.normalize(), to.normalize());
  // Convert a rotation in rig space into the parent's frame.
  wq.copy(parentWorld).invert().multiply(q).multiply(parentWorld);
  bone.quaternion.premultiply(wq).normalize();
  bone.updateMatrixWorld(true);
}

/** Position and orientation of a bone in rig (kart) space. */
export function rigPose(rig: Rig, bone: THREE.Object3D, pos: THREE.Vector3, quat?: THREE.Quaternion): THREE.Vector3 {
  rigMatrix(rig, inv);
  pos.setFromMatrixPosition(bone.matrixWorld).applyMatrix4(inv);
  if (quat) quat.setFromRotationMatrix(tmp.multiplyMatrices(inv, bone.matrixWorld));
  return pos;
}
const tmp = new THREE.Matrix4(), base = new THREE.Matrix4();
function rigMatrix(rig: Rig, out: THREE.Matrix4) {
  const parent = rig.root.parent;
  return parent ? out.copy(parent.matrixWorld).invert() : out.identity();
}

/** Set a bone's orientation in rig space. */
export function setRigQuat(rig: Rig, bone: THREE.Bone, quat: THREE.Quaternion) {
  rigPose(rig, bone.parent!, tmpV, pq);
  bone.quaternion.copy(pq.invert()).multiply(quat);
  bone.updateMatrixWorld(true);
}
const tmpV = new THREE.Vector3();

/**
 * Two-bone IK. Moves `end` to `target` (kart space), bending the middle joint toward `pole`.
 * Call rig.root.updateWorldMatrix(true, true) once before solving.
 */
export function solveTwoBone(rig: Rig, upper: THREE.Bone, lower: THREE.Bone, end: THREE.Bone, target: THREE.Vector3, pole: THREE.Vector3) {
  const m = rigMatrix(rig, base);
  const l1 = lower.position.length(), l2 = end.position.length();
  rigPose(rig, upper.parent!, tmpV, pq);
  const parentQ = keep.copy(pq);
  a.setFromMatrixPosition(upper.matrixWorld).applyMatrix4(m);
  d.subVectors(target, a);
  const dist = THREE.MathUtils.clamp(d.length(), Math.abs(l1 - l2) + 1e-3, (l1 + l2) * 0.999);
  d.normalize();
  t.copy(a).addScaledVector(d, dist);
  const along = (l1 * l1 - l2 * l2 + dist * dist) / (2 * dist);
  const h = Math.sqrt(Math.max(0, l1 * l1 - along * along));
  p.copy(pole).addScaledVector(d, -pole.dot(d)).normalize();
  e.copy(a).addScaledVector(d, along).addScaledVector(p, h);
  b.setFromMatrixPosition(lower.matrixWorld).applyMatrix4(m);
  rotateToward(upper, u.subVectors(b, a), v.subVectors(e, a), parentQ);
  rigPose(rig, upper, tmpV, parentQ);
  b.setFromMatrixPosition(lower.matrixWorld).applyMatrix4(m);
  c.setFromMatrixPosition(end.matrixWorld).applyMatrix4(m);
  rotateToward(lower, u.subVectors(c, b), v.subVectors(t, b), parentQ);
}
const keep = new THREE.Quaternion();
