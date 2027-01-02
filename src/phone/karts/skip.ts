/** The recovery tug, driven by the shared rescue choreography. */
import * as THREE from 'three';
import type { RescueModel } from '../../vehicles/recovery/director';
import type { SkipMeta } from './format';
import { FX, type Fx } from './fx';
import { putBone, skinMaterial, type Shared } from './material';
import { mergeGeometry, type Model } from './models';

export const skipGeometry = (m: Model<SkipMeta>) => mergeGeometry([{ pack: m.pack, lod: m.lods[0] }]);

const CORNER = 1, HOIST = 9;
const inv = new THREE.Matrix4(), binv = new THREE.Matrix4(), m4 = new THREE.Matrix4(), t4 = new THREE.Matrix4();
const lq = new THREE.Quaternion(), tq = new THREE.Quaternion(), tmp = new THREE.Vector3(), sc = new THREE.Vector3();
const AMBER = new THREE.Color(1, 0.45, 0.06), BLACK = new THREE.Color(0);

export class PhoneSkip implements RescueModel {
  readonly object = new THREE.Group();
  readonly body = new THREE.Object3D();
  readonly mood = { droop: 0, joy: 0.15, wink: 0, gazeX: 0, gazeY: 0, gain: 1, effort: 0 };
  phase = 0;
  private mesh: THREE.Mesh;
  private mat: ReturnType<typeof skinMaterial>;
  private bones: { p: THREE.Vector3; q: THREE.Quaternion; s: number }[];

  constructor(private meta: SkipMeta, geo: THREE.BufferGeometry, sh: Shared, private fx: Fx) {
    this.mat = skinMaterial(sh);
    this.mesh = new THREE.Mesh(geo, this.mat);
    this.mesh.frustumCulled = false;
    this.body.rotation.order = 'YXZ';
    this.bones = this.meta.rest.map((r) => ({ p: new THREE.Vector3(...r), q: new THREE.Quaternion(), s: 1 }));
    this.object.add(this.body, this.mesh);
    this.object.name = 'skip';
    this.stow();
  }
  setShadow() {}
  stow() { const g = this.mesh.geometry; g.setDrawRange(0, g.userData.stowed); }

  rig(corners: readonly THREE.Vector3[], clamps: readonly THREE.Vector3[], q: THREE.Quaternion, ext: number, cornerQ = q) {
    const g = this.mesh.geometry, M = this.meta;
    g.setDrawRange(0, g.userData.total);
    this.object.updateMatrix(); this.body.updateMatrix();
    inv.copy(this.object.matrix).invert(); lq.copy(this.object.quaternion).invert(); binv.copy(this.body.matrix).invert();
    for (let i = 0; i < 4; i++) {
      const h = M.rest[HOIST + i], p = this.bones[HOIST + i].p.set(h[0], 0, h[2] - M.hullZ).applyQuaternion(tq.copy(lq).multiply(cornerQ));
      const rad = Math.hypot(h[0], h[2] - M.hullZ) / (Math.hypot(p.x, p.z) || 1);
      p.set(p.x * rad, M.swivelY - 0.008, M.hullZ + p.z * rad).applyMatrix4(binv);
    }
    for (let i = 0; i < 8; i++) {
      const b = this.bones[CORNER + i], upper = i < 4;
      b.p.copy(upper ? corners[i] : clamps[i - 4]).applyMatrix4(inv);
      if (ext < 1) b.p.lerpVectors(tmp.copy(this.bones[HOIST + (i & 3)].p).applyMatrix4(this.body.matrix), b.p, ext);
      b.s = Math.max(0.001, Math.min(1, ext * 4));
      b.q.copy(lq).multiply(upper ? cornerQ : q);
    }
  }

  update(_dt: number, t: number) {
    const B = this.mat.uniforms.uBones.value, M = this.meta;
    this.body.updateMatrix();
    putBone(B, 0, this.body.matrix);
    for (let i = 1; i < this.bones.length; i++) {
      const b = this.bones[i], r = M.rest[i];
      m4.compose(b.p, b.q, sc.setScalar(b.s)).multiply(t4.makeTranslation(-r[0], -r[1], -r[2]));
      if (i >= HOIST) m4.premultiply(this.body.matrix);
      putBone(B, i, m4);
    }
    const night = this.mat.uniforms.uRig.value.x;
    this.mat.uniforms.uLamp.value.set(0.1 + 0.9 * night, 1, 0, 0);
    this.object.updateMatrixWorld(true);
    for (let i = 0; i < M.rotors.length; i++) {
      tmp.fromArray(M.rotors[i]).applyMatrix4(this.body.matrixWorld);
      this.fx.flat(FX.rotor, tmp.x, tmp.y - 0.05, tmp.z, M.rotorR * 2, M.rotorR * 2, BLACK, 1, 0, i === 0 || i === 3 ? 1 : -1);
    }
    tmp.fromArray(M.beacon).applyMatrix4(this.body.matrixWorld);
    const a = (t + this.phase) * 9, pulse = 0.5 + 0.5 * Math.sin(a * 2);
    this.fx.face(FX.glow, tmp.x, tmp.y + 0.04, tmp.z, 0.5 + 0.4 * pulse, AMBER, 0.5 + 0.4 * pulse);
    for (let s = -1; s <= 1; s += 2) this.fx.axis(FX.streak, tmp.x, tmp.y + 0.04, tmp.z, Math.cos(a) * 1.2 * s, 0, Math.sin(a) * 1.2 * s, 0.4, AMBER, 0.15 + 0.4 * night);
  }
  dispose() { this.object.removeFromParent(); this.mat.dispose(); }
}
