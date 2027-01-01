/** Soft contact shade on the ground around the trunks of nearby trees, in one instanced draw. */
import { InstancedBufferAttribute, InstancedBufferGeometry, Mesh, PlaneGeometry, ShaderMaterial } from 'three';
import type { AtlasManifest } from '../core/model';
import { vegEnv } from '../core/env';
import type { VegField } from './field';

const MAX = 64, RANGE = 70, STEP = 8;

/** Strength from the optional `hero.contact` of a manifest; 0 leaves the species without it. */
export function contactOf(m: AtlasManifest | undefined): number {
  const v = (m as (AtlasManifest & { hero?: { contact?: number } }) | undefined)?.hero?.contact;
  return typeof v === 'number' && isFinite(v) ? Math.min(2, Math.max(0, v)) : 0;
}

export class TrunkContact {
  readonly mesh: Mesh<InstancedBufferGeometry, ShaderMaterial>;
  private at = new InstancedBufferAttribute(new Float32Array(MAX * 4), 4);
  private k = new InstancedBufferAttribute(new Float32Array(MAX), 1);
  private x = Infinity; private z = Infinity; private key = '';

  constructor(private field: VegField, private strength: Record<string, number>) {
    const quad = new PlaneGeometry(2, 2).rotateX(-Math.PI / 2);
    const g = new InstancedBufferGeometry();
    g.index = quad.index; g.setAttribute('position', quad.attributes.position);
    g.setAttribute('cAt', this.at); g.setAttribute('cK', this.k); g.instanceCount = 0;
    const mat = new ShaderMaterial({
      transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4,
      uniforms: { cCam: { value: [0, 0] }, cGain: { value: 1 } },
      vertexShader: `attribute vec4 cAt; attribute float cK; uniform vec2 cCam; varying vec2 vQ; varying float vK;
void main() {
  vQ = position.xz;
  vK = cK * (1.0 - smoothstep(${(RANGE * 0.6).toFixed(1)}, ${(RANGE - STEP).toFixed(1)}, distance(cAt.xz, cCam)));
  gl_Position = projectionMatrix * viewMatrix * vec4(cAt.xyz + position * cAt.w + vec3(0.0, 0.06, 0.0), 1.0);
}`,
      fragmentShader: `uniform float cGain; varying vec2 vQ; varying float vK;
void main() {
  float r = length(vQ);
  // Tight shade at the root flare inside a wider, fainter pool.
  float a = 0.5 * (1.0 - smoothstep(0.25, 0.6, r)) + 0.22 * (1.0 - smoothstep(0.3, 1.0, r));
  gl_FragColor = vec4(0.0, 0.0, 0.0, min(a * vK * cGain, 0.8));
}`,
    });
    this.mesh = new Mesh(g, mat);
    this.mesh.name = 'contactshadow-trees';
    this.mesh.frustumCulled = false; this.mesh.matrixAutoUpdate = false; this.mesh.renderOrder = 1;
    this.mesh.userData.noReflection = true; mat.userData.srAdopted = true;
  }

  update(x: number, z: number) {
    const u = this.mesh.material.uniforms;
    u.cCam.value = [x, z]; u.cGain.value = 1 - 0.5 * vegEnv.night;
    const key = `${this.field.layout}/${this.field.version}`;
    if (key === this.key && Math.hypot(x - this.x, z - this.z) < STEP) return;
    this.x = x; this.z = z; this.key = key;
    const near = this.field.trunksNear(x, z, RANGE, true).filter((t) => this.strength[t.species])
      .sort((a, b) => Math.hypot(a.x - x, a.z - z) - Math.hypot(b.x - x, b.z - z)).slice(0, MAX);
    near.forEach((t, i) => { this.at.setXYZW(i, t.x, t.y, t.z, Math.max(1, t.radius * 8)); this.k.setX(i, this.strength[t.species]); });
    this.at.needsUpdate = this.k.needsUpdate = true;
    this.mesh.geometry.instanceCount = near.length;
  }

  dispose() { this.mesh.removeFromParent(); this.mesh.geometry.dispose(); this.mesh.material.dispose(); }
}
