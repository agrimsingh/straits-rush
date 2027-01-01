/**
 * Sun shadows of moving vehicles outside the cascades that redraw every frame.
 * Farther cascades refresh on a staggered schedule, which makes the shadow of a moving vehicle
 * lag and then jump. There the vehicle leaves the shadow map and its shadow is traced per frame
 * on the road instead, masked by the static shadows already in that cascade.
 */
import * as THREE from 'three';
import { env as srEnv } from '../../../render/lighting/shared';
import type { ModelData } from './generate';

export const SUN_STRIDE = 16;

interface Cascades {
  intervals: number[]; intensity: number; bias: number; autoUpdate: boolean;
  map: THREE.WebGLRenderTarget | null;
  _cameras: THREE.Camera[]; _matrices: THREE.Matrix4[]; _cascadeData: THREE.Vector4[];
}

const VERT = /* glsl */ `
attribute vec4 sA; // position, heading
attribute vec4 sB; // half length, half width, height, strength
attribute vec4 sC; // belt height, cabin front, cabin rear, pitch
attribute vec4 sD; // cabin half width, floor height, corner radius, cabin slope
uniform vec3 uToSun;
varying vec3 vL; varying vec3 vW; flat varying vec3 vS; flat varying vec4 vB; flat varying vec4 vC; flat varying vec4 vD;
void main() {
  float c = cos(sA.w), s = sin(sA.w);
  vec3 L = vec3(c * uToSun.x - s * uToSun.z, max(uToSun.y, 0.12), s * uToSun.x + c * uToSun.z);
  L = normalize(L);
  vec2 reach = -L.xz / L.y * sB.z;
  vec2 hb = sB.yx + 0.4;
  vec2 g = mix(min(-hb, -hb + reach), max(hb, hb + reach), position.xz);
  vL = vec3(g.x, 0.0, g.y); vS = L; vB = sB; vC = sC; vD = sD;
  vec3 q = vec3(g.x, 0.035 - g.y * sin(sC.w), g.y);
  vW = vec3(c * q.x + s * q.z, q.y, -s * q.x + c * q.z) + sA.xyz;
  gl_Position = projectionMatrix * viewMatrix * vec4(vW, 1.0);
}`;

const FRAG = /* glsl */ `
uniform highp sampler2DShadow uMap;
uniform mat4 uM[3];
uniform vec4 uK; // fresh cascades, bias, texel of the stale cascade, fog
uniform vec3 uDark;
varying vec3 vL; varying vec3 vW; flat varying vec3 vS; flat varying vec4 vB; flat varying vec4 vC; flat varying vec4 vD;
float rbox(vec3 p, vec3 b, float r) { vec3 d = abs(p) - b + r; return length(max(d, 0.0)) + min(max(d.x, max(d.y, d.z)), 0.0) - r; }
float body(vec3 p) {
  float lo = vD.y, belt = vC.x, top = vB.z;
  float a = rbox(p - vec3(0.0, (lo + belt) * 0.5, 0.0), vec3(vB.y, (belt - lo) * 0.5, vB.x), vD.z);
  float k = clamp((p.y - belt) / max(top - belt, 0.1), 0.0, 1.0);
  float z0 = vC.y + k * vD.w, z1 = vC.z - k * vD.w * 0.6;
  float b = rbox(p - vec3(0.0, (belt - 0.2 + top) * 0.5, (z0 + z1) * 0.5), vec3(vD.x * (1.0 - 0.15 * k * step(0.2, vD.w)), (top - belt + 0.2) * 0.5, (z1 - z0) * 0.5), min(vD.z, 0.2));
  return min(a, b);
}
float fresh(int i) {
  vec2 q = abs((uM[i] * vec4(vW, 1.0)).xy - (vec2(float(i), 0.0) * 0.5 + 0.25)) / 0.25;
  return 1.0 - smoothstep(0.85, 0.96, max(q.x, q.y));
}
void main() {
  // share of this pixel that the staggered cascades shade
  float left = 1.0 - fresh(0);
  if (uK.x > 1.5) left *= 1.0 - fresh(1);
  if (left < 0.01) discard;
  vec3 inv = 1.0 / (vS + vec3(1e-5));
  vec3 t0 = (vec3(-vB.y - 0.2, 0.0, -vB.x - 0.2) - vL) * inv, t1 = (vec3(vB.y + 0.2, vB.z + 0.2, vB.x + 0.2) - vL) * inv;
  vec3 lo = min(t0, t1), hi = max(t0, t1);
  float ta = max(max(lo.x, lo.y), max(lo.z, 0.0)), tb = min(min(hi.x, hi.y), hi.z);
  if (tb <= ta) discard;
  float soft = 0.04 + uK.z * 1.2, d = 1.0;
  for (int i = 0; i < 10; i++) d = min(d, body(vL + vS * mix(ta, tb, (float(i) + 0.5) / 10.0)));
  float cover = (1.0 - smoothstep(-soft, soft, d)) * left * vB.w;
  if (cover < 0.01) discard;
  vec3 p = ((uK.x > 1.5 ? uM[2] : uM[1]) * vec4(vW + vec3(0.0, 0.15, 0.0), 1.0)).xyz;
  p.z -= uK.y * uK.z;
  float o = 1.0 / float(textureSize(uMap, 0).x);
  float lit = 0.5 * (texture(uMap, p + vec3(o, o, 0.0)) + texture(uMap, p - vec3(o, o, 0.0)));
  float dist = length(vW - cameraPosition) * uK.w;
  gl_FragColor = vec4(mix(vec3(1.0), uDark, cover * lit * exp(-dist * dist)), 1.0);
}`;

export class SunShadow {
  private cas: Cascades | null = null;
  private looked = -1e9;
  /** Leading cascades that redraw every frame; 0 when the scheme is off. */
  fresh = 0;
  readonly u = {
    uToSun: { value: new THREE.Vector3(0, 1, 0) }, uMap: { value: null as THREE.Texture | null },
    uM: { value: [new THREE.Matrix4(), new THREE.Matrix4(), new THREE.Matrix4()] },
    uK: { value: new THREE.Vector4() }, uDark: { value: new THREE.Vector3(0.3, 0.3, 0.3) },
  };
  readonly mat = new THREE.ShaderMaterial({
    name: 'traffic-fleet-sunshadow', uniforms: this.u, vertexShader: VERT, fragmentShader: FRAG,
    transparent: true, depthWrite: false, fog: false, toneMapped: false,
    blending: THREE.CustomBlending, blendSrc: THREE.ZeroFactor, blendDst: THREE.SrcColorFactor,
    blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
    polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4,
  });

  static quad() {
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([0, 0, 0, 1, 0, 0, 1, 0, 1, 0, 0, 1]), 3));
    g.setIndex([0, 2, 1, 0, 3, 2]);
    return g;
  }

  update(scene: THREE.Scene | undefined, frame: number, fog: number) {
    if (!this.cas && scene && frame - this.looked > 120) {
      this.looked = frame;
      scene.traverse((o) => {
        const s = (o as THREE.DirectionalLight).shadow as unknown as Cascades | undefined;
        if (s?.intervals && s._cameras && s._matrices && s._cascadeData) this.cas = s;
      });
    }
    const s = this.cas, depth = s?.map?.depthTexture;
    this.fresh = 0;
    if (!s || !depth || depth.compareFunction !== THREE.LessEqualCompare || !s.autoUpdate || srEnv.lightDir.y < 0.05) return;
    let n = 0;
    while (n < 2 && (s.intervals[n] ?? 1) <= 1) n++;
    if (n === 0 || (s.intervals[n] ?? 1) <= 1) return;
    this.fresh = n;
    this.u.uMap.value = depth;
    for (let i = 0; i < 3; i++) this.u.uM.value[i] = s._matrices[i];
    this.u.uK.value.set(n, s.bias, s._cascadeData[n].w, fog);
    this.u.uToSun.value.copy(srEnv.lightDir).normalize();
    // what remains of sunlit road once the sun is blocked
    const sky = srEnv.skyColor, l = srEnv.lightColor, I = (srEnv.lightIntensity * srEnv.lightDir.y) / Math.PI;
    const k = (a: number, b: number) => 1 - (1 - a / Math.max(a + b * I, 1e-5)) * s.intensity;
    this.u.uDark.value.set(k(sky.r, l.r), k(sky.g, l.g), k(sky.b, l.b));
  }

  /** Whether a caster for moving traffic belongs in the cascade this camera draws. */
  stale(cam: THREE.Camera) {
    return this.fresh > 0 && this.cas!._cameras.indexOf(cam) >= this.fresh;
  }

  write(d: Float32Array, o: number, def: ModelData, x: number, y: number, z: number, h: number, pitch: number, sx: number, sy: number, sz: number, k: number) {
    const c = def.cabin, hl = (def.L * sz) / 2 - 0.05, hw = (def.W * sx) / 2 - 0.04, H = def.H * sy;
    d[o] = x; d[o + 1] = y; d[o + 2] = z; d[o + 3] = h;
    d[o + 4] = hl; d[o + 5] = hw; d[o + 6] = H; d[o + 7] = k; d[o + 11] = pitch;
    if (def.twoWheeler) { d[o + 5] = 0.22; d[o + 8] = 0.9; d[o + 9] = -0.1; d[o + 10] = 0.45; d[o + 12] = 0.22; d[o + 13] = 0.1; d[o + 14] = 0.15; d[o + 15] = 0.1; }
    else if (c && c.kind === 0) { d[o + 8] = c.belt * sy; d[o + 9] = (c.dash - 0.15) * sz; d[o + 10] = (c.end + 0.1) * sz; d[o + 12] = c.halfW * sx; d[o + 13] = 0.15; d[o + 14] = 0.25; d[o + 15] = 0.6; }
    else { d[o + 8] = H * 0.5; d[o + 9] = -hl + (c?.kind === 2 ? 0.5 : 0.05); d[o + 10] = hl; d[o + 12] = hw - 0.03; d[o + 13] = 0.2; d[o + 14] = 0.2; d[o + 15] = c?.kind === 2 ? 0.5 : 0.1; }
  }

  dispose() { this.mat.dispose(); }
}
