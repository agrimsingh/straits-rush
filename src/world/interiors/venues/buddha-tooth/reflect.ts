import * as THREE from 'three';
import { setSecondaryPass } from '../../../../render/lighting/shared';
import type { Uniforms } from './material';

/** Planar floor reflection and one cube probe, both drawn from this venue's own content. */
export class Reflections {
  private cube = new THREE.WebGLCubeRenderTarget(128, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
  private cubeCam = new THREE.CubeCamera(0.2, 80, this.cube);
  private target: THREE.WebGLRenderTarget | null = null;
  private cam = new THREE.PerspectiveCamera();
  private pos = new THREE.Vector3(); private fwd = new THREE.Vector3(); private up = new THREE.Vector3();
  private plane = new THREE.Plane(); private c = new THREE.Vector4(); private q = new THREE.Vector4();
  private blank = new THREE.DataTexture(new Uint8Array(4), 1, 1);
  private blankCube = new THREE.WebGLCubeRenderTarget(4, { type: THREE.HalfFloatType });
  private size = new THREE.Vector2(); private Y = new THREE.Vector3(0, 1, 0);
  private hidden: THREE.Object3D[] = [];
  /** Pairs of [full, coarse]: the coarse mesh stands in for the full one. */
  swap: [THREE.Object3D, THREE.Object3D][] = [];
  private face = 0;

  constructor(private r: THREE.WebGLRenderer, private root: THREE.Object3D, private u: Uniforms, private meshes: THREE.Mesh[], private cheap: THREE.Material, private main: THREE.Material, private hide: THREE.Object3D[], private scale: number, probe: THREE.Vector3) {
    this.blank.needsUpdate = true;
    u.tRefl.value = this.blank; u.tProbe.value = this.blankCube.texture;
    u.uProbe.value.copy(probe);
    this.cubeCam.position.copy(root.localToWorld(probe.clone())); this.cubeCam.updateMatrixWorld(true);
  }

  private pass(cam: THREE.Camera, target: THREE.WebGLRenderTarget, face = 0) {
    const r = this.r, u = this.u, prev = r.getRenderTarget(), pf = r.getActiveCubeFace(), pm = r.getActiveMipmapLevel(), auto = r.autoClear, gain = u.uGain.value.x;
    const refl = u.tRefl.value, probe = u.tProbe.value, on = u.uRefl.value.x, pon = u.uRefl.value.y;
    for (const m of this.meshes) m.material = this.cheap;
    this.hidden.length = 0;
    for (const o of this.hide) if (o.visible) { o.visible = false; this.hidden.push(o); }
    const sw = this.swap.map(([a, b]) => { const v = [a.visible, b.visible]; a.visible = false; b.visible = true; return v; });
    u.tRefl.value = this.blank; u.tProbe.value = this.blankCube.texture; u.uRefl.value.x = 0; u.uRefl.value.y = 0; u.uGain.value.x = 1;
    setSecondaryPass(true); r.autoClear = true;
    try { r.setRenderTarget(target, face); r.render(this.root, cam); } finally {
      r.setRenderTarget(prev, pf, pm); r.autoClear = auto; setSecondaryPass(false);
      u.uGain.value.x = gain; u.tRefl.value = refl; u.tProbe.value = probe; u.uRefl.value.x = on; u.uRefl.value.y = pon;
      for (const m of this.meshes) m.material = this.main;
      for (const o of this.hidden) o.visible = true;
      this.swap.forEach(([a, b], i) => { a.visible = sw[i][0]; b.visible = sw[i][1]; });
    }
  }

  stepProbe() {
    if (this.face >= 6) return;
    this.cube.texture.generateMipmaps = this.face === 5;
    this.pass(this.cubeCam.children[this.face] as THREE.Camera, this.cube, this.face);
    if (++this.face === 6) { this.u.tProbe.value = this.cube.texture; this.u.uRefl.value.y = 1; }
  }

  planar(cam: THREE.PerspectiveCamera, y: number) {
    this.r.getDrawingBufferSize(this.size);
    const w = Math.max(128, Math.round((this.size.x * this.scale) / 8) * 8), h = Math.max(72, Math.round((this.size.y * this.scale) / 8) * 8);
    if (!this.target) this.target = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
    else if (this.target.width !== w || this.target.height !== h) this.target.setSize(w, h);
    cam.updateMatrixWorld();
    this.pos.setFromMatrixPosition(cam.matrixWorld);
    if (this.pos.y < y + 0.1) { this.u.uRefl.value.x = 0; return; }
    this.fwd.set(0, 0, -1).transformDirection(cam.matrixWorld);
    this.up.set(0, 1, 0).transformDirection(cam.matrixWorld);
    const c = this.cam;
    c.position.set(this.pos.x, 2 * y - this.pos.y, this.pos.z);
    c.up.set(this.up.x, -this.up.y, this.up.z);
    c.lookAt(c.position.x + this.fwd.x, c.position.y - this.fwd.y, c.position.z + this.fwd.z);
    c.near = 0.1; c.far = 80; c.updateMatrixWorld();
    const e = c.projectionMatrix.copy(cam.projectionMatrix).elements;
    e[0] *= 0.92; e[5] *= 0.92; e[8] *= -0.92; e[9] *= 0.92;
    this.u.uReflM.value.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(c.projectionMatrix).multiply(c.matrixWorldInverse);
    this.plane.set(this.Y, -(y + 0.03)).applyMatrix4(c.matrixWorldInverse);
    const k = this.c.set(this.plane.normal.x, this.plane.normal.y, this.plane.normal.z, this.plane.constant);
    this.q.set((Math.sign(k.x) + e[8]) / e[0], (Math.sign(k.y) + e[9]) / e[5], -1, (1 + e[10]) / e[14]);
    k.multiplyScalar(2 / k.dot(this.q));
    e[2] = k.x; e[6] = k.y; e[10] = k.z + 1; e[14] = k.w;
    c.projectionMatrixInverse.copy(c.projectionMatrix).invert();
    this.u.tRefl.value = this.blank;
    this.pass(c, this.target);
    this.u.tRefl.value = this.target.texture; this.u.uRefl.value.x = 1;
  }

  dispose() { this.cube.dispose(); this.target?.dispose(); this.blank.dispose(); this.blankCube.dispose(); }
}
