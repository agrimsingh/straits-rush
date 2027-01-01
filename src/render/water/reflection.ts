import {
  HalfFloatType, LinearFilter, LinearMipmapLinearFilter, Matrix4, PerspectiveCamera, Plane, Sphere, Vector3, Vector4, WebGLRenderTarget,
} from 'three';
import type { Camera, Material, Mesh, Object3D, Scene, WebGLRenderer, InstancedMesh, BatchedMesh } from 'three';
import { setSecondaryPass } from '../lighting/shared';

const UP = new Vector3(0, 1, 0);

interface Candidate { obj: Object3D; radius: number; center: Vector3; always: boolean }

// Layers that cost far more in the mirror pass than they add. Boats stay: they sit on the water.
const SKIP_LAYERS = new Set(['vehicles', 'fx', 'crowds']);
const SKIP_NAMES = /^(vegetation-(outer|casters)|veg-grass|marine-(wakes|glows)|roads:(prop|signals|furniture|.*:(flat|near))|trackside-(road|overlay|decal|detail|fence|sign)-)/;
const skipLayer = (o: Object3D): boolean =>
  SKIP_LAYERS.has(o.userData.perfLayer) || SKIP_NAMES.test(o.name) || (o.parent?.userData.perfLayer === 'traffic' && o.name !== 'marine');

const optedOut = (o: Object3D, lean: boolean): boolean =>
  o.userData.reflection === false || o.userData.noReflection === true || (lean && o.userData.reflection !== true && skipLayer(o));

/** Whether an object or any ancestor is left out of the mirror pass. */
export function excluded(o: Object3D, lean: boolean): boolean {
  for (let p: Object3D | null = o; p; p = p.parent) if (optedOut(p, lean)) return true;
  return false;
}

/** Shared mirrored-camera pass for one water level. */
export class PlanarReflection {
  readonly camera = new PerspectiveCamera();
  /** World position -> reflection texture coordinates (after dividing by w). */
  readonly matrix = new Matrix4();
  target: WebGLRenderTarget | null = null;
  level = 1;
  valid = false;
  hiddenCount = 0;

  private candidates: Candidate[] = [];
  private hidden: Object3D[] = [];
  private sinceScan = Infinity;
  private lean = false;
  private verdicts = new WeakMap<Object3D, boolean>();
  private scannedChildren = -1;
  private readonly pos = new Vector3();
  private readonly fwd = new Vector3();
  private readonly up = new Vector3();
  private readonly plane = new Plane();
  private readonly clip = new Vector4();
  private readonly q = new Vector4();
  private readonly sphere = new Sphere();
  readonly lastCam = new Vector3();
  readonly lastFwd = new Vector3();

  ensureTarget(w: number, h: number, msaa: number): WebGLRenderTarget {
    w = Math.max(64, Math.round(w)); h = Math.max(64, Math.round(h));
    if (this.target && (this.target.samples !== msaa)) { this.target.dispose(); this.target = null; this.valid = false; }
    if (!this.target) {
      this.target = new WebGLRenderTarget(w, h, {
        type: HalfFloatType, samples: msaa, generateMipmaps: true, minFilter: LinearMipmapLinearFilter, magFilter: LinearFilter, depthBuffer: true,
      });
      this.target.texture.name = 'water-reflection';
      this.target.texture.anisotropy = 8;
    } else if (this.target.width !== w || this.target.height !== h) {
      this.target.setSize(w, h);
      this.valid = false;
    }
    return this.target;
  }

  /** Cache small or opted-out objects. Rescanning is throttled because scenes can be large. */
  private scan(scene: Scene, skip: (o: Object3D) => boolean, lean: boolean): void {
    this.lean = lean;
    this.verdicts = new WeakMap();
    this.candidates = [];
    this.sinceScan = 0;
    this.scannedChildren = scene.children.length;
    const visit = (o: Object3D) => {
      if (skip(o)) return;
      if (optedOut(o, lean)) {
        this.candidates.push({ obj: o, radius: 0, center: new Vector3(), always: true });
        return;
      }
      const m = o as Mesh & { isPoints?: boolean; isLine?: boolean };
      if (m.isPoints || m.isLine) {
        this.candidates.push({ obj: o, radius: 0, center: new Vector3(), always: true });
      } else if (m.isMesh && m.geometry && m.frustumCulled && o.userData.reflection !== true) {
        const g = m.geometry;
        if (!g.boundingSphere) g.computeBoundingSphere();
        let s = g.boundingSphere;
        const inst = m as unknown as InstancedMesh;
        const batch = m as unknown as BatchedMesh;
        if (batch.isBatchedMesh) s = null;
        else if (inst.isInstancedMesh) {
          if (!inst.boundingSphere) inst.computeBoundingSphere();
          s = inst.boundingSphere;
        }
        if (s && Number.isFinite(s.radius)) {
          this.sphere.copy(s).applyMatrix4(m.matrixWorld);
          if (this.sphere.radius < 12) this.candidates.push({ obj: o, radius: this.sphere.radius, center: this.sphere.center.clone(), always: false });
        }
      }
      for (const c of o.children) visit(c);
    };
    for (const c of scene.children) visit(c);
  }

  render(renderer: WebGLRenderer, scene: Scene, cam: PerspectiveCamera, level: number, cull: number, water: Iterable<Object3D>, mats: Iterable<unknown>, skip: (o: Object3D) => boolean, lean = false): void {
    const target = this.target;
    if (!target) return;
    this.sinceScan++;
    if (lean !== this.lean || this.sinceScan > 240 || (this.sinceScan > 30 && this.scannedChildren !== scene.children.length)) this.scan(scene, skip, lean);

    const rc = this.camera;
    cam.updateMatrixWorld();
    this.pos.setFromMatrixPosition(cam.matrixWorld);
    this.fwd.set(0, 0, -1).transformDirection(cam.matrixWorld);
    this.up.set(0, 1, 0).transformDirection(cam.matrixWorld);
    this.lastCam.copy(this.pos); this.lastFwd.copy(this.fwd);

    rc.position.set(this.pos.x, 2 * level - this.pos.y, this.pos.z);
    rc.up.set(this.up.x, -this.up.y, this.up.z);
    rc.lookAt(rc.position.x + this.fwd.x, rc.position.y - this.fwd.y, rc.position.z + this.fwd.z);
    rc.near = cam.near; rc.far = cam.far; rc.fov = cam.fov; rc.aspect = cam.aspect;
    rc.layers.mask = cam.layers.mask;
    rc.updateMatrixWorld();

    const e = rc.projectionMatrix.copy(cam.projectionMatrix).elements;
    // Widen the frustum slightly so distorted and stretched lookups have real content.
    const pad = 0.88;
    e[0]! *= pad; e[5]! *= pad;
    e[8]! *= -pad; e[9]! *= pad; e[12]! *= -1;

    this.matrix.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(rc.projectionMatrix).multiply(rc.matrixWorldInverse);

    // Oblique near plane (Lengyel) so nothing below the surface leaks into the reflection.
    if (!(cam as Camera & { reversedDepth?: boolean }).reversedDepth) {
      this.plane.setFromNormalAndCoplanarPoint(UP, this.fwd.set(0, level - 0.05, 0)).applyMatrix4(rc.matrixWorldInverse);
      const c = this.clip.set(this.plane.normal.x, this.plane.normal.y, this.plane.normal.z, this.plane.constant);
      this.q.set((Math.sign(c.x) + e[8]!) / e[0]!, (Math.sign(c.y) + e[9]!) / e[5]!, -1, (1 + e[10]!) / e[14]!);
      c.multiplyScalar(2 / c.dot(this.q));
      e[2] = c.x; e[6] = c.y; e[10] = c.z + 1; e[14] = c.w;
    }
    rc.projectionMatrixInverse.copy(rc.projectionMatrix).invert();

    this.hidden.length = 0;
    const hide = (o: Object3D) => { if (o.visible) { o.visible = false; this.hidden.push(o); } };
    for (const o of water) hide(o);
    const k = cull * 2 * (cam.projectionMatrix.elements[5]! ? 1 / cam.projectionMatrix.elements[5]! : 0.5);
    for (const c of this.candidates) {
      if (c.always) { hide(c.obj); continue; }
      if (c.radius < k * c.center.distanceTo(this.pos)) hide(c.obj);
    }
    this.hiddenCount = this.hidden.length;

    const prevTarget = renderer.getRenderTarget();
    const prevShadow = renderer.shadowMap.autoUpdate;
    const prevNeeds = renderer.shadowMap.needsUpdate;
    const prevXr = renderer.xr.enabled;
    renderer.shadowMap.autoUpdate = false;
    renderer.shadowMap.needsUpdate = false;
    renderer.xr.enabled = false;
    for (const m of mats) (m as Material).visible = false;
    // Content streamed in since the last scan is filtered as it is drawn.
    const direct = renderer.renderBufferDirect, verdicts = this.verdicts;
    if (direct) renderer.renderBufferDirect = (c, s, g, m, o, grp) => {
      let out = verdicts.get(o);
      if (out === undefined) verdicts.set(o, (out = excluded(o, lean)));
      if (!out) direct.call(renderer, c, s, g, m, o, grp);
    };
    setSecondaryPass(true);
    try {
      renderer.setRenderTarget(target);
      renderer.state.buffers.depth.setMask(true);
      if (!renderer.autoClear) renderer.clear();
      renderer.render(scene, rc);
    } finally {
      setSecondaryPass(false);
      if (direct) renderer.renderBufferDirect = direct;
      for (const m of mats) (m as Material).visible = true;
      renderer.shadowMap.autoUpdate = prevShadow;
      renderer.shadowMap.needsUpdate = prevNeeds;
      renderer.xr.enabled = prevXr;
      renderer.setRenderTarget(prevTarget);
      for (const o of this.hidden) o.visible = true;
      this.hidden.length = 0;
    }
    this.level = level;
    // A paced loading frame may have left draws out; redraw on the next frame.
    this.valid = !(target.texture.userData.partial); target.texture.userData.partial = false;
  }

  /** Let go of the objects found by the last scan, which may belong to a finished race. The next render scans again. */
  forget(): void {
    this.candidates = [];
    this.sinceScan = Infinity;
  }

  dispose(): void {
    this.forget();
    this.target?.dispose();
    this.target = null;
    this.valid = false;
  }
}
