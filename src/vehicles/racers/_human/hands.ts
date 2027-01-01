/** Grip frame shared by the body generator and the runtime animator style. */
import * as THREE from 'three';
import { FIT, type BoneName, type V3 } from '../../core/fit';

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

export const D = Math.PI / 180;
export const AX = V(...FIT.wheelAxis), C = V(...FIT.wheelCenter), UPW = V(0, 0, 0).crossVectors(AX, V(1, 0, 0)).normalize();
/** The gloves sit a little below 3 and 9 o'clock. */
const DROP = -18 * D;
export const RAD = V(Math.cos(DROP), 0, 0).addScaledVector(UPW, Math.sin(DROP));
export const TAN = V(0, 0, 0).crossVectors(AX, RAD).normalize();
export const G = C.clone().addScaledVector(RAD, FIT.wheelGripRadius);
export const RIM = 0.0185;

/** Rim frame -> kart: r outward, t up the rim, b toward the driver. */
export const gp = (r: number, t: number, b: number, o = V(0, 0, 0)) => o.copy(G).addScaledVector(RAD, r).addScaledVector(TAN, t).addScaledVector(AX, b);
/** Same, following the curve of the rim. */
export function bpR(r: number, t: number, b: number, o = V(0, 0, 0)) {
  const a = t / FIT.wheelGripRadius, rr = FIT.wheelGripRadius + r;
  return o.copy(C).addScaledVector(RAD, Math.cos(a) * rr).addScaledVector(TAN, Math.sin(a) * rr).addScaledVector(AX, b);
}
export const toLocal = (p: THREE.Vector3) => { const d = p.clone().sub(G); return V(d.dot(RAD), d.dot(TAN), d.dot(AX)); };
/** Point around the rim tube; ang 0 = outward, 90deg = forward. */
export const around = (ang: number, rad: number, t: number, o?: THREE.Vector3) => bpR(Math.cos(ang) * rad, t, -Math.sin(ang) * rad, o);

export const FINGERS: [number, number, number, 'index' | 'fingers'][] = [[0.0275, 0.98, 0.0086, 'index'], [0.0092, 1.05, 0.0089, 'fingers'], [-0.0094, 1.0, 0.0085, 'fingers'], [-0.0268, 0.86, 0.0077, 'fingers']];
export const K0 = 32 * D, K1 = 112 * D, KEND = 218 * D, FR = RIM + 0.0088;
export const KL = V(Math.cos(K0) * FR, 0, -Math.sin(K0) * FR);

const SHOULDER = V(0.185, 0.77, 0.18), UPPER = 0.268, FORE = 0.266;
function solveElbow(w: THREE.Vector3) {
  const d = w.clone().sub(SHOULDER), dist = d.length();
  d.normalize();
  const al = (UPPER * UPPER - FORE * FORE + dist * dist) / (2 * dist), h = Math.sqrt(UPPER * UPPER - al * al);
  const pole = V(0.45, -1, 0.3);
  pole.addScaledVector(d, -pole.dot(d)).normalize();
  return SHOULDER.clone().addScaledVector(d, al).addScaledVector(pole, h);
}
/** The elbow hangs relaxed below the shoulder and the wrist lies nearly in line with the forearm. */
export const ELBOW = V(0.26, 0.54, 0.1);
export const WL = V(0, 0, 0);
for (let i = 0; i < 6; i++) {
  const dir = toLocal(ELBOW).sub(KL).normalize();
  dir.y *= 0.68;
  WL.copy(KL).addScaledVector(dir.normalize(), 0.08);
  ELBOW.copy(solveElbow(gp(WL.x, WL.y, WL.z)));
}
export const WRIST = gp(WL.x, WL.y, WL.z);
/** Bind overrides for the arms. */
export const WRISTS: Partial<Record<BoneName, V3>> = {
  handR: [WRIST.x, WRIST.y, WRIST.z], handL: [-WRIST.x, WRIST.y, WRIST.z],
  foreArmR: [ELBOW.x, ELBOW.y, ELBOW.z], foreArmL: [-ELBOW.x, ELBOW.y, ELBOW.z],
};
/** Hand forward and thumb directions in the bind pose, for the animator. */
export const HAND_FRAME = (() => { const f = gp(KL.x, 0, KL.z).sub(WRIST).normalize(); return { fwd: [f.x, f.y, f.z] as V3, thumb: [TAN.x, TAN.y, TAN.z] as V3 }; })();
