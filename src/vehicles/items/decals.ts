/** One instanced draw for every ground marking: shadows, rings, lanes and the toll box. */
import * as THREE from 'three';
import { fxFog } from '../core/renderBridge';
import { itemUniforms } from './material';

export const DECAL = { shadow: 0, ring: 1, pool: 2, lane: 3, box: 4, hazard: 5 } as const;

export class Decals {
  readonly mesh: THREE.InstancedMesh;
  private col: THREE.InstancedBufferAttribute;
  private par: THREE.InstancedBufferAttribute;
  count = 0;
  constructor(readonly cap = 128) {
    const g = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
    this.col = new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4).setUsage(THREE.DynamicDrawUsage);
    this.par = new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('dCol', this.col); g.setAttribute('dPar', this.par);
    const uniforms: Record<string, THREE.IUniform> = { iTime: itemUniforms.iTime, iLook: itemUniforms.iLook };
    const fog = fxFog(uniforms);
    const m = new THREE.ShaderMaterial({
      uniforms, transparent: true, depthWrite: false, fog: false,
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4,
      vertexShader: /* glsl */`
attribute vec4 dCol; attribute vec4 dPar;
varying vec2 vP; varying vec4 vC; varying vec4 vQ; varying vec2 vS; varying vec3 vW;
void main() {
  vP = position.xz * 2.0; vC = dCol; vQ = dPar;
  vS = vec2(length(instanceMatrix[0].xyz), length(instanceMatrix[2].xyz)) * 0.5;
  vec4 w = modelMatrix * instanceMatrix * vec4(position, 1.0); vW = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}`,
      fragmentShader: /* glsl */`
${fog}
uniform float iTime; uniform vec4 iLook;
varying vec2 vP; varying vec4 vC; varying vec4 vQ; varying vec2 vS; varying vec3 vW;
float ln(float d, float w) { return 1.0 - smoothstep(w * 0.5, w, abs(d)); }
float bump(float x) { return exp(-x * x); }
void main() {
  int k = int(vQ.x + 0.5); float r = length(vP); float a = 0.0, cover = 0.5; vec3 c = vC.rgb;
  vec2 m = vP * vS; vec2 e = vS - abs(m); float edge = min(e.x, e.y);
  if (k == 0) { float s = 1.0 - smoothstep(0.15, 1.0, r); gl_FragColor = vec4(0.0, 0.0, 0.0, s * vC.a); return; }
  if (k == 1) {
    if (vQ.y > 0.5) {
      // Over water: broken ripples drifting outward.
      float an = atan(vP.y, vP.x) + vQ.z * 6.28;
      float brk = smoothstep(-0.3, 0.8, sin(an * 3.0 + iTime * 0.7) * 0.6 + sin(an * 7.0 - iTime * 1.1) * 0.4);
      float ph = fract(r * 2.6 - iTime * 0.35 + vQ.z + 0.04 * sin(an * 5.0));
      a = (bump((ph - 0.5) / 0.13) * (0.3 + 0.7 * brk) * smoothstep(0.2, 0.45, r) * (1.0 - smoothstep(0.7, 1.0, r)) + bump((r - 0.55) / 0.1) * 0.35) * 1.3;
      c = mix(c, vec3(0.75, 0.8, 0.78), 0.4); cover = 0.4;
    } else { a = bump((r - 0.72) / 0.16) * 0.6 + (1.0 - smoothstep(0.0, 0.8, r)) * 0.12; cover = 0.35; }
  }
  else if (k == 2) { a = pow(max(0.0, 1.0 - r), 1.6); cover = 0.0; }
  else if (k == 3) {
    // z runs from the front (-1) to the back (+1); unroll from the kart outward.
    float along = abs(m.y - vQ.z) / max(vS.y + abs(vQ.z), 1.0);
    float on = 1.0 - smoothstep(vQ.y - 0.05, vQ.y + 0.05, along);
    // Soft painted edge just inside the true boundary.
    vec2 qd = abs(m) - vS + 0.7; float d = 0.7 - (length(max(qd, 0.0)) + min(max(qd.x, qd.y), 0.0));
    float line = bump((d - 0.22) / 0.17);
    float flow = e.x < e.y ? 0.75 + 0.25 * sin(m.y * 2.2 - iTime * 3.0) : 1.0;
    float inset = max(d, 0.0);
    float chv = bump((fract((m.y + abs(m.x) * 0.6) * 0.5 + iTime * 0.5) - 0.5) / 0.07) * (1.0 - smoothstep(0.3, 1.0, abs(m.x)));
    a = (line * 0.5 * flow + exp(-inset * 1.8) * 0.3 + 0.07 + chv * 0.1 + vQ.w * 0.8 * exp(-inset * 1.2)) * smoothstep(0.0, 0.18, d) * on;
    cover = 0.6;
  } else if (k == 4) {
    vec2 q = abs(m); vec2 inner = vS * 0.92;
    float corner = step(inner.x - vS.x * 0.45, q.x) * step(inner.y - vS.y * 0.45, q.y);
    float d = min(inner.x - q.x, inner.y - q.y);
    float hatch = step(0.5, fract((m.x + m.y) * 2.0 + iTime)) * ln(d - 0.12, 0.12);
    float blink = 0.65 + 0.35 * sin(iTime * (10.0 + vQ.y * 25.0));
    a = (ln(d, 0.1 + corner * 0.08) * (0.8 + corner * 0.6) + hatch * 0.5 + step(0.0, d) * (0.1 + vQ.y * 0.15)) * blink;
    cover = 0.8;
  } else if (k == 5) {
    // Soft hazard ring with slow segments, clear of the contact shadow at its centre.
    float an = atan(vP.y, vP.x) + iTime * 0.4 + vQ.y * 6.28;
    float seg = 0.55 + 0.45 * smoothstep(-0.6, 0.4, sin(an * 6.0));
    a = bump((r - 0.72) / 0.11) * seg;
    a *= 1.0 - smoothstep(0.9, 1.0, r);
    cover = 0.6;
  }
  a *= vC.a;
  vec3 lit = c * iLook.x;
  vec3 o = min(a, 1.5) * lit;
  float cl = clamp(a, 0.0, 1.0) * cover;
  vec3 f0 = srApplyFog(vec3(0.0), vW), f1 = srApplyFog(vec3(1.0), vW);
  gl_FragColor = vec4(o * (f1 - f0) + f0 * cl, cl);
}`,
    });
    this.mesh = new THREE.InstancedMesh(g, m, cap);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 2; this.mesh.count = 0;
    this.mesh.name = 'item-decals';
  }
  add(kind: number, m: THREE.Matrix4, c: THREE.Color, a: number, y = 0, z = 0, w = 0) {
    if (this.count >= this.cap || a <= 0.003) return;
    const i = this.count++;
    m.toArray(this.mesh.instanceMatrix.array, i * 16);
    this.col.setXYZW(i, c.r, c.g, c.b, a); this.par.setXYZW(i, kind, y, z, w);
  }
  flush() {
    this.mesh.count = this.count; this.mesh.visible = this.count > 0;
    if (!this.count) return;
    for (const a of [this.mesh.instanceMatrix, this.col, this.par]) { a.clearUpdateRanges(); a.addUpdateRange(0, this.count * a.itemSize); a.needsUpdate = true; }
  }
  dispose() { this.mesh.removeFromParent(); this.mesh.geometry.dispose(); (this.mesh.material as THREE.Material).dispose(); this.mesh.dispose(); }
}
