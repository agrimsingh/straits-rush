import * as THREE from 'three';
import { FootprintShadows, castOnlyAloft, type ContactMap } from '../hero/heroa/shadow';
import { FIT } from './fit';
import { injectChunk, patchMaterial } from './renderBridge';

/** Half extents of the shadow quad in metres. */
const HX = 1.25, HZ = 1.45;

/**
 * Ambient occlusion under every kart in one instanced draw: a soft pool beneath the chassis and a
 * tighter one around each tyre. Instance colour carries (strength, spread).
 */
export class ContactShadows {
  readonly mesh: THREE.InstancedMesh;
  private c = new THREE.Color();
  private foot: FootprintShadows | null = null;
  private footed = new Map<number, { root?: THREE.Object3D; aloft?: boolean }>();
  /** Give vehicle `i` a baked footprint in place of the generic pool. */
  useFootprint(i: number, map: ContactMap | undefined, root?: THREE.Object3D) {
    if (!map) return;
    if (!this.foot) { this.foot = new FootprintShadows(this.mesh.instanceMatrix.count, map); this.mesh.add(this.foot.mesh); }
    this.footed.set(i, { root });
  }
  constructor(n: number) {
    const g = new THREE.PlaneGeometry(HX * 2, HZ * 2).rotateX(-Math.PI / 2);
    const mat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4, fog: false });
    const wx = (FIT.trackWidth / 2).toFixed(3), wz = (FIT.wheelbase / 2).toFixed(3);
    patchMaterial(mat, { id: 'veh-contact', apply: (sh) => {
      sh.vertexShader = 'varying vec2 vContact;\n' + injectChunk(sh.vertexShader, 'begin_vertex', 'vContact = position.xz;');
      sh.fragmentShader = 'varying vec2 vContact;\n' + injectChunk(sh.fragmentShader, 'color_fragment', `
{
  vec2 q = abs(vContact);
  float k = vColor.r, sp = vColor.g;
  float body = length(max(q - vec2(0.3, 0.55), 0.0));
  float tyre = length(max(abs(q - vec2(${wx}, ${wz})) - vec2(0.11, 0.15), 0.0));
  float a = 0.88 * (1.0 - smoothstep(0.1, 0.75, body));
  // Dense core beneath the chassis and at each contact patch.
  float core = 0.6 * (1.0 - sp) * (1.0 - smoothstep(0.0, 0.3, length(max(q - vec2(0.36, 0.78), 0.0))));
  float t = (1.0 - sp) * max(0.97 * (1.0 - smoothstep(0.02, 0.14, tyre)), 0.85 * (1.0 - smoothstep(0.0, 0.32, tyre)));
  diffuseColor = vec4(0.0, 0.0, 0.0, (1.0 - (1.0 - a) * (1.0 - core) * (1.0 - t)) * k);
}`);
    } });
    this.mesh = new THREE.InstancedMesh(g, mat, n);
    this.mesh.setColorAt(0, this.c);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 1;
    this.mesh.name = 'contactshadow';
    this.mesh.userData.perfLayer = 'vehicles';
    this.mesh.userData.noReflection = true;
  }
  /** `air` is the height of the tyres above the ground. */
  set(i: number, m: THREE.Matrix4, air: number, on: boolean) {
    const f = this.footed.get(i);
    if (this.foot && f) {
      const aloft = !on || air > 0.4;
      if (f.root && (aloft !== f.aloft || !aloft)) { castOnlyAloft(f.root, aloft); f.aloft = aloft; }
      this.foot.set(i, m, air, on); this.mesh.setMatrixAt(i, ZERO); return;
    }
    const k = on ? 1 - THREE.MathUtils.smoothstep(air, 0.05, 1.2) : 0;
    this.mesh.setMatrixAt(i, k > 0.005 ? m : ZERO);
    this.mesh.setColorAt(i, this.c.setRGB(k, Math.min(1, air / 0.6), 0));
  }
  /** Clear every shadow and hand casting back to the karts. */
  hide() {
    for (let i = 0; i < this.mesh.instanceMatrix.count; i++) this.set(i, ZERO, 0, false);
    this.flush();
  }
  flush() { this.foot?.flush(); this.mesh.instanceMatrix.needsUpdate = true; this.mesh.instanceColor!.needsUpdate = true; }
  dispose() { this.foot?.dispose(); this.mesh.removeFromParent(); this.mesh.geometry.dispose(); (this.mesh.material as THREE.Material).dispose(); this.mesh.dispose(); }
}
const ZERO = new THREE.Matrix4().makeScale(0, 0, 0);
