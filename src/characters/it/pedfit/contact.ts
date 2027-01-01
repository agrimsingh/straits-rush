/** Soft contact shadows under people, drawn with the program of the shade under plants so they add none of their own. */
import * as THREE from 'three';
import { contactMaterial } from '../../../world/vegetation/runtime/contact';
import { carryPoint } from '../../runtime/pose';

const W = 12;

export class Contact {
  readonly mesh: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>;
  private data: Float32Array;
  private buf: THREE.InstancedInterleavedBuffer;
  private p = new Float64Array(3);
  n = 0;

  constructor(readonly cap: number) {
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3));
    // The normal keeps this in the same program as the plants' own quad.
    g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0]), 3));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    this.data = new Float32Array(cap * W);
    this.buf = new THREE.InstancedInterleavedBuffer(this.data, W, 1).setUsage(THREE.DynamicDrawUsage);
    for (let k = 0; k < 3; k++) g.setAttribute(`vegI${k}`, new THREE.InterleavedBufferAttribute(this.buf, 4, k * 4));
    g.instanceCount = 0;
    const m = (this.mesh = new THREE.Mesh(g, contactMaterial()));
    m.name = 'characters-contact'; m.frustumCulled = false; m.matrixAutoUpdate = false; m.renderOrder = -1; m.visible = false;
    m.userData.perfLayer = 'crowds'; m.userData.noReflection = true;
  }

  begin() { this.n = 0; }

  /** A patch on ground sloping by (sx, sz), pulled toward the eye over whatever rests there. */
  patch(x: number, y: number, z: number, a: number, rx: number, rz: number, k: number, sx = 0, sz = 0, pull = 0) {
    if (this.n >= this.cap || k <= 0.01) return;
    const o = this.n++ * W, D = this.data;
    D[o] = x; D[o + 1] = y; D[o + 2] = z; D[o + 3] = k;
    D[o + 4] = Math.cos(a); D[o + 5] = Math.sin(a); D[o + 6] = rx; D[o + 7] = rz;
    D[o + 8] = 2; D[o + 9] = sx; D[o + 10] = sz; D[o + 11] = pull;
  }

  /** The patches FootShadows lays under a body. */
  add(P: Float32Array, x: number, y: number, z: number, h: number, s: number, alpha: number, body = false, indoor = 0) {
    const k = 1 + 0.3 * indoor, c = Math.cos(h), sn = Math.sin(h);
    const put = (lx: number, lz: number, rx: number, rz: number, a: number) => this.patch(x + (lx * c + lz * sn) * s, y, z + (-lx * sn + lz * c) * s, h, rx * s, rz * s, a * alpha);
    let mx = 0, mz = 0, down = 0, ws = 0;
    for (let f = 0; f < 2; f++) {
      carryPoint(P, f ? 17 : 13, f ? 0.09 : -0.09, 0, -0.06, this.p);
      const lift = Math.max(0, this.p[1]!), w = Math.max(0, 1 - lift / 0.15);
      mx += this.p[0]! * (0.15 + w); mz += this.p[2]! * (0.15 + w); ws += 0.15 + w; down = Math.max(down, w);
      put(this.p[0]!, this.p[2]!, 0.11 + 0.05 * indoor + lift * 0.4, 0.2 + 0.06 * indoor + lift * 0.4, 0.7 * k * w);
    }
    if (body) put(mx / ws, mz / ws, 0.45 + 0.12 * indoor, 0.45 + 0.12 * indoor, 0.6 * k * Math.max(0.5, down));
  }

  end() {
    this.mesh.geometry.instanceCount = this.n; this.mesh.visible = this.n > 0;
    if (this.n) { this.buf.clearUpdateRanges(); this.buf.addUpdateRange(0, this.n * W); this.buf.needsUpdate = true; }
    return this.n ? 1 : 0;
  }
  dispose() { this.mesh.removeFromParent(); this.mesh.geometry.dispose(); this.mesh.material.dispose(); }
}
