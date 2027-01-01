/**
 * Ground shadows for pickups, in one instanced draw. Each quad darkens the road by the share of
 * light the object above it blocks: sky occlusion around its foot and a cast shadow thrown along
 * the sun, both softening as the object rises. The quad is lit like the road, so the cast shadow
 * vanishes where the road already lies in shade.
 */
import * as THREE from 'three';
import type { MaterialService } from '../../core/world-types';
import { adoptMaterial, injectChunk, patchMaterial } from '../core/renderBridge';
import { itemUniforms } from './material';
import { afterSun } from './pickupMaterial';

const VERT = /* glsl */`
attribute vec4 gA; attribute vec4 gB; attribute vec4 gC; attribute vec4 gD;
varying vec2 vG; varying vec2 vGE; varying vec4 vGA; varying vec4 vGB; varying vec4 vGC;
`;

const FRAG_PARS = /* glsl */`
uniform vec4 iLook;
varying vec2 vG; varying vec2 vGE; varying vec4 vGA; varying vec4 vGB; varying vec4 vGC;
`;

// vG: metres from the foot, x away from the sun. vGA: radius, body height, lift, sphere flag.
// vGB: strength, shift per metre of height, cast weight, glow. vGC: glow colour, caustic.
const FRAG = /* glsl */`
{
  float R = vGA.x, H = vGA.y, lift = vGA.z, ball = vGA.w;
  float k = vGB.y, d = length(vG);
  // Sky hidden by the body.
  float occ;
  if (ball > 0.5) {
    float hc = R + lift, d2 = d * d + hc * hc;
    occ = (R * R / d2) * (hc / sqrt(d2));
    occ = clamp(pow(occ, 1.8) * 1.15, 0.0, 0.94);
  } else {
    float e = max(d - R * 0.97, 0.0), s = e + lift;
    // Tight crease at the foot inside a broad falloff as wide as the body is tall.
    float tight = exp(-s / (0.08 * R + 0.015));
    float wide = 1.0 / (1.0 + (s * s) / (0.2 * H * H + 0.01));
    occ = clamp(0.62 * wide * (1.0 - smoothstep(0.5, 1.4, s / (H + 0.2))) + 0.35 * tight, 0.0, 0.94);
  }
  // Cast shadow along the ray from this point toward the sun.
  float len = sqrt(1.0 + k * k), shade, spot = 0.0;
  if (ball > 0.5) {
    float hc = lift + R;
    vec3 L = vec3(-k, 1.0, 0.0) / len, v = vec3(vG.x, -hc, vG.y);
    float t = -dot(v, L), dist = length(v + L * t);
    float pen = 0.008 + max(t, 0.0) * 0.07;
    shade = (1.0 - smoothstep(R - pen, R + pen, dist)) * step(0.0, t);
    shade *= R / (R + pen * 0.4);
    // Glass passes some light on and gathers it into a bright spot.
    vec3 off = v + L * t - vec3(1.0, k, 0.0) / len * R * 0.3;
    float q = length(off) / R;
    spot = exp(-q * q * 14.0) * shade * (1.0 - smoothstep(0.3, 1.2, lift));
    shade *= 0.92 - 0.75 * spot;
  } else {
    // Closest approach of the ray to the body's axis, within its height.
    float h = clamp(vG.x / max(k, 1e-3), lift, lift + H);
    float dist = length(vG - vec2(h * k, 0.0));
    float pen = 0.01 + h * len * 0.07;
    shade = (1.0 - smoothstep(R - pen, R + pen, dist)) * (R / (R + pen * 0.4));
    // The open handle throws a fainter, narrower shadow beyond the lid.
    float h2 = clamp(vG.x / max(k, 1e-3), lift + H, lift + H + 0.55 * R);
    float d2 = length(vG - vec2(h2 * k, 0.0));
    shade = max(shade, 0.45 * (1.0 - smoothstep(0.45 * R - pen, 0.45 * R + pen + 0.03, d2)));
  }
  vec3 lw = vec3(0.2126, 0.7152, 0.0722);
  float sunL = dot(gSun, lw), all = dot(reflectedLight.directDiffuse + reflectedLight.indirectDiffuse, lw) + 1e-5;
  float sunShare = clamp(sunL / all, 0.0, 0.78) * vGB.z;
  float dark = 1.0 - (1.0 - occ * (1.0 - sunShare * 0.7)) * (1.0 - shade * sunShare);
  dark = clamp(dark * vGB.x, 0.0, 0.95);
  vec3 add = vGC.rgb * spot * vGC.a * gSun * 0.35 * vGB.z * vGB.x;
  // Faint light spilled on the road after dark.
  float g = max(d - R * 0.6, 0.0) / (R * 1.5 + 0.2);
  add += vGC.rgb * exp(-g * g * 1.5) * smoothstep(R * 0.3, R * 1.1, d) * vGB.w * iLook.x * vGB.x;
  float edge = 1.0 - smoothstep(0.8, 1.0, max(abs(vGE.x), abs(vGE.y)));
  gl_FragColor = vec4(add * edge, dark * edge);
}
`;

const M = new THREE.Matrix4(), X = new THREE.Vector3(), Z = new THREE.Vector3(), O = new THREE.Vector3();

export class GroundShadows {
  readonly mesh: THREE.InstancedMesh;
  private attrs: THREE.InstancedBufferAttribute[];
  count = 0;

  constructor(readonly cap = 96, svc?: MaterialService) {
    const g = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
    this.attrs = ['gA', 'gB', 'gC', 'gD'].map((n) => {
      const a = new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4).setUsage(THREE.DynamicDrawUsage);
      g.setAttribute(n, a); return a;
    });
    const m = new THREE.MeshStandardMaterial({
      color: 0xffffff, roughness: 1, metalness: 0, transparent: true, depthWrite: false, fog: false,
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4,
    });
    m.name = 'item-ground';
    m.defines = { ...m.defines, SR_SIMPLE_WET: '', SR_NO_PROBES: '' };
    patchMaterial(m, { id: 'item-ground-1', uniforms: { iLook: itemUniforms.iLook }, apply: (sh) => {
      sh.vertexShader = injectChunk(injectChunk(sh.vertexShader, 'common', VERT), 'begin_vertex',
        'vG = vec2(gD.x + position.x * 2.0 * gD.y, position.z * 2.0 * gD.z); vGE = position.xz * 2.0; vGA = gA; vGB = gB; vGC = gC;');
      sh.fragmentShader = injectChunk(sh.fragmentShader, 'common', FRAG_PARS);
      sh.fragmentShader = afterSun(sh.fragmentShader, 'vec3 gSun = reflectedLight.directDiffuse;');
      sh.fragmentShader = injectChunk(sh.fragmentShader, 'opaque_fragment', FRAG);
    } });
    this.mesh = new THREE.InstancedMesh(g, adoptMaterial(m, svc, { wettable: 0 }), cap);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.receiveShadow = true; this.mesh.userData.noReflection = true; this.mesh.castShadow = false;
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 1; this.mesh.count = 0; this.mesh.visible = false;
    this.mesh.name = 'item-ground';
  }

  /**
   * `at` is the point on the ground under the body, `up` the ground normal and `sun` the direction
   * toward the light. `lift` is the gap beneath the body.
   */
  add(at: THREE.Vector3, up: THREE.Vector3, sun: THREE.Vector3, R: number, H: number, lift: number, ball: boolean,
    strength: number, castW: number, glow: number, col: THREE.Color, caustic: number) {
    if (this.count >= this.cap || strength <= 0.01) return;
    const i = this.count++;
    const el = Math.max(0.2, sun.dot(up));
    X.copy(sun).addScaledVector(up, -sun.dot(up)).negate();
    const run = X.length();
    if (run < 1e-3) X.set(1, 0, 0).addScaledVector(up, -up.x);
    X.normalize(); Z.crossVectors(X, up);
    const k = Math.min(3, run / el);
    const reach = ball ? R * 2.6 + lift : R + H * 1.6 + 0.4;
    const side = Math.max(reach, R * 2.2 + 0.4);
    const len = castW > 0.01 ? (lift + H + R * 0.5) * k : 0;
    const x0 = -side, x1 = side + len;
    O.copy(at).addScaledVector(X, (x0 + x1) / 2).addScaledVector(up, 0.03);
    M.makeBasis(X, up, Z).setPosition(O);
    M.elements[0] *= x1 - x0; M.elements[1] *= x1 - x0; M.elements[2] *= x1 - x0;
    M.elements[8] *= side * 2; M.elements[9] *= side * 2; M.elements[10] *= side * 2;
    M.toArray(this.mesh.instanceMatrix.array, i * 16);
    this.attrs[0].setXYZW(i, R, H, lift, ball ? 1 : 0);
    this.attrs[1].setXYZW(i, strength, k, castW, glow);
    this.attrs[2].setXYZW(i, col.r, col.g, col.b, caustic);
    this.attrs[3].setXYZW(i, (x0 + x1) / 2, (x1 - x0) / 2, side, 0);
  }

  flush() {
    this.mesh.count = this.count; this.mesh.visible = this.count > 0;
    if (!this.count) return;
    for (const a of [this.mesh.instanceMatrix, ...this.attrs]) { a.clearUpdateRanges(); a.addUpdateRange(0, this.count * a.itemSize); a.needsUpdate = true; }
  }
  dispose() { this.mesh.removeFromParent(); this.mesh.geometry.dispose(); this.mesh.dispose(); }
}
