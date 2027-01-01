/** Soft shadows laid on the open deck under people standing there, in place of a shadow-map draw. */
import * as THREE from 'three';

const STRIDE = 16;

export class DeckShade {
  readonly mesh: THREE.Mesh;
  n = 0;
  private data: Float32Array; private buf: THREE.InstancedInterleavedBuffer; private geo: THREE.InstancedBufferGeometry;

  constructor(readonly cap: number) {
    const g = (this.geo = new THREE.InstancedBufferGeometry());
    g.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, 1, 0, 1, -1, 0, 1], 3));
    g.setIndex([0, 2, 1, 0, 3, 2]);
    this.data = new Float32Array(cap * STRIDE);
    this.buf = new THREE.InstancedInterleavedBuffer(this.data, STRIDE, 1).setUsage(THREE.DynamicDrawUsage);
    ['sQ', 'sO', 'sA', 'sB'].forEach((k, i) => g.setAttribute(k, new THREE.InterleavedBufferAttribute(this.buf, 4, i * 4)));
    g.instanceCount = 0;
    const m = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, fog: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -8,
      vertexShader: /* glsl */ `
attribute vec4 sQ; attribute vec4 sO; attribute vec4 sA; attribute vec4 sB;
varying vec2 vD; varying vec2 vL; flat varying vec4 vK; flat varying vec4 vS;
vec3 rot(vec4 q, vec3 v) { return v + 2.0 * cross(q.xyz, cross(q.xyz, v) + q.w * v); }
void main() {
  // sA: feet on the hull and the body's height. sB: deck shift per metre of height, strength of the sun shadow, fade.
  float len = length(sB.xy) * sA.w;
  vec2 dir = len > 1e-3 ? normalize(sB.xy) : vec2(0.0, 1.0), side = vec2(dir.y, -dir.x);
  vL = vec2(position.x * 0.5, mix(-0.5, max(len, 0.0) + 0.5, position.z));
  vD = sA.xz + side * vL.x + dir * vL.y;
  vK = vec4(len, sA.w, sO.w, sA.y);
  vS = vec4(sB.zw, dir);
  gl_Position = projectionMatrix * viewMatrix * vec4(sO.xyz + rot(sQ, vec3(vD.x, sA.y + 0.012, vD.y)), 1.0);
}`,
      fragmentShader: /* glsl */ `
varying vec2 vD; varying vec2 vL; flat varying vec4 vK; flat varying vec4 vS;
float body(float h, float x) {
  // Half width of a standing figure at height h (0 feet, 1 crown).
  float legs = 0.17 - 0.03 * (1.0 - smoothstep(0.0, 0.5, h));
  float w = mix(legs, 0.23, smoothstep(0.45, 0.6, h));
  w = mix(w, 0.07, smoothstep(0.8, 0.86, h));
  w = mix(w, 0.1, smoothstep(0.86, 0.91, h)) * (1.0 - smoothstep(0.95, 1.02, h));
  float gap = (1.0 - smoothstep(0.1, 0.45, h)) * (1.0 - smoothstep(0.0, 0.05, abs(x)));
  float soft = 0.025 + 0.04 * h;
  return (1.0 - smoothstep(w - soft, w + soft, abs(x))) * (1.0 - 0.6 * gap) * step(0.001, w);
}
void main() {
  bool cat = vK.z > 0.5;
  // Keep to the deck.
  float hw = cat ? 1.93 : 1.68, z0 = cat ? -5.0 : 3.92, z1 = cat ? 6.58 : 6.66;
  if (abs(vD.x) > hw || vD.y < z0 || vD.y > z1) discard;
  float c = clamp(1.0 - length(vL) / 0.42, 0.0, 1.0);
  float a = 0.55 * c * c * (3.0 - 2.0 * c);
  if (vS.x > 0.0 && vK.x > 0.05) {
    float h = vL.y / vK.x;
    float s = body(clamp(h, 0.0, 1.05), vL.x) * smoothstep(-0.08, 0.04, h);
    // Nothing more where the roof already shades the deck.
    vec2 up = vD - vS.zw * (vK.x / vK.y) * ((cat ? 2.36 : 2.4) - vK.w);
    vec2 e = cat ? vec2(1.8, 4.2) - abs(up) : vec2(1.85 - abs(up.x), min(up.y + 5.1, 4.4 - up.y));
    s *= 1.0 - smoothstep(-0.1, 0.1, min(e.x, e.y));
    a = max(a, s * vS.x * mix(1.0, 0.9, clamp(h, 0.0, 1.0)));
  }
  gl_FragColor = vec4(0.0, 0.0, 0.0, a * vS.y);
}`,
    });
    this.mesh = new THREE.Mesh(g, m);
    this.mesh.name = 'characters-riders-shade'; this.mesh.frustumCulled = false; this.mesh.matrixAutoUpdate = false; this.mesh.renderOrder = -1; this.mesh.visible = false;
    Object.assign(this.mesh.userData, { perfLayer: 'crowds', noReflection: true, bake: { exclude: true } });
  }

  begin() { this.n = 0; }
  /** `sx`, `sz`: how far along the deck a shadow falls per metre of height. */
  add(q: THREE.Quaternion, o: THREE.Vector3, cat: boolean, x: number, y: number, z: number, height: number, sx: number, sz: number, sun: number, fade: number) {
    if (this.n >= this.cap) return;
    const D = this.data, i = this.n++ * STRIDE;
    D[i] = q.x; D[i + 1] = q.y; D[i + 2] = q.z; D[i + 3] = q.w;
    D[i + 4] = o.x; D[i + 5] = o.y; D[i + 6] = o.z; D[i + 7] = cat ? 1 : 0;
    D[i + 8] = x; D[i + 9] = y; D[i + 10] = z; D[i + 11] = height;
    D[i + 12] = sx; D[i + 13] = sz; D[i + 14] = sun; D[i + 15] = fade;
  }
  end() { this.geo.instanceCount = this.n; this.mesh.visible = this.n > 0; if (this.n) this.buf.needsUpdate = true; }
  dispose() { this.mesh.removeFromParent(); this.geo.dispose(); (this.mesh.material as THREE.Material).dispose(); }
}
