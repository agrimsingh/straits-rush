/** Ground markings and distant light columns for free-roam markers, in one instanced draw. */
import * as THREE from 'three';
import { fxMaterial, makeFxUniforms, updateFxUniforms } from '../lib';
import type { LightInfo } from '../../../vehicles/core/renderBridge';

export const Mark = { Ring: 0, Beam: 1, Strip: 2, Shadow: 3, Bay: 4, Edge: 5, Zone: 6, Gauge: 7, Pip: 8 } as const;

const VERT = /* glsl */ `
attribute vec4 mPos;   // xyz, size
attribute vec4 mCol;
attribute vec4 mPar;   // kind, yaw, param, length
varying vec2 vUv; varying vec4 vCol; varying vec4 vPar; varying vec3 vW; varying float vSize;
void main() {
  vec2 q = position.xy;
  vec3 P; float s = mPos.w;
  vec3 to = cameraPosition - mPos.xyz;
  vec3 sd = normalize(vec3(to.z, 0.0, -to.x) + 1e-5);
  float lift = 0.0;
  if (mPar.x > 0.5 && mPar.x < 1.5) {
    float w = max(s, length(to) * 0.014);
    P = mPos.xyz + sd * q.x * w + vec3(0.0, (q.y * 0.5 + 0.5) * mPar.w, 0.0);
  } else if (mPar.x > 6.5) {
    float w = max(s, length(to) * (mPar.x > 7.5 ? 0.016 : 0.004));
    P = mPos.xyz + sd * q.x * w + vec3(0.0, q.y * (mPar.x > 7.5 ? w : mPar.w), 0.0);
  } else {
    lift = clamp(s * 0.12, 0.1, 1.5);
    float c = cos(mPar.y), n = sin(mPar.y);
    vec2 l = vec2(q.x * s, q.y * (mPar.w > 0.0 ? mPar.w : s));
    P = mPos.xyz + vec3(l.x * c + l.y * n, 0.0, -l.x * n + l.y * c);
  }
  vUv = q; vCol = mCol; vPar = mPar; vW = P; vSize = s;
  // Slide ground marks toward the eye so kerbs and camber do not cut them.
  vec3 ray = cameraPosition - P; float dl = length(ray);
  gl_Position = projectionMatrix * viewMatrix * vec4(P + ray / dl * min(lift, dl * 0.3), 1.0);
}`;

const FRAG = /* glsl */ `
varying vec2 vUv; varying vec4 vCol; varying vec4 vPar; varying vec3 vW; varying float vSize;
float band(float d, float w) { float aa = max(fwidth(d), 1e-4); return 1.0 - smoothstep(w - aa, w + aa, abs(d)); }
void main() {
  int k = int(vPar.x + 0.5);
  float t = uFxParams.w, a = 0.0, r = length(vUv);
  if (k == 3) {
    a = (1.0 - smoothstep(0.0, 1.0, r)) * vCol.a;
    if (a < 0.003) discard;
    fxOut(vec3(0.0), a, vW);
  } else {
    float m = r * vSize, R = vSize * 0.96;
    if (k == 0 || k == 4) {
      float ang = atan(vUv.y, vUv.x) / 6.2832;
      float n = max(8.0, floor(R * 2.0));
      float dash = vPar.z > 0.5 ? step(0.4, fract(ang * n - t * 0.5)) : 1.0;
      float w = clamp(R * 0.02, 0.06, 0.18);
      a = band(m - R + w, w) * dash;
      a += band(m - R + w * 5.0, w * 0.35) * 0.6;
      float fill = (1.0 - step(R, m)) * smoothstep(R * 0.45, R, m) * 0.16;
      float wave = fract(t * 0.5);
      if (vPar.z > 1.5) fill += band(m - R * (1.0 - wave), w * 1.5) * (1.0 - wave) * 0.5;
      if (k == 4) {
        // Forward chevrons inside the stopping bay.
        vec2 p = vUv * vSize / (R * 0.5);
        float ch = fract((p.y - abs(p.x) * 0.7) * 1.5 + t * 0.8);
        fill += step(ch, 0.35) * step(abs(p.x), 0.6) * step(abs(p.y), 0.9) * 0.3;
      }
      a = max(a, fill);
    } else if (k == 1) {
      float v = vUv.y * 0.5 + 0.5, x = 1.0 - abs(vUv.x);
      a = min(1.0, x * x * 1.3) * (1.0 - v * v) * smoothstep(0.0, 0.08, v) * (0.8 + 0.2 * sin(v * 12.0 - t * 3.0));
    } else if (k == 6) {
      // Zone with progress: a sweeping arc on the rim and a disc growing from the centre.
      float f = clamp(vPar.z, 0.0, 1.0);
      float ang = fract(0.25 - atan(vUv.y, vUv.x) / 6.2832);
      float w = clamp(R * 0.025, 0.1, 0.3);
      float done = step(ang, f) * step(0.001, f);
      float n = floor(R * 2.5);
      float rim = band(m - R + w * 1.5, w * (1.0 + done * 0.8)) * mix(0.55 * step(0.3, fract(ang * n)), 1.0, done);
      float fr = (R - w * 4.0) * f;
      float disc = (1.0 - smoothstep(fr - 0.1, fr, m)) * 0.14 * step(0.001, f) + band(m - fr, w * 0.6) * 0.8 * step(0.001, f) * step(f, 0.999);
      float edge = (1.0 - step(R, m)) * smoothstep(R * 0.8, R, m) * 0.12;
      a = max(rim, max(disc, edge));
    } else if (k == 7) {
      float v = vUv.y * 0.5 + 0.5;
      float box = step(abs(vUv.x), 1.0);
      float inner = step(abs(vUv.x), 0.7) * step(0.02, v) * step(v, 0.98);
      a = box * (1.0 - inner) * 0.5 + inner * (v < vPar.z ? 1.0 : 0.12) * step(0.15, fract(v * 10.0));
    } else if (k == 8) {
      float dd = abs(vUv.x) + abs(vUv.y);
      a = band(dd - 0.7, 0.14) + (1.0 - step(0.32, dd)) * 0.9;
    } else if (k == 5) {
      a = band(vUv.x * vSize, vSize * 0.6) * step(0.35, fract(vUv.y * vPar.w / 3.0));
    } else {
      vec2 p = vec2(vUv.x * vSize, vUv.y * vPar.w);
      a = band(p.y, 0.12);
      float cell = mod(p.x, 2.4) - 1.2;
      float ch = fract((p.y + abs(cell) * 0.8) / 1.2 + t * 1.2);
      if (vPar.z > 0.5) a = max(a, step(ch, 0.4) * step(abs(cell), 0.7) * step(0.3, p.y) * step(p.y, vPar.w - 0.2) * 0.7);
    }
    a = min(a, 1.0) * vCol.a;
    if (a < 0.003) discard;
    fxOut(vCol.rgb * a * uFxGain * (k == 1 ? 1.6 : 1.1), a * (k == 1 ? 0.7 : 0.6) * mix(1.0, 0.5, uFxParams.y), vW);
  }
  //FX_END
}`;

export class MarkBatch {
  readonly mesh: THREE.Mesh;
  private u = makeFxUniforms();
  private geo = new THREE.InstancedBufferGeometry();
  private buf: THREE.InstancedInterleavedBuffer;
  private d: Float32Array;
  n = 0;
  constructor(readonly cap = 256) {
    this.d = new Float32Array(cap * 12);
    this.buf = new THREE.InstancedInterleavedBuffer(this.d, 12).setUsage(THREE.DynamicDrawUsage);
    this.geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3));
    this.geo.setIndex([0, 2, 1, 0, 3, 2]);
    ['mPos', 'mCol', 'mPar'].forEach((n, i) => this.geo.setAttribute(n, new THREE.InterleavedBufferAttribute(this.buf, 4, i * 4)));
    const mat = fxMaterial('roam-marks', this.u, VERT, FRAG);
    mat.polygonOffset = true; mat.polygonOffsetFactor = -2; mat.polygonOffsetUnits = -4;
    this.mesh = new THREE.Mesh(this.geo, mat);
    this.mesh.name = 'roam-marks'; this.mesh.frustumCulled = false; this.mesh.visible = false; this.mesh.renderOrder = 3;
    this.mesh.userData.noMerge = true; this.mesh.userData.reflection = false;
  }
  add(kind: number, x: number, y: number, z: number, size: number, c: THREE.Color, a: number, yaw = 0, param = 0, len = 0) {
    if (this.n >= this.cap || a <= 0.003) return;
    const o = this.n++ * 12, d = this.d;
    d[o] = x; d[o + 1] = y; d[o + 2] = z; d[o + 3] = size; d[o + 4] = c.r; d[o + 5] = c.g; d[o + 6] = c.b; d[o + 7] = a;
    d[o + 8] = kind; d[o + 9] = yaw; d[o + 10] = param; d[o + 11] = len;
  }
  flush(l: LightInfo, t: number) {
    updateFxUniforms(this.u, l, t);
    this.geo.instanceCount = this.n; this.mesh.visible = this.n > 0;
    if (this.n) { this.buf.clearUpdateRanges(); this.buf.addUpdateRange(0, this.n * 12); this.buf.needsUpdate = true; }
    this.n = 0;
  }
  dispose() { this.mesh.removeFromParent(); this.geo.dispose(); (this.mesh.material as THREE.Material).dispose(); }
}
