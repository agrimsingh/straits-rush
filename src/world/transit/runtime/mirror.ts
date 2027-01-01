/** Half-resolution planar reflection for the polished floor underfoot. */
import * as THREE from 'three';
import { setSecondaryPass } from '../../../render/lighting/shared';
import type { Shared } from '../kit/material';
import { lookTier } from '../kit/realism';

export class FloorMirror {
  readonly cam = new THREE.PerspectiveCamera();
  private rt: THREE.WebGLRenderTarget;
  private p = new THREE.Vector3(); private d = new THREE.Vector3(); private u = new THREE.Vector3();
  private plane = new THREE.Plane(); private clip = new THREE.Vector4(); private q = new THREE.Vector4();
  get target() { return this.sh; }
  strength = 1.0; private cc = new THREE.Color();
  /** `below` mirrors what lies under a ceiling; the caller keeps surfaces above it out of the pass. */
  constructor(private sh: Shared, w = lookTier() >= 2 ? 960 : 640, h = lookTier() >= 2 ? 540 : 360, private below = false) {
    this.rt = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter });
  }
  private blank = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1);
  off() { this.sh.uMirror.value.y = 0; this.blank.needsUpdate ||= !this.blank.version; this.sh.uRefl.value = this.blank; }
  render(r: THREE.WebGLRenderer, scene: THREE.Object3D, cam: THREE.PerspectiveCamera, level: number) {
    cam.updateMatrixWorld();
    this.p.setFromMatrixPosition(cam.matrixWorld);
    if ((this.below ? level - this.p.y : this.p.y - level) < 0.1) { this.off(); return; }
    this.d.set(0, 0, -1).transformDirection(cam.matrixWorld); this.u.set(0, 1, 0).transformDirection(cam.matrixWorld);
    const c = this.cam;
    c.position.set(this.p.x, 2 * level - this.p.y, this.p.z); c.up.set(this.u.x, -this.u.y, this.u.z);
    c.lookAt(c.position.x + this.d.x, c.position.y - this.d.y, c.position.z + this.d.z);
    c.near = cam.near; c.far = cam.far; c.updateMatrixWorld();
    const e = c.projectionMatrix.copy(cam.projectionMatrix).elements;
    e[0] *= 0.95; e[5] *= 0.95; e[8] = -e[8];
    (this.sh.uReflM.value as THREE.Matrix4).set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(c.projectionMatrix).multiply(c.matrixWorldInverse);
    if (!cam.reversedDepth && !this.below) {
      this.plane.set(this.u.set(0, 1, 0), -(level + 0.02)).applyMatrix4(c.matrixWorldInverse);
      const k = this.clip.set(this.plane.normal.x, this.plane.normal.y, this.plane.normal.z, this.plane.constant), q = this.q;
      q.set((Math.sign(k.x) + e[8]) / e[0], (Math.sign(k.y) + e[9]) / e[5], -1, (1 + e[10]) / e[14]);
      k.multiplyScalar(2 / k.dot(q)); e[2] = k.x; e[6] = k.y; e[10] = k.z + 1; e[14] = k.w;
    }
    c.projectionMatrixInverse.copy(c.projectionMatrix).invert();
    const prev = r.getRenderTarget(), sa = r.shadowMap.autoUpdate, cc = r.getClearColor(this.cc), ca = r.getClearAlpha(), ac = r.autoClear;
    this.off(); this.sh.uMirror.value.z = 1; setSecondaryPass(true); r.shadowMap.autoUpdate = false; r.autoClear = true; if (this.below) r.setClearColor(0x000000, 0); else r.setClearColor(0x202020, 1);
    r.setRenderTarget(this.rt); r.render(scene, c); r.setRenderTarget(prev); this.sh.uMirror.value.z = 0;
    r.setClearColor(cc, ca); r.autoClear = ac; r.shadowMap.autoUpdate = sa; setSecondaryPass(false);
    this.sh.uRefl.value = this.rt.texture; this.sh.uMirror.value.set(level, 1, 0, this.strength);
  }
  dispose() { this.off(); this.rt.dispose(); this.blank.dispose(); }
}
