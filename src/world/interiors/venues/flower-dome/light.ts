import * as THREE from 'three';
import { FD } from '../../../landmarks/flower-dome-cloud-forest/shape';
import { G, type Field } from './field';
import { LIFT } from './frame';
import type { Species } from './plants';
import type { World } from './scene';
import { LAMP_MAX, type Uniforms } from './shaders';
import { clamp, mix } from './util';

const tex = (d: Uint8Array, w: number, h: number) => { const t = new THREE.DataTexture(d, w, h); t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true; return t; };

/** Plan maps of occlusion and baked garden lighting. */
export function* bakeLight(f: Field, W: World, species: Species[]) {
  const w = 256, h = 168, sx = ((G.nx - 1) * G.s) / w, sz = ((G.nz - 1) * G.s) / h, n = w * h;
  const H = new Float32Array(n), C = new Float32Array(n), K = new Float32Array(n);
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) H[j * w + i] = f.ground(G.x0 + (i + 0.5) * sx, G.z0 + (j + 0.5) * sz);
  yield;
  const S = new Map(species.map((s) => [s.id, s]));
  const splat = (x: number, z: number, R: number, fn: (k: number, q: number) => void) => {
    const i0 = Math.max(0, Math.floor((x - R - G.x0) / sx)), i1 = Math.min(w - 1, Math.ceil((x + R - G.x0) / sx)), j0 = Math.max(0, Math.floor((z - R - G.z0) / sz)), j1 = Math.min(h - 1, Math.ceil((z + R - G.z0) / sz));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const q = Math.hypot(G.x0 + (i + 0.5) * sx - x, G.z0 + (j + 0.5) * sz - z) / R; if (q < 1) fn(j * w + i, q); }
  };
  let c = 0;
  for (const p of W.inst) {
    const s = S.get(p.sp)!;
    if (s.cast) splat(p.x, p.z, s.r * p.s * 1.1 + 1, (k, q) => { C[k] += (1 - q * q) * 0.35; });
    else if (s.h > 0.7) splat(p.x, p.z, s.r * p.s + 0.4, (k, q) => { K[k] += (1 - q) * 0.25; });
    if (++c % 1500 === 0) yield;
  }
  const O = new Uint8Array(n * 4);
  for (let j = 0; j < h; j++) {
    if (j % 12 === 11) yield;
    for (let i = 0; i < w; i++) {
      const k = j * w + i; let occ = 0, near = 0;
      for (let a = 0; a < 8; a++) {
        const dx = Math.cos(a * 0.785), dz = Math.sin(a * 0.785); let m = 0;
        for (const d of [1.5, 3, 6, 10]) {
          const q = clamp(Math.round(j + dz * d), 0, h - 1) * w + clamp(Math.round(i + dx * d), 0, w - 1), e = (H[q] - H[k]) / (d * sx);
          if (e > m) m = e; if (d === 1.5 && e > 0.3) near += 0.12;
        }
        occ += m / Math.sqrt(1 + m * m);
      }
      O[k * 4] = clamp(H[k] / 16) * 255;
      O[k * 4 + 1] = clamp(1 - occ / 8 * 0.6 - Math.min(0.22, C[k]), 0.6) * 255;
      O[k * 4 + 2] = clamp(1 - near * 0.7 - Math.min(0.25, K[k]), 0.55) * 255;
      O[k * 4 + 3] = clamp(C[k]) * 255;
    }
  }
  const L = new Float32Array(n * 4);
  for (const l of W.lamps) { if (++c % 40 === 0) yield; splat(l.x, l.z, l.r, (k, q) => {
    const v = l.i * (1 - q * q) ** 3 * clamp(1.5 - Math.abs(H[k] - l.y) / 3);
    L[k * 4] += l.c[0] * v; L[k * 4 + 1] += l.c[1] * v; L[k * 4 + 2] += l.c[2] * v; L[k * 4 + 3] += l.up * v;
  }); }
  const D = new Uint8Array(n * 4);
  for (let k = 0; k < n; k++) {
    const m = Math.max(L[k * 4], 1e-4), soft = 1 / (1 + m / 4);
    for (let i = 0; i < 3; i++) D[k * 4 + i] = Math.sqrt(clamp((L[k * 4 + i] * soft * 1.6) / LAMP_MAX)) * 255;
    D[k * 4 + 3] = clamp(L[k * 4 + 3] / m) * 255;
  }
  return { occ: tex(O, w, h), lamp: tex(D, w, h) };
}

/** Ribs of the shell, so sunlight arrives striped by the structure. */
function ribs() {
  const P: number[] = [];
  const quad = (a: number[], b: number[], c: number[], d: number[]) => { for (const p of [a, b, c, a, c, d]) P.push(p[0], p[1] - LIFT, p[2]); };
  for (const a of FD.arches) {
    const sx = -a.c.d[1] * 0.6, sz = a.c.d[0] * 0.6;
    for (let i = 0; i < a.pts.length - 8; i += 8) {
      const p = FD.onArch(a, a.pts[i].s, a.pts[i].y), q = FD.onArch(a, a.pts[i + 8].s, a.pts[i + 8].y);
      quad([p[0] - sx, p[1], p[2] - sz], [p[0] + sx, p[1], p[2] + sz], [q[0] + sx, q[1], q[2] + sz], [q[0] - sx, q[1], q[2] - sz]);
    }
  }
  for (let b = 0; b < FD.bays; b++) {
    const A = FD.makeChord(b), B = FD.makeChord(b + 1);
    for (let j = 2; j < 44; j += 4) {
      const t = mix(j / 44, 0.5 - 0.5 * Math.cos((Math.PI * j) / 44), 0.6), t2 = t + 0.0025;
      quad(FD.on(A, t * A.L, FD.yOn(A, t)), FD.on(B, t * B.L, FD.yOn(B, t)), FD.on(B, t2 * B.L, FD.yOn(B, t2)), FD.on(A, t2 * A.L, FD.yOn(A, t2)));
    }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); return g;
}

/** Static sun shadow map of the whole conservatory, redrawn only when the sun moves. */
export class SunShadow {
  private rt: THREE.WebGLRenderTarget; private cam = new THREE.OrthographicCamera(-92, 92, 92, -92, 10, 320);
  private dir = new THREE.Vector3(); private rib: THREE.BufferGeometry;
  constructor(private u: Uniforms, private scene: THREE.Scene, statics: THREE.BufferGeometry[], mat: THREE.Material, size: number) {
    this.rt = new THREE.WebGLRenderTarget(size, size, { depthBuffer: true });
    const d = new THREE.DepthTexture(size, size, THREE.UnsignedIntType);
    d.compareFunction = THREE.LessEqualCompare; d.minFilter = d.magFilter = THREE.LinearFilter;
    this.rt.depthTexture = d; u.tShadow.value = d;
    this.rib = ribs();
    for (const g of [...statics, this.rib]) { const m = new THREE.Mesh(g, mat); m.frustumCulled = false; scene.add(m); }
  }
  update(r: THREE.WebGLRenderer, L: THREE.Vector3) {
    if (this.dir.dot(L) > 0.99995) return;
    this.dir.copy(L);
    const c = new THREE.Vector3(-60, 8, -40);
    this.cam.position.copy(c).addScaledVector(L, 160); this.cam.up.set(0, 1, 0); if (L.y > 0.99) this.cam.up.set(0, 0, 1);
    this.cam.lookAt(c); this.cam.updateMatrixWorld();
    this.u.uShadowM.value.multiplyMatrices(this.cam.projectionMatrix, this.cam.matrixWorldInverse);
    const prev = r.getRenderTarget(), ac = r.autoClear; r.autoClear = true;
    r.setRenderTarget(this.rt); r.render(this.scene, this.cam); r.setRenderTarget(prev); r.autoClear = ac;
  }
  dispose() { this.rt.depthTexture?.dispose(); this.rt.dispose(); this.rib.dispose(); }
}
