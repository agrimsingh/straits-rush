import * as THREE from 'three';
import { OnlyDraw, depthTarget, dropTarget, type Caster } from './target';

const BIAS = new THREE.Matrix4().set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);
const tmp = new THREE.Vector3();
export const SHADOW_DEPTH = 900;

/**
 * One small sun shadow map over the static scenery near the viewer. It is redrawn a few casters
 * per frame into a spare map whenever the viewer has moved on, then swapped in.
 */
export class SunShadow {
  readonly matrix = new THREE.Matrix4();
  private maps: THREE.WebGLRenderTarget[];
  private front = 0;
  private cam = new THREE.OrthographicCamera();
  private casters: Caster[] = [];
  private queue: Caster[] = [];
  private slice: THREE.Object3D[] = [];
  private only = new OnlyDraw();
  private qi = -1;
  private centre = new THREE.Vector3(1e9, 0, 1e9);
  private next = new THREE.Matrix4();
  private basis = new THREE.Matrix4();
  private inv = new THREE.Matrix4();
  valid = false;

  constructor(private r: THREE.WebGLRenderer, private scene: THREE.Scene, dir: THREE.Vector3, readonly size = 1024, readonly half = 110) {
    this.maps = [depthTarget(size, true), depthTarget(size, true)];
    const c = this.cam;
    c.left = c.bottom = -half; c.right = c.top = half; c.near = 1; c.far = SHADOW_DEPTH;
    c.updateProjectionMatrix();
    this.basis.lookAt(dir, new THREE.Vector3(), Math.abs(dir.y) > 0.99 ? new THREE.Vector3(0, 0, 1) : new THREE.Vector3(0, 1, 0));
    this.inv.copy(this.basis).invert();
    c.quaternion.setFromRotationMatrix(this.basis);
  }

  get texture(): THREE.Texture { return this.maps[this.front].depthTexture!; }
  get texel() { return (this.half * 2) / this.size; }

  set(casters: Caster[]) { this.casters = casters; }

  private begin(x: number, y: number, z: number) {
    this.centre.set(x, y, z);
    // Snap to texels so edges hold still between redraws.
    tmp.set(x, y, z).applyMatrix4(this.inv);
    const t = this.texel * 8;
    tmp.x = Math.round(tmp.x / t) * t; tmp.y = Math.round(tmp.y / t) * t;
    const lx = tmp.x, ly = tmp.y;
    tmp.z += SHADOW_DEPTH * 0.6;
    this.cam.position.copy(tmp.applyMatrix4(this.basis));
    this.cam.updateMatrixWorld(true);
    this.next.multiplyMatrices(BIAS, this.cam.projectionMatrix).multiply(this.cam.matrixWorldInverse);
    this.queue.length = 0;
    for (const c of this.casters) {
      tmp.copy(c.c).applyMatrix4(this.inv);
      if (c.o.visible && Math.abs(tmp.x - lx) < this.half + c.r && Math.abs(tmp.y - ly) < this.half + c.r) this.queue.push(c);
    }
    this.qi = 0;
  }

  /** Draw the whole map now. */
  prime(x: number, y: number, z: number, guard: (on: boolean) => void) {
    this.begin(x, y, z);
    this.step(Infinity, guard);
  }

  update(x: number, y: number, z: number, guard: (on: boolean) => void) {
    const moved = Math.hypot(x - this.centre.x, z - this.centre.z);
    if (this.qi < 0) {
      if (moved < this.half * 0.3 && Math.abs(y - this.centre.y) < 80) return;
      this.begin(x, y, z);
    }
    this.step(moved > this.half ? Infinity : 60000, guard);
  }

  private step(budget: number, guard: (on: boolean) => void) {
    const first = this.qi === 0;
    let spent = 0;
    while (this.qi < this.queue.length && spent < budget) {
      const c = this.queue[this.qi++];
      spent += c.cost;
      this.slice.push(c.o);
    }
    guard(true);
    try { this.only.draw(this.r, this.scene, this.cam, this.maps[1 - this.front], this.slice, first); }
    finally { this.slice.length = 0; guard(false); }
    if (this.qi >= this.queue.length) {
      this.qi = -1; this.queue.length = 0;
      this.front = 1 - this.front;
      this.matrix.copy(this.next);
      this.valid = true;
    }
  }

  dispose() { for (const m of this.maps) dropTarget(m); this.casters = []; this.queue = []; }
}
