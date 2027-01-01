import * as THREE from 'three';
import { ScreenPass, screenMaterial } from './target';

/**
 * Glow carried in the canvas alpha: opaque surfaces write 1 - glow, and the glow pass puts
 * alpha back to 1 before the frame is shown. `k` is 0 when no glow pass follows.
 */
export const GLOW_GLSL = /* glsl */ `
float phoneGlow(vec3 c, float threshold) {
  float l = max(c.r, max(c.g, c.b));
  float k = clamp(l - threshold + 0.4, 0.0, 0.8); k = k * k / 1.6;
  return clamp(max(k, l - threshold) / max(l, 1e-4) * min(1.0, 0.35 + l * 0.3), 0.0, 1.0);
}`;

const DOWN = /* glsl */ `
uniform sampler2D tSrc; uniform vec4 uP; // xy texel, z first
varying vec2 vUv;
vec3 pick(vec2 o) {
  vec4 c = texture2D(tSrc, vUv + o * uP.xy);
  // Without canvas alpha, judge by brightness alone.
  float k = uP.w > 0.5 ? 1.0 - c.a : smoothstep(0.7, 1.0, max(c.r, max(c.g, c.b))) * 0.6;
  return c.rgb * c.rgb * k * 0.3;
}
vec3 tap(vec2 o) { return texture2D(tSrc, vUv + o * uP.xy).rgb; }
void main() {
  vec3 c;
  if (uP.z > 0.5) c = (pick(vec2(-1.0, -1.0)) + pick(vec2(1.0, -1.0)) + pick(vec2(-1.0, 1.0)) + pick(vec2(1.0, 1.0))) * 0.25;
  else c = (tap(vec2(0.0)) * 4.0 + tap(vec2(-1.0, -1.0)) + tap(vec2(1.0, -1.0)) + tap(vec2(-1.0, 1.0)) + tap(vec2(1.0, 1.0))) * 0.125;
  gl_FragColor = vec4(c, 1.0);
}`;

const UP = /* glsl */ `
uniform sampler2D tSrc; uniform vec4 uP;
varying vec2 vUv;
vec3 tap(vec2 o) { return texture2D(tSrc, vUv + o * uP.xy).rgb; }
void main() {
  vec3 c = (tap(vec2(-1.0, 0.0)) + tap(vec2(1.0, 0.0)) + tap(vec2(0.0, -1.0)) + tap(vec2(0.0, 1.0))) * 2.0
    + tap(vec2(-0.5, -0.5)) + tap(vec2(0.5, -0.5)) + tap(vec2(-0.5, 0.5)) + tap(vec2(0.5, 0.5));
  gl_FragColor = vec4(c / 12.0 * uP.z, 1.0);
}`;

const COMP = /* glsl */ `
uniform sampler2D tSrc; uniform vec4 uP; // x gain, z saturation
varying vec2 vUv;
void main() {
  vec3 g = texture2D(tSrc, vUv).rgb * uP.x;
  float l = dot(g, vec3(0.3, 0.59, 0.11));
  g = max(mix(vec3(l), g, uP.z), 0.0);
  g = g / (1.0 + g * 2.0);
  gl_FragColor = vec4(pow(g, vec3(0.6)) * 0.85, 1.0);
}`;

const LEVELS = 4;

/**
 * Glow over a frame drawn straight to the canvas. The frame is copied once, its marked
 * lights are blurred at quarter size and below, and the result is added back.
 */
export class Glow {
  private copy: THREE.FramebufferTexture | null = null;
  private levels: THREE.WebGLRenderTarget[] = [];
  private pass: ScreenPass;
  private mDown: THREE.ShaderMaterial; private mUp: THREE.ShaderMaterial; private mComp: THREE.ShaderMaterial;
  private w = 0; private h = 0;
  gain = 1; saturation = 1.2;
  /** Whether the canvas keeps an alpha channel to carry the glow marks. */
  readonly masked: boolean;

  constructor(private r: THREE.WebGLRenderer) {
    this.pass = new ScreenPass(r);
    this.masked = r.getContext().getContextAttributes()?.alpha === true;
    for (let i = 0; i < LEVELS; i++) this.levels.push(new THREE.WebGLRenderTarget(4, 4, { depthBuffer: false, generateMipmaps: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter }));
    const u = () => ({ tSrc: { value: null as THREE.Texture | null }, uP: { value: new THREE.Vector4() } });
    this.mDown = screenMaterial('phone-glow-down', DOWN, u());
    this.mUp = screenMaterial('phone-glow-up', UP, u(), { blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, transparent: true });
    // Screens the glow over the frame and restores opaque alpha.
    this.mComp = screenMaterial('phone-glow', COMP, u(), {
      blending: THREE.CustomBlending, transparent: true, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcColorFactor,
      blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneFactor,
    });
  }

  private size(w: number, h: number) {
    if (w === this.w && h === this.h) return;
    this.w = w; this.h = h;
    this.copy?.dispose();
    this.copy = new THREE.FramebufferTexture(w, h);
    this.copy.minFilter = this.copy.magFilter = THREE.LinearFilter;
    const k = Math.min(0.5, 320 / Math.max(w, h));
    let bw = Math.max(4, Math.round(w * k)), bh = Math.max(4, Math.round(h * k));
    for (const t of this.levels) { t.setSize(bw, bh); bw = Math.max(2, bw >> 1); bh = Math.max(2, bh >> 1); }
  }

  draw(w: number, h: number) {
    if (w < 8 || h < 8) return;
    this.size(w, h);
    this.r.setRenderTarget(null);
    this.r.copyFramebufferToTexture(this.copy!);
    const d = this.mDown.uniforms, u = this.mUp.uniforms, L = this.levels;
    d.tSrc.value = this.copy;
    d.uP.value.set(0.25 / L[0].width, 0.25 / L[0].height, 1, this.masked ? 1 : 0);
    this.pass.draw(this.mDown, L[0]);
    for (let i = 1; i < LEVELS; i++) {
      d.tSrc.value = L[i - 1].texture; d.uP.value.set(1 / L[i - 1].width, 1 / L[i - 1].height, 0, 0);
      this.pass.draw(this.mDown, L[i]);
    }
    for (let i = LEVELS - 2; i >= 0; i--) {
      u.tSrc.value = L[i + 1].texture; u.uP.value.set(1 / L[i + 1].width, 1 / L[i + 1].height, 0.8, 0);
      this.pass.draw(this.mUp, L[i]);
    }
    const c = this.mComp.uniforms;
    c.tSrc.value = L[0].texture; c.uP.value.set(this.gain * 3.3, 0, this.saturation, 0);
    this.pass.draw(this.mComp, null);
  }

  dispose() {
    this.copy?.dispose(); this.copy = null;
    for (const t of this.levels) t.dispose();
    this.mDown.dispose(); this.mUp.dispose(); this.mComp.dispose();
    this.pass.dispose();
  }
}
