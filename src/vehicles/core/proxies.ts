/** Fit proxies for previewing a kart without a racer, or a racer without a kart. */
import * as THREE from 'three';
import { BONE_POS, FIT, type BoneName, type V3 } from './fit';
import { attachToBone, createRig } from './rig';
import type { KartAnchors, KartModelDef, RacerModelDef } from './types';

const limb = (a: V3, b: V3, r: number, mat: THREE.Material) => {
  const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b);
  const m = new THREE.Mesh(new THREE.CapsuleGeometry(r, Math.max(0.001, A.distanceTo(B)), 4, 10), mat);
  m.position.lerpVectors(A, B, 0.5);
  m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), B.sub(A).normalize());
  return m;
};
const ball = (p: V3, r: V3, mat: THREE.Material) => {
  const m = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 12).scale(r[0], r[1], r[2]), mat);
  m.position.set(...p);
  return m;
};

export const defaultAnchors = (): KartAnchors => {
  const x = FIT.trackWidth / 2, z = FIT.wheelbase / 2;
  return {
    exhausts: [[-0.2, 0.35, 1.0], [0.2, 0.35, 1.0]],
    wheels: [[-x, 0, -z], [x, 0, -z], [-x, 0, z], [x, 0, z]],
    wheelRadius: FIT.wheelRadius, liftPoints: [...FIT.liftPoints],
    headlights: [[-0.3, 0.4, -0.95], [0.3, 0.4, -0.95]], taillights: [[0, 0.45, 1.0]],
  };
};

export const proxyRacer: RacerModelDef = {
  id: 'proxy',
  build(_env, o) {
    const rig = createRig();
    const mat = new THREE.MeshStandardMaterial({ color: o.racer?.liveryColor ?? '#888', roughness: 0.6 });
    const skin = new THREE.MeshStandardMaterial({ color: '#b9b2a8', roughness: 0.6 });
    const on = (b: BoneName, m: THREE.Object3D) => attachToBone(rig, b, m);
    on('hips', ball([0, 0.4, 0.16], [0.17, 0.1, 0.14], mat));
    on('spine', limb(BONE_POS.spine, BONE_POS.chest, 0.12, mat));
    on('chest', ball([0, 0.72, 0.2], [0.19, 0.13, 0.11], mat));
    on('neck', limb(BONE_POS.neck, BONE_POS.head, 0.05, skin));
    on('head', ball([0, 1.0, 0.15], [0.1, 0.13, 0.12], skin));
    on('head', ball([0, 1.0, 0.04], [0.07, 0.03, 0.03], mat));
    for (const s of ['L', 'R'] as const) {
      on(`upperArm${s}`, limb(BONE_POS[`upperArm${s}`], BONE_POS[`foreArm${s}`], 0.045, mat));
      on(`foreArm${s}`, limb(BONE_POS[`foreArm${s}`], BONE_POS[`hand${s}`], 0.038, mat));
      on(`hand${s}`, ball(s === 'L' ? FIT.gripL : FIT.gripR, [0.04, 0.05, 0.05], skin));
      on(`thigh${s}`, limb(BONE_POS[`thigh${s}`], BONE_POS[`shin${s}`], 0.07, mat));
      on(`shin${s}`, limb(BONE_POS[`shin${s}`], BONE_POS[`foot${s}`], 0.05, mat));
      const f = BONE_POS[`foot${s}`];
      on(`foot${s}`, limb(f, [f[0], 0.32, -0.74], 0.045, skin));
    }
    const g = new THREE.Group(); g.add(rig.root);
    return { object: g, rig, setLod() {} };
  },
};

/** Seat, floor and wheel only. */
export const proxyKart: KartModelDef = {
  id: 'proxy',
  build() {
    const g = new THREE.Group();
    const mat = new THREE.MeshStandardMaterial({ color: '#3a3d42', roughness: 0.7 });
    const box = (w: number, h: number, d: number, x: number, y: number, z: number) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat); m.position.set(x, y, z); g.add(m); return m;
    };
    box(0.5, 0.06, 0.45, 0, 0.27, 0.15);
    box(0.46, 0.45, 0.05, 0, 0.56, 0.4).rotation.x = 0.2;
    box(0.6, 0.04, 1.8, 0, 0.14, 0);
    box(0.3, 0.06, 0.55, 0, 0.47, 0.72);
    const anchors = defaultAnchors();
    for (const w of anchors.wheels) {
      const m = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.2, 20).rotateZ(Math.PI / 2), mat);
      m.position.set(w[0], 0.24, w[2]); g.add(m);
    }
    const hub = new THREE.Group(), wheel = new THREE.Group();
    hub.position.set(...FIT.wheelCenter);
    hub.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), new THREE.Vector3(...FIT.wheelAxis));
    wheel.add(new THREE.Mesh(new THREE.TorusGeometry(FIT.wheelGripRadius, 0.017, 8, 32), mat));
    wheel.add(new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.02, 0.02), mat));
    hub.add(wheel); g.add(hub);
    return { object: g, anchors, seat: g, setLod() {}, update: (_dt, s) => { wheel.rotation.z = s.wheelTurn; } };
  },
};

export function clearanceHelper(): THREE.Group {
  const g = new THREE.Group();
  for (const b of Object.values(FIT.clearance)) {
    const box = new THREE.Box3(new THREE.Vector3(...b.min), new THREE.Vector3(...b.max));
    g.add(new THREE.Box3Helper(box, 0x00ff88));
  }
  return g;
}
