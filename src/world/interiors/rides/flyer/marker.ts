// Boarding marker on the forecourt: a ring on the ground and a small turning wheel above it, in one draw.
import * as THREE from 'three';
import type { Vec3 } from '../../../../core/math';
import { bindSharedUniforms, SR_GLSL } from '../../../../render/lighting/shared';

const VERT = /* glsl */ `
uniform vec3 uAt; uniform float uTime;
varying vec2 vQ; varying float vKind, vDist;
void main() {
  vec3 to = cameraPosition - uAt;
  float d = length(to);
  vec3 P;
  if (position.z < 0.5) {
    P = uAt + vec3(position.x * 2.2, 0.04, position.y * 2.2);
    vec3 ray = cameraPosition - P; float l = length(ray);
    P += ray / l * min(0.3, l * 0.3);
  } else {
    vec3 side = normalize(vec3(to.z, 0.0, -to.x) + 1e-5);
    float s = max(0.6, d * 0.028);
    P = uAt + vec3(0.0, 2.2 + s + sin(uTime * 1.6) * 0.08, 0.0) + side * position.x * s + vec3(0.0, position.y * s, 0.0);
  }
  vQ = position.xy; vKind = position.z; vDist = d;
  gl_Position = projectionMatrix * viewMatrix * vec4(P, 1.0);
}`;

const FRAG = SR_GLSL + /* glsl */ `
uniform float uTime, uFade;
varying vec2 vQ; varying float vKind, vDist;
float band(float d, float w, float aa) { return 1.0 - smoothstep(w - aa, w + aa, abs(d)); }
void main() {
  float r = length(vQ), aa = max(fwidth(r), 0.004);
  vec3 c = vec3(0.25, 0.72, 1.0);
  vec4 o;
  if (vKind < 0.5) {
    float ang = atan(vQ.y, vQ.x) / 6.2832;
    float a = band(r - 0.9, 0.035, aa) * step(0.3, fract(ang * 14.0 + uTime * 0.3));
    a += band(r - 0.76, 0.012, aa) * 0.6;
    a += (1.0 - step(0.9, r)) * smoothstep(0.3, 0.9, r) * 0.18;
    a = min(a, 1.0) * (1.0 - smoothstep(60.0, 110.0, vDist));
    o = vec4(c * a * 1.2, a * 0.6);
  } else {
    float disc = 1.0 - smoothstep(0.96 - aa, 0.96 + aa, r);
    float ang = atan(vQ.y, vQ.x) + uTime * 0.25;
    float seg = 6.2832 / 12.0, k = mod(ang, seg) - seg * 0.5;
    vec2 q = vec2(cos(k), sin(k)) * r;
    float w = band(r - 0.6, 0.045, aa);
    w = max(w, band(q.y, 0.02, aa) * step(r, 0.6) * 0.7);
    w = max(w, 1.0 - smoothstep(0.08 - aa, 0.08 + aa, length(q - vec2(0.7, 0.0))));
    w = max(w, 1.0 - smoothstep(0.1 - aa, 0.1 + aa, r));
    float rim = band(r - 0.9, 0.06, aa);
    vec3 col = mix(vec3(0.01, 0.07, 0.18), vec3(1.0), w);
    col = mix(col, c, rim);
    float a = disc * 0.92 * smoothstep(2.5, 6.0, vDist);
    o = vec4(col * a, a);
  }
  o *= uFade;
  if (o.a < 0.004) discard;
  gl_FragColor = vec4(o.rgb * mix(1.4, 0.9, srNight) / max(srExposure, 0.25), o.a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export class BoardMarker {
  readonly mesh: THREE.Mesh;
  private u = { uAt: { value: new THREE.Vector3() }, uTime: { value: 0 }, uFade: { value: 1 } };
  constructor() {
    const g = new THREE.BufferGeometry(), pos: number[] = [];
    for (const k of [0, 1]) pos.push(-1, -1, k, 1, -1, k, 1, 1, k, -1, 1, k);
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex([0, 1, 2, 0, 2, 3, 4, 5, 6, 4, 6, 7]);
    const m = new THREE.ShaderMaterial({ name: 'flyer-marker', uniforms: bindSharedUniforms({ ...this.u }), vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthWrite: false, side: THREE.DoubleSide, premultipliedAlpha: true });
    this.mesh = new THREE.Mesh(g, m);
    this.mesh.name = 'flyer-ride:marker'; this.mesh.frustumCulled = false; this.mesh.renderOrder = 3;
    this.mesh.userData.noMerge = true; this.mesh.userData.noReflection = true; this.mesh.userData.reflection = false; this.mesh.userData.perfLayer = 'interiors';
  }
  update(at: Vec3, time: number, fade: number) {
    this.u.uAt.value.set(at.x, at.y, at.z); this.u.uTime.value = time; this.u.uFade.value = fade;
  }
  dispose() { this.mesh.removeFromParent(); this.mesh.geometry.dispose(); (this.mesh.material as THREE.Material).dispose(); }
}
