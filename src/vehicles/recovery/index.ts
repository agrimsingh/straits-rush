/** Skip, the flying harbour tug that recovers fallen karts. */
import * as THREE from 'three';
import { liveEnv } from '../core/renderBridge';
import type { VehicleEnv } from '../core/types';
import { CORNER, HOIST, HOISTS, HULL, REST_CLAMPS, REST_CORNERS, ROTORS, ROTOR_R, SWIVEL_Y, buildSkip } from './geometry';
import type { Builder, V } from './kit';
import { bodyMaterial, fxGeometry, fxMaterial, look } from './material';

export interface RecoveryModel {
  readonly object: THREE.Object3D;
  update?(dt: number, t: number): void;
  dispose?(): void;
}

let cache: { geo: THREE.BufferGeometry; body: number; fx: THREE.BufferGeometry } | null = null;

/** Cheap analytic occlusion: creases around the deck, superstructure, ducts and undersides. */
function shade(b: Builder) {
  for (let i = 0; i < b.pos.length / 3; i++) {
    if (b.si[i * 4] !== 0) continue;
    const x = b.pos[i * 3], y = b.pos[i * 3 + 1], z = b.pos[i * 3 + 2], ny = b.nrm[i * 3 + 1];
    let ao = 0.72 + 0.28 * (ny * 0.5 + 0.5);
    // gap between deck and house
    const house = Math.max(Math.abs(x) - 0.28, Math.abs(z - HULL.z - 0.12) - 0.4);
    if (y < 0.26 && y > 0.05) ao *= 0.65 + 0.35 * Math.max(THREE.MathUtils.smoothstep(house, 0, 0.12), THREE.MathUtils.smoothstep(y, 0.13, 0.24) * 0.8);
    // under the wheelhouse eaves
    if (y > 0.41 && y < 0.47 && Math.abs(x) < 0.3 && Math.abs(z - HULL.z) < 0.32) ao *= 0.75;
    for (const [rx, ry, rz] of ROTORS) {
      const d = Math.hypot(x - rx, z - rz);
      if (Math.abs(y - ry) < 0.2 && d < ROTOR_R + 0.01) ao *= 0.62;
      else if (d < ROTOR_R + 0.12 && Math.abs(y - ry) < 0.15 && Math.abs(x) < Math.abs(rx) - 0.1) ao *= 0.85;
    }
    b.col[i * 4 + 3] = Math.round(THREE.MathUtils.clamp(ao, 0.3, 1) * 255);
  }
}

function assets() {
  if (cache) return cache;
  const { b, body } = buildSkip();
  shade(b);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(b.pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(b.nrm, 3));
  g.setAttribute('sCol', new THREE.Uint8BufferAttribute(b.col, 4, true));
  g.setAttribute('sSrf', new THREE.Uint8BufferAttribute(b.srf, 4, true));
  g.setAttribute('sDec', new THREE.Float32BufferAttribute(b.dec, 2));
  g.setAttribute('skinIndex', new THREE.Uint8BufferAttribute(b.si, 4));
  g.setAttribute('skinWeight', new THREE.Uint8BufferAttribute(b.sw, 4, true));
  g.setIndex(b.idx);
  g.userData.shared = true;
  return (cache = { geo: g, body, fx: fxGeometry() });
}

/** Keep lamps and beacon in step with scene exposure. */
export function syncLook(night: number, studio = false) {
  const le = studio ? null : liveEnv();
  const ex = le ? Math.max(1, le.baseExposure ?? 1) : 1;
  look.value.set(1 / Math.pow(ex, 0.8), le ? le.night ?? night : night, 0, 0);
}

const tmp = new THREE.Vector3(), inv = new THREE.Matrix4(), lq = new THREE.Quaternion(), tmpq = new THREE.Quaternion(), binv = new THREE.Matrix4();

export interface Mood { droop: number; joy: number; wink: number; gazeX: number; gazeY: number; gain: number; effort: number }

/** One pooled Skip. `body` carries hull attitude; hoist parts are placed in world space. */
export class SkipModel implements RecoveryModel {
  readonly object = new THREE.Group();
  /** Hull pivot; rotate or offset this freely. */
  readonly body: THREE.Bone;
  readonly mood: Mood = { droop: 0, joy: 0.15, wink: 0, gazeX: 0, gazeY: 0, gain: 1, effort: 0 };
  private cur: Mood = { droop: 0, joy: 0.15, wink: 0, gazeX: 0, gazeY: 0, gain: 1, effort: 0 };
  showBeams = true;
  private bones: THREE.Bone[] = [];
  private skeleton: THREE.Skeleton;
  private mesh: THREE.SkinnedMesh;
  private fx: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private data: number[];
  private spin = 0; private sweep = 0;
  private bodyCount: number;
  phase = 0;

  constructor(env?: Partial<VehicleEnv>) {
    const a = assets();
    this.bodyCount = a.body;
    const rest: V[] = [[0, 0, 0], ...REST_CORNERS, ...REST_CLAMPS, ...HOISTS];
    const inv0: THREE.Matrix4[] = [];
    rest.forEach((p, i) => {
      const b = new THREE.Bone(); b.position.set(...p); this.bones.push(b);
      (i >= HOIST ? this.bones[0] : this.object).add(b);
      inv0.push(new THREE.Matrix4().makeTranslation(-p[0], -p[1], -p[2]));
    });
    this.body = this.bones[0];
    this.body.rotation.order = 'YXZ';
    const data = new THREE.Bone(); this.data = data.matrixWorld.elements as unknown as number[]; this.data.fill(0);
    this.skeleton = new THREE.Skeleton([...this.bones, data], [...inv0, new THREE.Matrix4()]);
    const g = new THREE.BufferGeometry();
    // Share buffers but keep a draw range per instance.
    for (const k in a.geo.attributes) g.setAttribute(k, a.geo.attributes[k]);
    g.setIndex(a.geo.index);
    this.mesh = new THREE.SkinnedMesh(g, bodyMaterial(env?.materials));
    this.mesh.name = 'skip-body';
    this.mesh.bind(this.skeleton, new THREE.Matrix4());
    this.mesh.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1.4);
    this.mesh.castShadow = this.mesh.receiveShadow = true;
    this.fx = new THREE.Mesh(a.fx, fxMaterial());
    this.fx.name = 'skip-fx'; this.fx.frustumCulled = false; this.fx.renderOrder = 2; this.fx.userData.noFrame = true;
    this.body.add(this.fx);
    this.object.add(this.mesh);
    this.object.name = 'skip';
    this.object.userData.perfLayer = 'vehicles';
    this.stow();
    if (!liveEnv() || env?.studio) syncLook(env?.env?.night ?? 0, !!env?.studio);
    this.update(0, 0);
  }

  setShadow(on: boolean) { this.mesh.castShadow = on; }

  stow() {
    if (this.mesh.geometry.drawRange.count === this.bodyCount) return;
    this.mesh.geometry.setDrawRange(0, this.bodyCount); this.mesh.boundingSphere!.radius = 1.4;
    // Fold the hidden rig inside the hull so vertex-sampled bounds stay tight.
    for (let i = CORNER; i < HOIST; i++) { this.bones[i].position.set(0, 0, 0); this.bones[i].scale.setScalar(0.001); }
  }

  /** Place the spreader corners and clamps, in the space of `object`'s parent. Call after posing `object` and `body`. */
  rig(corners: readonly THREE.Vector3[], clamps: readonly THREE.Vector3[], q: THREE.Quaternion, extension: number, cornerQ = q) {
    this.mesh.geometry.setDrawRange(0, Infinity);
    this.object.updateMatrix();
    this.body.updateMatrix();
    inv.copy(this.object.matrix).invert();
    lq.copy(this.object.quaternion).invert();
    let reach = 1.4;
    // The swivel under the keel follows the spreader, so lines stay untwisted whichever way the hull faces.
    binv.copy(this.body.matrix).invert();
    for (let i = 0; i < 4; i++) {
      const h = HOISTS[i];
      const p = this.bones[HOIST + i].position.set(h[0], 0, h[2] - HULL.z).applyQuaternion(tmpq.copy(lq).multiply(cornerQ));
      const len = Math.hypot(p.x, p.z) || 1, rad = Math.hypot(h[0], h[2] - HULL.z) / len;
      p.set(p.x * rad, SWIVEL_Y - 0.008, HULL.z + p.z * rad).applyMatrix4(binv);
    }
    for (let i = 0; i < 8; i++) {
      const b = this.bones[CORNER + i], upper = i < 4;
      b.position.copy(upper ? corners[i] : clamps[i - 4]).applyMatrix4(inv);
      // At zero extension the rig folds up into the keel.
      if (extension < 1) {
        tmp.copy(this.bones[HOIST + (i & 3)].position).applyMatrix4(this.body.matrix);
        b.position.lerpVectors(tmp, b.position, extension);
      }
      b.scale.setScalar(Math.max(0.001, Math.min(1, extension * 4)));
      b.quaternion.copy(lq).multiply(upper ? cornerQ : q);
      reach = Math.max(reach, b.position.length() + 0.3);
    }
    this.mesh.boundingSphere!.radius = reach;
  }

  update(dt: number, t: number) {
    const k = dt > 0 ? 1 - Math.exp(-dt * 14) : 1, c = this.cur, m = this.mood;
    for (const key in m) c[key as keyof Mood] += (m[key as keyof Mood] - c[key as keyof Mood]) * k;
    const tt = t + this.phase;
    this.spin = (this.spin + dt * (23 + c.effort * 8)) % (Math.PI * 200);
    if (dt === 0) this.sweep = tt * 9; else this.sweep = (this.sweep + dt * 9) % (Math.PI * 2);
    const cyc = (tt % 3.3) - 2.9, blink = Math.max(0, 1 - Math.abs(cyc) / 0.09);
    const d = this.data, cs = Math.cos(this.sweep), sn = Math.sin(this.sweep);
    d[0] = Math.min(1, blink * 1.3); d[1] = c.droop; d[2] = c.joy; d[3] = c.gain;
    d[4] = cs; d[5] = sn; d[6] = c.gazeX; d[7] = c.gazeY; d[8] = c.wink;
    (this.fx.material.uniforms.sSpin.value as THREE.Vector4).set(cs, sn, this.spin, this.showBeams ? 1 : 0);
  }

  /** Triangles including the hoist rig. */
  stats() { const g = this.mesh.geometry; return { triangles: (g.index!.count + this.fx.geometry.index!.count) / 3, hull: this.bodyCount / 3, draws: 2 }; }

  dispose() { this.object.removeFromParent(); this.skeleton.dispose(); this.fx.material.dispose(); }
}

/** A Skip centred on the origin with its hoist stowed. */
export function createRecoveryModel(env?: Partial<VehicleEnv>): RecoveryModel {
  const m = new SkipModel(env);
  // The standalone model is used for icons, where long beams would only clutter the frame.
  m.showBeams = false; m.mood.joy = 0.35; m.update(0, 1);
  return m;
}
