import { LX_PRE, lxStreaks } from '../longexp/water';
import { lx, lxParams, lxW } from '../longexp/config';
import { BufferAttribute, BufferGeometry, HalfFloatType, LinearFilter, LinearMipmapLinearFilter, Mesh, OrthographicCamera, Scene, ShaderMaterial, Vector4, WebGLRenderTarget } from 'three';
import type { Texture, WebGLRenderer } from 'three';

const VERT = /* glsl */ `
varying vec2 vUv;
void main() { vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

// Atlas: left half is the cleaned mirror image, right half the same image smeared along screen y.
// With history on, the upper row holds the previous update so half-rate refreshes can be crossfaded.
const FRAG = /* glsl */ `
uniform sampler2D tSrc;
uniform sampler2D tPrev;
uniform float uHist;
uniform vec4 uP; // x reach in uv, y glow gain, z glow threshold, w texel height
varying vec2 vUv;
// One NaN texel in the mirror image would otherwise flood the mips and bloom.
vec3 clean(vec3 c) {
  uvec3 e = floatBitsToUint(c) & uvec3(0x7f800000u);
  if (any(equal(e, uvec3(0x7f800000u)))) return vec3(0.0);
  return clamp(c, 0.0, uP.z * 30.0);
}
vec3 src(vec2 uv) { return clean(textureLod(tSrc, clamp(uv, 0.001, 0.999), 0.0).rgb); }
void main() {
  vec2 st = vUv;
  if (uHist > 0.5) {
    if (st.y >= 0.5) { gl_FragColor = vec4(uHist > 1.5 ? textureLod(tPrev, st - vec2(0.0, 0.5), 0.0).rgb : vec3(0.0), 1.0); return; }
    st.y *= 2.0;
  }
  if (st.x < 0.5) { gl_FragColor = vec4(src(vec2(st.x * 2.0, st.y)), 1.0); return; }
  vec2 uv = vec2(st.x * 2.0 - 1.0, st.y);
  vec3 acc = vec3(0.0); float ws = 0.0;
  const int N = 24;
  for (int i = 0; i < N; i++) {
    float k = (float(i) + 0.5) / float(N) * 2.0 - 1.0;
    // Sources above the point in the image reach further down toward the viewer.
    float o = k > 0.0 ? k : k * 0.45;
    float w = exp(-2.5 * k * k);
    // A second tap half a step on fills the gaps between samples.
    vec3 c = 0.5 * (src(uv + vec2(0.0, o * uP.x)) + src(uv + vec2(0.0, (o + 1.0 / float(N)) * uP.x)));
    float l = max(max(c.r, c.g), c.b);
    // Lights keep their punch through the smear.
    c *= 1.0 + uP.y * smoothstep(uP.z * 0.5, uP.z * 3.0, l);
    acc += c * w; ws += w;
  }
  gl_FragColor = vec4(acc / ws, 1.0);
}`;

/** Builds the reflection atlas the water shader samples. */
export class StreakFilter {
  target: WebGLRenderTarget | null = null;
  private spare: WebGLRenderTarget | null = null;
  private scene = new Scene();
  private cam = new OrthographicCamera();
  private geo = new BufferGeometry();
  private mat: ShaderMaterial;
  private pre: { t: WebGLRenderTarget; m: ShaderMaterial; s: Scene } | null = null;
  readonly prewarmPass: { scene: Scene; camera: OrthographicCamera; target: () => WebGLRenderTarget | null };

  constructor() {
    this.geo.setAttribute('position', new BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
    this.mat = new ShaderMaterial({ vertexShader: VERT, fragmentShader: lxStreaks(FRAG), depthTest: false, depthWrite: false, uniforms: { tSrc: { value: null }, tPrev: { value: null }, uHist: { value: 0 }, uLx: { value: 0 }, uLxP: lxParams, uCbd: { value: 0 }, tLx: { value: null }, uP: { value: new Vector4() } } });
    const m = new Mesh(this.geo, this.mat);
    m.frustumCulled = false;
    this.scene.add(m);
    this.prewarmPass = { scene: this.scene, camera: this.cam, target: () => this.target };
  }

  private make(w: number, h: number): WebGLRenderTarget {
    const t = new WebGLRenderTarget(w, h, { type: HalfFloatType, depthBuffer: false, generateMipmaps: true, minFilter: LinearMipmapLinearFilter, magFilter: LinearFilter });
    t.texture.name = 'water-reflection-atlas';
    return t;
  }

  /** `history` doubles the atlas to keep the previous update. */
  ensure(w: number, h: number, history = false): WebGLRenderTarget {
    const W = w * 2, H = history ? h * 2 : h;
    if (this.target && (this.target.width !== W || this.target.height !== H || !!this.spare !== history)) this.release();
    this.target ??= this.make(W, H);
    if (history) this.spare ??= this.make(W, H);
    return this.target;
  }

  /** Build the atlas. Returns the target now holding it. */
  run(r: WebGLRenderer, src: Texture, reach: number, gain: number, threshold: number, keep = false): WebGLRenderTarget | null {
    if (!this.target) return null;
    const u = this.mat.uniforms;
    u.uLx!.value = lxW('water'); u.uCbd!.value = lx.cbd;
    u.uHist!.value = 0; u.tPrev!.value = src;
    if (this.spare) {
      [this.target, this.spare] = [this.spare, this.target];
      u.uHist!.value = keep ? 2 : 1;
      if (keep) u.tPrev!.value = this.spare.texture;
    }
    const t = this.target;
    u.tSrc!.value = src;
    (u.uP!.value as Vector4).set(reach, gain, threshold, 1 / t.height);
    const prev = r.getRenderTarget(), auto = r.autoClear;
    r.autoClear = false;
    if (LX_PRE && u.uLx!.value > 0) {
      const im = src.image as { width: number; height: number };
      if (!this.pre) {
        const m = new ShaderMaterial({ vertexShader: VERT, fragmentShader: LX_PRE, depthTest: false, depthWrite: false, uniforms: { tSrc: { value: null }, uP: u.uP!, uLxP: lxParams } });
        const mesh = new Mesh(this.geo, m), s = new Scene(); mesh.frustumCulled = false; s.add(mesh);
        this.pre = { t: new WebGLRenderTarget(im.width, im.height, { type: HalfFloatType, depthBuffer: false }), m, s };
      }
      this.pre.t.setSize(im.width, im.height);
      this.pre.m.uniforms.tSrc!.value = src;
      r.setRenderTarget(this.pre.t); r.render(this.pre.s, this.cam);
      u.tLx!.value = this.pre.t.texture;
    }
    r.setRenderTarget(t);
    r.render(this.scene, this.cam);
    r.setRenderTarget(prev);
    r.autoClear = auto;
    return t;
  }

  release(): void { this.target?.dispose(); this.spare?.dispose(); this.target = this.spare = null; }

  dispose(): void { this.pre?.t.dispose(); this.pre?.m.dispose(); this.pre = null; this.release(); this.geo.dispose(); this.mat.dispose(); }
}
