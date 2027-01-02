import * as THREE from 'three';
import type { TrackRuntime } from '../../sim/trackTypes';
import { seeded } from './noise';

/** Supertrees of Gardens by the Bay: x, z, height, cluster (0 grove, 1 golden, 2 silver). */
const O = [1217, 4, 117];
const RAW: [number, number, number, number][] = [
  [-0.2, 0, 50, 0], [25.4, -42.4, 42, 0], [-22.7, 39.5, 42, 0], [-38.5, -39.2, 37, 0], [-10.5, -54.2, 30, 0], [-52.2, -6.3, 30, 0],
  [21.5, 31.5, 30, 0], [51.8, -61.2, 25, 0], [60.4, -27.6, 25, 0], [43.2, -6.5, 25, 0], [53.3, 21.1, 25, 0], [-30.6, 70.5, 25, 0],
  [207.6, -33, 37, 1], [192, -63.8, 25, 1], [222.1, -58.7, 25, 1], [-39.8, -248.6, 30, 2], [-44, -271.3, 25, 2], [-67.2, -267.2, 30, 2],
];
export const GROVE = RAW.map(([x, z, h, c]) => ({ x: O[0] + x, y: O[1], z: O[2] + z, h, c }));
export const GROVE_CENTRE = { x: O[0], y: O[1], z: O[2] };

/** Show colours the grove drifts through, and where in the cycle a point of the grove stands. */
export const SHOW_GLSL = /* glsl */ `
vec3 plShow(float t) {
  vec3 a = vec3(0.62, 0.2, 1.0), b = vec3(0.3, 0.3, 1.0), c = vec3(0.12, 0.5, 1.0), d = vec3(0.5, 0.25, 1.0), e = vec3(0.95, 0.2, 0.75);
  float k = fract(t) * 5.0, f = smoothstep(0.0, 1.0, fract(k));
  return k < 1.0 ? mix(a, b, f) : k < 2.0 ? mix(b, c, f) : k < 3.0 ? mix(c, d, f) : k < 4.0 ? mix(d, e, f) : mix(e, a, f);
}
float plShowT(float time, vec2 g, float h) { return time * 0.012 + g.x * 0.0032 + g.y * 0.0024 + h * 0.005; }
// A pulse of light that runs out from the middle of the grove.
float plPulse(float time, vec2 g) {
  float p = fract(length(g) / 70.0 - time * 0.35);
  return smoothstep(0.0, 0.08, p) * (1.0 - smoothstep(0.08, 0.5, p));
}`;

const VERT = /* glsl */ `
attribute vec4 aAt;   // xyz centre, w radius
attribute vec4 aInfo; // x kind, y phase, z cluster, w stretch
uniform float uTime;
varying vec2 vUv; varying vec4 vInfo; varying float vFade; varying vec3 vAt;
void main() {
  vUv = position.xy; vInfo = aInfo;
  vec3 c = aAt.xyz;
  vAt = c;
  float r = aAt.w, kind = aInfo.x;
  if (kind > 1.5 && kind < 2.5) {
    float t = uTime * 0.25 + aInfo.y * 40.0;
    c += vec3(sin(t) * 3.0, sin(t * 0.7 + 1.0) * 1.5 + mod(uTime * 0.6 + aInfo.y * 20.0, 12.0) - 6.0, cos(t * 0.8) * 3.0);
  }
  vec4 mv = viewMatrix * vec4(c, 1.0);
  float d = -mv.z;
  float s = max(r, d * 0.0025);
  if (kind > 2.5 && kind < 3.5) {
    // A shaft of light standing over a crown, turning about the vertical only.
    vec3 toC = cameraPosition - c;
    vec3 side = normalize(vec3(toC.z, 0.0, -toC.x) + 1e-4);
    float up = position.y * 0.5 + 0.5;
    vec3 lean = vec3(sin(uTime * 0.3 + aInfo.y * 9.0), 0.0, cos(uTime * 0.23 + aInfo.y * 7.0)) * 14.0 * up;
    vec3 w = c + side * position.x * r * (1.0 + up * 2.5) + vec3(0.0, up * aInfo.w, 0.0) + lean;
    vFade = smoothstep(30.0, 120.0, length(toC));
    gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0);
    return;
  }
  if (kind > 3.5) {
    // Light along the skyway rails.
    vFade = smoothstep(1.5, 6.0, d) * (1.0 - smoothstep(25.0, 90.0, d));
    mv.xyz += normalize(-mv.xyz) * min(0.8, max(d - 1.0, 0.0));
    mv.xy += position.xy * s;
    gl_Position = projectionMatrix * mv;
    return;
  }
  // Pull halos toward the eye so the canopy does not slice them.
  float pull = kind < 1.5 ? min(r * 0.8, max(d - 2.0, 0.0)) : 0.0;
  mv.xyz += normalize(-mv.xyz) * pull;
  vFade = kind > 1.5 ? (1.0 - smoothstep(60.0, 140.0, d)) * smoothstep(2.0, 6.0, d) * (r * r) / (s * s) : smoothstep(r * 0.3, r * 1.6, d);
  mv.xy += position.xy * vec2(s, s * aInfo.w);
  gl_Position = projectionMatrix * mv;
}`;

const FRAG = /* glsl */ `
${SHOW_GLSL}
uniform float uTime, uGain, uMask;
uniform vec3 uCentre;
varying vec2 vUv; varying vec4 vInfo; varying float vFade; varying vec3 vAt;
void main() {
  float kind = vInfo.x;
  vec2 g = vAt.xz - uCentre.xz;
  vec3 col = vInfo.z < 0.5 ? plShow(plShowT(uTime, g, vAt.y - uCentre.y)) : vInfo.z < 1.5 ? vec3(1.0, 0.55, 0.15) : vec3(0.55, 0.7, 1.0);
  float a = max(1.0 - length(vUv), 0.0), mark = 0.0;
  if (kind < 0.5) a = a * a * a * 0.06;
  else if (kind < 1.5) a = a * a * 0.03;
  else if (kind < 2.5) { a = a * a * (0.5 + 0.5 * sin(uTime * 2.0 + vInfo.y * 90.0)) * 1.6; col = mix(col, vec3(1.0, 0.85, 0.6), 0.5); mark = 0.5; }
  else if (kind < 3.5) {
    float up = vUv.y * 0.5 + 0.5, x = max(1.0 - abs(vUv.x), 0.0);
    a = x * x * (1.0 - up) * (1.0 - up) * smoothstep(0.0, 0.2, up) * 0.03;
  } else {
    col = vec3(1.0, 0.62, 0.3);
    a = a * a * (0.02 + 0.05 * plPulse(uTime, g));
  }
  a *= vFade * uGain;
  gl_FragColor = vec4(sqrt(max(col * a, 0.0)) * 0.8, clamp(a * mark, 0.0, 1.0) * uMask);
}`;

/** Points along both rails of the raised walkway: x, y, z, metres along. */
export function skywayRails(track: TrackRuntime, step = 2.5): number[] {
  const out: number[] = [], c = track.def.shortcuts?.find((s) => s.id === 'skyway');
  if (!c) return out;
  for (let s = c.sStart; s <= c.sEnd; s += step) {
    const m = track.sampleAt(s, c.id);
    if (m.route !== c.id || m.center.y < O[1] + 4) continue;
    const hw = m.halfWidth, at = m.s, along = m.routeS;
    for (const side of [-1, 1]) { const p = track.pointAt(at, side * (hw + 0.1), c.id); out.push(p.x, p.y + 0.4, p.z, along); }
  }
  return out;
}

/** Halos and shafts over the supertree canopies, light along the skyway and drifting motes, in one draw. */
export class GroveGlow {
  readonly mesh: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>;

  constructor(time: { value: number }, mask: { value: number }, gain: number, rails: number[] = []) {
    const at: number[] = [], info: number[] = [], rnd = seeded(99);
    for (const t of GROVE) {
      const ph = rnd(), cr = t.h * 0.42;
      at.push(t.x, t.y + t.h * 0.93, t.z, cr * 1.9); info.push(0, ph, t.c, 0.8);
      at.push(t.x, t.y + t.h * 0.5, t.z, cr * 0.9); info.push(1, ph, t.c, (t.h * 0.6) / (cr * 0.9));
      if (t.h >= 37) { at.push(t.x, t.y + t.h * 0.95, t.z, cr * 0.3); info.push(3, ph, t.c, 50 + t.h * 1.2); }
    }
    for (let i = 0; i < 320; i++) {
      const t = GROVE[i % GROVE.length], a = rnd() * 6.283, d = 6 + rnd() * 34;
      at.push(t.x + Math.cos(a) * d, t.y + 3 + rnd() * 30, t.z + Math.sin(a) * d, 0.07 + rnd() * 0.08); info.push(2, rnd(), t.c, 1);
    }
    for (let i = 0; i < rails.length; i += 4) { at.push(rails[i], rails[i + 1], rails[i + 2], 1.4); info.push(4, rails[i + 3], 0, 1); }
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    g.setAttribute('aAt', new THREE.InstancedBufferAttribute(new Float32Array(at), 4));
    g.setAttribute('aInfo', new THREE.InstancedBufferAttribute(new Float32Array(info), 4));
    g.instanceCount = at.length / 4;
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
      name: 'phone-grove', vertexShader: VERT, fragmentShader: FRAG,
      uniforms: { uTime: time, uMask: mask, uGain: { value: gain }, uCentre: { value: new THREE.Vector3(O[0], O[1], O[2]) } },
      transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true, toneMapped: false, fog: false,
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor,
      blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
    }));
    this.mesh.name = 'phone-fx-grove';
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 15;
    this.mesh.userData.noReflection = true;
  }

  dispose() { this.mesh.removeFromParent(); this.mesh.geometry.dispose(); this.mesh.material.dispose(); }
}
