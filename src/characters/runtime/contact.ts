/** Soft contact shadows under each foot. */
import * as THREE from 'three';
import { carryPoint } from './pose';

export class FootShadows {
  readonly mesh: THREE.Mesh;
  private data: Float32Array; private attr: THREE.InstancedInterleavedBuffer; private geo: THREE.InstancedBufferGeometry;
  private p = new Float64Array(3);
  n = 0;
  constructor(readonly cap: number) {
    const g = (this.geo = new THREE.InstancedBufferGeometry());
    g.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, -1, 1, 0, -1, 1, 0, 1, -1, 0, 1], 3));
    g.setIndex([0, 2, 1, 0, 3, 2]);
    this.data = new Float32Array(cap * 8);
    this.attr = new THREE.InstancedInterleavedBuffer(this.data, 8, 1).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('fA', new THREE.InterleavedBufferAttribute(this.attr, 4, 0));
    g.setAttribute('fB', new THREE.InterleavedBufferAttribute(this.attr, 4, 4));
    g.instanceCount = 0;
    const m = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, fog: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -6,
      vertexShader: `attribute vec4 fA; attribute vec4 fB; varying vec3 vF;
void main(){ vec2 q = position.xz * fB.xy; float c = cos(fA.w), s = sin(fA.w);
vF = vec3(position.xz, fB.z); gl_Position = projectionMatrix * modelViewMatrix * vec4(fA.xyz + vec3(q.x*c + q.y*s, 0.014, -q.x*s + q.y*c), 1.0); }`,
      fragmentShader: 'varying vec3 vF; void main(){ float d = clamp(1.0 - length(vF.xy), 0.0, 1.0); gl_FragColor = vec4(0.0, 0.0, 0.0, min(1.0, d * d * (3.0 - 2.0 * d) * vF.z)); }',
    });
    this.mesh = new THREE.Mesh(g, m);
    this.mesh.name = 'characters-contact'; this.mesh.frustumCulled = false; this.mesh.renderOrder = -1; this.mesh.visible = false;
    this.mesh.userData.perfLayer = 'crowds';
  }
  begin() { this.n = 0; }
  add(P: Float32Array, x: number, y: number, z: number, h: number, s: number, alpha: number, body = false, indoor = 0) {
    // Indoors there is no sun shadow, so contact darkening carries the figure's weight.
    const k = 1 + 0.3 * indoor;
    const c = Math.cos(h), sn = Math.sin(h);
    const put = (lx: number, lz: number, rx: number, rz: number, a: number) => {
      if (this.n >= this.cap || a <= 0.01) return;
      const o = this.n++ * 8, D = this.data;
      D[o] = x + (lx * c + lz * sn) * s; D[o + 1] = y; D[o + 2] = z + (-lx * sn + lz * c) * s; D[o + 3] = h;
      D[o + 4] = rx * s; D[o + 5] = rz * s; D[o + 6] = a * alpha;
    };
    let mx = 0, mz = 0, down = 0, ws = 0;
    for (let f = 0; f < 2; f++) {
      carryPoint(P, f ? 17 : 13, f ? 0.09 : -0.09, 0, -0.06, this.p);
      const lift = Math.max(0, this.p[1]!), w = Math.max(0, 1 - lift / 0.15);
      mx += this.p[0]! * (0.15 + w); mz += this.p[2]! * (0.15 + w); ws += 0.15 + w; down = Math.max(down, w);
      put(this.p[0]!, this.p[2]!, 0.11 + 0.05 * indoor + lift * 0.4, 0.2 + 0.06 * indoor + lift * 0.4, 0.7 * k * w);
    }
    if (body) put(mx / ws, mz / ws, 0.45 + 0.12 * indoor, 0.45 + 0.12 * indoor, 0.6 * k * Math.max(0.5, down));
  }
  end() { this.geo.instanceCount = this.n; this.mesh.visible = this.n > 0; if (this.n) this.attr.needsUpdate = true; return this.n ? 1 : 0; }
  dispose() { this.mesh.removeFromParent(); this.geo.dispose(); (this.mesh.material as THREE.Material).dispose(); }
}
