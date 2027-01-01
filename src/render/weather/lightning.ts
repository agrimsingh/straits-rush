import * as THREE from 'three';
import { bindSharedUniforms, SR_GLSL } from '../lighting/shared';
import { rand } from './noise';

export const STRIKE_SLOT = 3; // seconds per candidate strike
export const FLASH_LIFE = 1.1;
const LIFE = FLASH_LIFE;

export interface Strike {
  t: number;
  seed: number;
  strength: number;
  dist: number;
  /** Azimuth offset in radians. */
  angle: number;
  bolt: boolean;
  origin?: THREE.Vector3Like;
}

/** Candidate strike in a time slot. Pure function of the slot so captures repeat exactly. */
export function slotStrike(slot: number, perMinute: number): Strike | null {
  if (perMinute <= 0 || rand(slot, 1) >= (perMinute / 60) * STRIKE_SLOT) return null;
  const near = rand(slot, 3);
  const dist = 450 + near * near * 3200;
  return {
    t: slot * STRIKE_SLOT + 0.2 + rand(slot, 2) * (STRIKE_SLOT - 1.4),
    seed: slot,
    dist,
    strength: Math.min(1, Math.max(0.25, 1.15 - dist / 4000 + (rand(slot, 4) - 0.5) * 0.3)),
    angle: rand(slot, 5) * 2 - 1,
    bolt: rand(slot, 6) < 0.55 && dist < 3000,
  };
}

/** Main stroke followed by two or three return strokes. */
export function flash(s: Strike, age: number): number {
  if (age < 0 || age > LIFE) return 0;
  let v = 0, at = 0;
  const n = 2 + Math.floor(rand(s.seed, 10) * 3);
  for (let i = 0; i < n; i++) {
    const d = age - at;
    if (d >= 0) v = Math.max(v, (i === 0 ? 1 : 0.45 + 0.5 * rand(s.seed, 20 + i)) * Math.min(1, d / 0.02 + 0.4) * Math.exp(-d / (0.06 + 0.04 * rand(s.seed, 30 + i))));
    at += 0.08 + rand(s.seed, 40 + i) * 0.14;
  }
  const glow = 0.18 * Math.exp(-age / 0.25);
  return Math.min(1, (v + glow) * s.strength * (1 - Math.max(0, (age - LIFE * 0.8) / (LIFE * 0.2))));
}

const VERT = SR_GLSL + /* glsl */ `
attribute vec3 aOther;
attribute vec3 aInfo; // side, along sign, weight
uniform vec3 uOrigin;
varying vec2 vE;
void main() {
  vec4 a = projectionMatrix * viewMatrix * vec4(position + uOrigin, 1.0);
  vec4 b = projectionMatrix * viewMatrix * vec4(aOther + uOrigin, 1.0);
  vec2 asp = vec2(srViewport.x * srViewport.w, 1.0);
  vec2 d = (b.xy / b.w - a.xy / a.w) * asp * aInfo.y;
  d = normalize(d + vec2(1e-6, 0.0));
  float w = (0.028 * aInfo.z + 0.004);
  a.xy += vec2(-d.y, d.x) * aInfo.x * w / asp * a.w;
  gl_Position = a;
  vE = vec2(aInfo.x, aInfo.z);
}
`;
const FRAG = SR_GLSL + /* glsl */ `
uniform float uGlow;
varying vec2 vE;
void main() {
  float x = abs(vE.x);
  float core = exp(-x * x * 90.0);
  float halo = exp(-x * 5.0) * (1.0 - x);
  float k = (core * 16.0 + halo * 0.6) * uGlow * vE.y * 1.3 / pow(max(srExposure, 1.0), 0.8) * (1.0 - srSecondary);
  gl_FragColor = vec4(vec3(0.82, 0.86, 1.0) * k, 0.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

export class Bolt {
  readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  readonly uniforms = bindSharedUniforms({ uOrigin: { value: new THREE.Vector3() }, uGlow: { value: 0 } });

  constructor() {
    const m = new THREE.ShaderMaterial({
      uniforms: this.uniforms, vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthWrite: false,
      side: THREE.DoubleSide, forceSinglePass: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor,
      blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
    });
    this.mesh = new THREE.Mesh(new THREE.BufferGeometry(), m);
    this.mesh.name = 'lightning-bolt';
    this.mesh.frustumCulled = false; this.mesh.visible = false; this.mesh.renderOrder = 19;
    this.mesh.matrixAutoUpdate = false;
    this.mesh.raycast = () => {};
  }

  build(seed: number, origin: THREE.Vector3Like, height = 900): void {
    let n = 0;
    const r = () => rand(seed + 7777, n++);
    const pos: number[] = [], oth: number[] = [], info: number[] = [], idx: number[] = [];
    const seg = (a: THREE.Vector3, b: THREE.Vector3, wa: number, wb: number) => {
      const i = pos.length / 3;
      for (const [p, q, sg, w] of [[a, b, 1, wa], [b, a, -1, wb]] as const)
        for (const s of [-1, 1]) { pos.push(p.x, p.y, p.z); oth.push(q.x, q.y, q.z); info.push(s, sg, w); }
      idx.push(i, i + 1, i + 2, i + 2, i + 1, i + 3);
    };
    const path = (a: THREE.Vector3, b: THREE.Vector3, depth: number, rough: number): THREE.Vector3[] => {
      let pts = [a, b], amp = a.distanceTo(b) * rough;
      for (let d = 0; d < depth; d++, amp *= 0.55) {
        const nx = [pts[0]];
        for (let i = 1; i < pts.length; i++) {
          const m = pts[i - 1].clone().lerp(pts[i], 0.5);
          m.x += (r() - 0.5) * amp; m.z += (r() - 0.5) * amp; m.y += (r() - 0.5) * amp * 0.3;
          nx.push(m, pts[i]);
        }
        pts = nx;
      }
      return pts;
    };
    const draw = (pts: THREE.Vector3[], w0: number, w1: number) => {
      for (let i = 1; i < pts.length; i++) {
        const L = pts.length - 1;
        seg(pts[i - 1], pts[i], w0 + ((w1 - w0) * (i - 1)) / L, w0 + ((w1 - w0) * i) / L);
      }
    };
    const top = new THREE.Vector3((r() - 0.5) * 300, height, (r() - 0.5) * 300);
    const main = path(top, new THREE.Vector3(0, -20, 0), 7, 0.32);
    // Fade the top of the channel into the cloud base.
    for (let i = 1; i < main.length; i++) {
      const f = (k: number) => 0.02 + 0.98 * Math.min(1, k / 24);
      seg(main[i - 1], main[i], f(i - 1), f(i));
    }
    const branches = 5 + Math.floor(r() * 5);
    for (let i = 0; i < branches; i++) {
      const a = main[10 + Math.floor(r() * 80)];
      const ang = r() * Math.PI * 2, len = 120 + r() * 260;
      const b = a.clone().add(new THREE.Vector3(Math.cos(ang) * len * 0.8, -len * (0.6 + r() * 0.5), Math.sin(ang) * len * 0.8));
      const br = path(a, b, 5, 0.35);
      draw(br, 0.5, 0.05);
      if (r() < 0.6) {
        const c = br[10 + Math.floor(r() * 10)];
        draw(path(c, c.clone().add(new THREE.Vector3((r() - 0.5) * 200, -80 - r() * 80, (r() - 0.5) * 200)), 4, 0.4), 0.3, 0.04);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('aOther', new THREE.Float32BufferAttribute(oth, 3));
    g.setAttribute('aInfo', new THREE.Float32BufferAttribute(info, 3));
    g.setIndex(idx);
    this.mesh.geometry.dispose();
    this.mesh.geometry = g;
    this.uniforms.uOrigin.value.set(origin.x, origin.y, origin.z);
  }

  dispose(): void { this.mesh.removeFromParent(); this.mesh.geometry.dispose(); this.mesh.material.dispose(); }
}
